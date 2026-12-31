/**
 * La feuille de répétition face à la grille de référence du morceau. La référence dit ce que le groupe a
 * décidé, prises à l'appui ; la feuille est ce qu'on lit pour jouer. Rien ne les accorde d'office : on montre où
 * elles diffèrent, et un membre reprend la référence, un endroit à la fois.
 */
import { sheetGrid, type MeasuredSheet } from './measured-sheet.ts'
import { partSpans, partTitles } from './recording-grid.ts'
import { agrees, beatsIn, heard, songGridFrom, transpose, transposition, type SongBar, type SongGridV1 } from './song-grid.ts'

export type SheetGapPlace = {
	/** `chords` : d'autres accords. `extra` : mesures absentes de la référence. `missing` : mesures absentes de la feuille. */
	kind: 'chords' | 'extra' | 'missing'
	/** « Couplet 1 » ; vide aux deux bouts du morceau. */
	section: string
	/** Numéros de mesure, à partir de 1. Mesures absentes : celle qu'elles précèdent, 0 au début, `null` à la fin. */
	first: number | null
	last: number | null
	/** Les accords de chaque mesure, dans la feuille puis dans la référence, au ton de la feuille. */
	sheet: (string | null)[][]
	reference: (string | null)[][]
	/** Combien de mesures manquent. */
	count: number
	/** Un refrain ne s'écrit qu'une fois : tous ses passages changent ensemble. */
	passages: number
	/** Ce que « Reprendre » écrit, par rang de mesure (`setBars`). Absent : à faire dans l'atelier. */
	wanted?: Map<number, (string | null)[]>
	/** Écrit une fois, mais la référence ne le joue pas pareil à chaque passage. */
	uneven?: boolean
}
export type SheetGaps = {
	/** De combien de demi-tons la feuille est au-dessus de la référence. */
	shift: number
	/** Sous la moitié de mesures semblables, comparer mesure à mesure ne veut plus rien dire. */
	unlike: boolean
	places: SheetGapPlace[]
}

const changes = (beats: (string | null)[]) => beats.filter((symbol, i) => !i || symbol !== beats[i - 1])

type Row = { beats: (string | null)[]; opens: boolean }
// Assez cher pour qu'un trou s'explique par la suite du morceau, pas par une mesure qui se ressemble par hasard.
const GAP = { open: 1, bar: .45 }
/** Au-delà, ce n'est plus un morceau. */
const MAX_CELLS = 4e6

/**
 * Les deux grilles, mesure contre mesure : pour chaque mesure de `a`, son vis-à-vis dans `b`, ou -1. Contrairement
 * à une prise, une feuille n'a ni tempo ni bord flou : deux mesures à la même place se font face, même toutes
 * différentes. Les trous tombent de préférence entre deux sections.
 */
function pairBars(a: Row[], b: Row[], alike: (i: number, j: number) => number): Int32Array {
	const width = b.length + 1
	const blank = () => new Float64Array((a.length + 1) * width).fill(-1e9)
	// Trois états : vis-à-vis, mesure de `a` seule, mesure de `b` seule.
	const score = [blank(), blank(), blank()]
	const from = score.map(() => new Uint8Array((a.length + 1) * width))
	score[0][0] = 0
	const step = (state: number, at: number, back: number, cost: (previous: number) => number) => {
		for (let previous = 0; previous < 3; previous++) {
			const value = score[previous][back] + cost(previous)
			if (value > score[state][at]) { score[state][at] = value; from[state][at] = previous }
		}
	}
	const gap = (state: number) => (previous: number) => -GAP.bar - (previous === state ? 0 : GAP.open)
	for (let i = 0; i <= a.length; i++) for (let j = 0; j <= b.length; j++) {
		const at = i * width + j
		if (i && j) {
			const worth = 1.7 * alike(i - 1, j - 1) - .7 + (a[i - 1].opens === b[j - 1].opens ? 0 : -.1)
			step(0, at, at - width - 1, () => worth)
		}
		if (i) step(1, at, at - width, gap(1))
		if (j) step(2, at, at - 1, gap(2))
	}
	const pairs = new Int32Array(a.length).fill(-1)
	let [i, j] = [a.length, b.length]
	let state = [0, 1, 2].reduce((best, other) => (score[other][i * width + j] > score[best][i * width + j] ? other : best))
	while (i || j) {
		const previous = from[state][i * width + j]
		if (state === 0) pairs[--i] = --j
		else if (state === 1) i--
		else j--
		state = previous
	}
	return pairs
}

/** La feuille en grille, avec le nom de ses accords et non celui de ses positions. */
const nameIn = (sheet: MeasuredSheet) => (symbol: string | null) => (symbol === null ? null : sheet.shapes.names[symbol] ?? symbol)
export const sheetSong = (sheet: MeasuredSheet): SongGridV1 => songGridFrom(sheetGrid(sheet, nameIn(sheet)))

/** La feuille et la référence, mesure contre mesure. */
type Facing = {
	mine: Row[]
	/** Les mesures battues de la référence, au ton de la feuille ; `at` : leur rang dans la référence. */
	theirs: (Row & { at: number; open: boolean })[]
	/** Le vis-à-vis de chaque mesure de la feuille dans `theirs`, ou -1. */
	pairs: Int32Array
	/** Les mesures de la feuille qui jouent la même chose que leur vis-à-vis. */
	same: boolean[]
	/** Demi-tons de la référence à la feuille, de 0 à 11. */
	up: number
	flats: boolean
	unlike: boolean
}
/** `null` : rien à comparer. */
function faceReference(sheet: MeasuredSheet, song: SongGridV1): Facing | null {
	const nameOf = nameIn(sheet)
	const grid = sheetGrid(sheet, nameOf)
	const mine: Row[] = sheet.bars.map((from, i) => ({ beats: sheet.beats.slice(from, sheet.bars[i + 1]).map(nameOf), opens: grid.parts.some((part) => part.first_bar_id === grid.bars[i].id) }))
	// Un passage libre n'a pas de mesures : la feuille ne l'écrit pas non plus.
	const theirs = song.bars.flatMap((bar, i) => (bar.meter ? [{ beats: bar.beats, opens: song.parts.some((part) => part.first === i), at: i, open: !!bar.open }] : []))
	if (!mine.length || !theirs.length || mine.length * theirs.length > MAX_CELLS) return null

	// Transposée, la référence s'écrit avec les dièses ou les bémols de la feuille.
	const up = transposition(beatsIn(grid.bars.map((bar, i) => ({ meter: bar.meter, beats: mine[i].beats }))), beatsIn(song.bars))
	const flats = mine.some((bar) => bar.beats.some((symbol) => symbol?.[1] === 'b'))
	for (const bar of theirs) bar.beats = bar.beats.map((symbol) => transpose(symbol, up, flats))

	const line = (rows: Row[]) => {
		let at = 0
		return { heard: rows.flatMap((row) => row.beats.map(heard)), starts: rows.map((row) => (at += row.beats.length) - row.beats.length) }
	}
	const [a, b] = [line(mine), line(theirs)]
	type Heard = typeof a.heard
	// Un accord posé un temps trop tôt ou trop tard reste le bon, comme entre deux prises.
	const near = (one: Heard, at: number, others: Heard, facing: number) => [0, -1, 1].some((by) => others[facing + by] && agrees(one[at], others[facing + by]))
	const alike = (i: number, j: number) => {
		const size = Math.min(mine[i].beats.length, theirs[j].beats.length)
		let same = 0
		for (let k = 0; k < size; k++) {
			const [x, y] = [a.starts[i] + k, b.starts[j] + k]
			if (near(a.heard, x, b.heard, y) && near(b.heard, y, a.heard, x)) same++
		}
		return same / Math.max(mine[i].beats.length, theirs[j].beats.length)
	}
	const pairs = pairBars(mine, theirs, alike)
	const same = [...pairs].map((j, i) => j >= 0 && alike(i, j) === 1)
	const facing = [...pairs].filter((j) => j >= 0).length
	return { mine, theirs, pairs, same, up, flats, unlike: same.filter(Boolean).length < .5 * (mine.length + theirs.length - facing) }
}

/**
 * Ce que le groupe a décidé pour chaque mesure de la feuille, au ton de la feuille ; `agreed` : la feuille le dit déjà.
 * `null` : rien n'y est décidé.
 */
export function decidedBars(sheet: MeasuredSheet, song: SongGridV1 | null): ({ beats: (string | null)[]; agreed: boolean } | null)[] {
	const faced = song && faceReference(sheet, song)
	if (!faced || faced.unlike) return sheet.bars.map(() => null)
	return [...faced.pairs].map((j, i) => {
		const bar = faced.theirs[j]
		return bar && !bar.open && !bar.beats.includes(null) ? { beats: bar.beats, agreed: faced.same[i] } : null
	})
}

/**
 * La référence, une fois décidé ce que la feuille dit dans ces mesures. Sans référence, elle naît de la feuille : ses
 * autres mesures restent ouvertes. `null` : référence et feuille se ressemblent trop peu pour savoir où l'écrire.
 */
export function decideBars(sheet: MeasuredSheet, song: SongGridV1 | null, chosen: ReadonlySet<number>): SongGridV1 | null {
	const own = sheetSong(sheet)
	const faced = song && faceReference(sheet, song)
	if (song && (!faced || faced.unlike)) return null
	if (!song || !faced || song.bars.some((bar) => bar.open)) {
		// Née de la feuille, elle en garde les mesures ; ce qui était décidé le reste.
		return { ...own, bars: own.bars.map((bar, i) => {
			if (chosen.has(i)) return bar
			const before = faced?.theirs[faced.pairs[i]]
			return before && !before.open ? { ...bar, beats: before.beats.length === bar.beats.length ? before.beats : bar.beats } : { ...bar, open: true as const }
		}) }
	}
	// Une grille décidée en entier garde la sienne : seules ces mesures changent, ou s'y ajoutent.
	const bars = song.bars.map((bar) => [bar])
	const lead: SongBar[] = []
	let last = -1
	faced.pairs.forEach((j, i) => {
		if (j >= 0) last = faced.theirs[j].at
		if (!chosen.has(i)) return
		const bar: SongBar = { meter: own.bars[i].meter, beats: own.bars[i].beats.map((symbol) => transpose(symbol, (12 - faced.up) % 12, faced.flats)) }
		if (j >= 0) bars[last][0] = bar
		else (last < 0 ? lead : bars[last]).push(bar)
	})
	const starts: number[] = []
	const next = [...lead, ...bars.flatMap((group, i) => { starts.push(i ? starts[i - 1] + bars[i - 1].length : lead.length); return group })]
	return { ...song, bars: next, parts: song.parts.map((part, k) => ({ ...part, first: k || part.first ? starts[part.first] : 0 })) }
}

/** `null` : rien à comparer. */
export function sheetGaps(sheet: MeasuredSheet, song: SongGridV1): SheetGaps | null {
	const nameOf = nameIn(sheet)
	const grid = sheetGrid(sheet, nameOf)
	const faced = faceReference(sheet, song)
	if (!faced) return null
	const { mine, theirs, pairs, up } = faced
	const shift = up > 6 ? up - 12 : up
	if (faced.unlike) return { shift, unlike: true, places: [] }
	// Où rien n'est décidé, rien ne diffère. Et une référence née de la feuille ne lui reproche pas ses mesures ajoutées.
	const partial = theirs.some((bar) => bar.open)
	const same = faced.same.map((alike, i) => alike || (pairs[i] < 0 ? partial : theirs[pairs[i]].open))

	const spans = partSpans(grid)
	const titles = partTitles(grid)
	const partOf = (i: number) => spans.findIndex((span) => i >= span.first && i <= span.last)
	const sectionOf = (i: number) => titles.get(spans[partOf(i)]?.id) ?? ''
	const kindOf = (i: number) => (same[i] ? 'same' : pairs[i] < 0 ? 'extra' : 'chords')
	/** Où la feuille dit déjà la même chose, avec une septième ou une position à elle, elle garde la sienne. */
	const wantedAt = (i: number) => {
		if (kindOf(i) !== 'chords') return null
		const asked = theirs[pairs[i]].beats
		if (asked.length !== mine[i].beats.length) return null
		return asked.map((symbol, k) => (agrees(heard(mine[i].beats[k]), heard(symbol)) ? sheet.beats[sheet.bars[i] + k] : symbol))
	}

	const cellOf = (i: number) => `${sheet.cells[i].block}:${sheet.cells[i].from}`
	const written = new Map<string, number[]>()
	mine.forEach((_, i) => written.set(cellOf(i), [...(written.get(cellOf(i)) ?? []), i]))
	const places: SheetGapPlace[] = []
	const missing = (from: number, to: number, i: number) => {
		if (from >= to || theirs.slice(from, to).every((bar) => bar.open)) return false
		// Aux deux bouts, la section d'à côté n'y est pour rien.
		const end = i >= mine.length
		places.push({
			kind: 'missing', section: i && !end ? sectionOf(i) : '', first: end ? null : i && i + 1, last: end ? null : i && i + 1,
			sheet: [], reference: theirs.slice(from, to).map((row) => changes(row.beats)), count: to - from, passages: 1
		})
		return true
	}
	const seen = new Set<string>()
	let open: { place: SheetGapPlace; at: number } | null = null
	let reached = 0
	mine.forEach((bar, i) => {
		const kind = kindOf(i)
		if (pairs[i] >= 0) {
			if (missing(reached, pairs[i], i)) open = null
			reached = pairs[i] + 1
		}
		if (kind === 'same' || seen.has(cellOf(i))) return
		seen.add(cellOf(i))
		const all = written.get(cellOf(i))!
		const wanted = wantedAt(i)
		const even = all.every((other) => kindOf(other) === kind && JSON.stringify(wantedAt(other)) === JSON.stringify(wanted))
		const made: SheetGapPlace = {
			kind, section: sectionOf(i), first: i + 1, last: i + 1, sheet: [changes(bar.beats)],
			reference: kind === 'extra' ? [] : [changes(wanted ? wanted.map(nameOf) : theirs[pairs[i]].beats)],
			count: 1, passages: all.length, ...(even && wanted ? { wanted: new Map([[i, wanted]]) } : {}), ...(even ? {} : { uneven: true })
		}
		const last = open && open.at === i - 1 && partOf(i) === partOf(i - 1) ? open.place : null
		if (last && last.kind === kind && last.passages === made.passages && !last.wanted === !made.wanted && last.uneven === made.uneven) {
			last.last = i + 1
			last.count++
			last.sheet.push(...made.sheet)
			last.reference.push(...made.reference)
			made.wanted?.forEach((beats, at) => last.wanted!.set(at, beats))
			open = { place: last, at: i }
		} else {
			places.push(made)
			open = { place: made, at: i }
		}
	})
	missing(reached, theirs.length, mine.length)
	return { shift, unlike: false, places }
}
