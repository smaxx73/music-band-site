/**
 * Ce que joue le groupe, d'après toutes ses prises d'un morceau : une grille commune, et les endroits
 * où les prises ne jouent pas pareil.
 *
 * Les prises sont recalées une à une sur l'une d'elles, la prise de départ, qui donne la structure et
 * les instants ; à chaque temps, l'accord le plus entendu l'emporte. Rien n'est décidé ici : une mesure
 * garde toutes ses versions, et ce sont les membres qui tranchent.
 */
import { setBar, suggestParts, type Bar, type GridV1 } from './recording-grid.ts'
import { agrees, align, beatsIn, beatsOf, compareGrids, heard, transpose, transposition, type Beat, type Heard, type SongGridV1 } from './song-grid.ts'

export type TakeGridInput = {
	id: number
	grid: GridV1
	/** Enregistrée par un membre : ses barres et ses sections sont justes. */
	saved: boolean
}
/** Une façon de jouer une mesure : l'accord de chaque temps, et les prises où on l'entend. */
export type BarVersion = { beats: (string | null)[]; takes: { id: number; at_ms: number }[] }
export type BarVersions = {
	/** La mesure, dans la grille commune. */
	id: string
	/** La plus entendue d'abord : c'est elle que porte la grille commune. */
	versions: BarVersion[]
}
export type TakesGrid = {
	/** La prise de départ. */
	base: number
	grid: GridV1
	bars: BarVersions[]
	/** Prises comptées, et celles qui ressemblent trop peu aux autres pour voter. */
	counted: number[]
	left_out: number[]
}

/**
 * Part des temps de la plus courte des deux prises qui se retrouvent, semblables, dans l'autre. Deux prises
 * d'un même morceau : 66 % au moins sur 31 prises de deux morceaux ; deux morceaux différents : 58 % au plus.
 * Ce n'est alors pas le même morceau, ou il est compté de travers.
 */
export const ALIKE = .62
/** Part de mesures semblables sous laquelle la référence ne guide plus rien. */
const CLOSE = .5
/** Une façon de jouer se demande si deux prises au moins l'ont, et au moins une sur cinq. */
const REPEATED = 2
const SHARE = .2

/** Une prise, temps par temps. `at` : l'instant de chacun ; `pace` : la durée habituelle d'un temps. */
export type Take = { id: number; saved: boolean; grid: GridV1; beats: Beat[]; at: number[]; pace: number }

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0

export function readTake({ id, grid, saved }: TakeGridInput): Take {
	const beats = beatsIn(grid.bars.map((bar) => ({ meter: bar.meter, beats: beatsOf(bar) })))
	const at = beats.map(({ bar, pulse }) => {
		const { start_ms, end_ms } = grid.bars[bar]
		return Math.round(start_ms + (pulse * (end_ms - start_ms)) / beatsOf(grid.bars[bar]).length)
	})
	return { id, saved, grid, beats, at, pace: median(at.slice(1).map((t, i) => t - at[i])) }
}

/** Une prise comptée à moitié ou au double des autres : le même battement, écrit autrement. */
export function recount(take: Take, pace: number): Take {
	const ratio = take.pace / pace
	if (ratio > 1.6) return {
		...take,
		beats: take.beats.flatMap((beat) => [0, 1].map((k) => ({ ...beat, pulse: (beat.pulse * 2 + k) % 4 }))),
		at: take.at.flatMap((t) => [t, Math.round(t + take.pace / 2)])
	}
	if (ratio < .625) {
		const kept = take.beats.map((_, i) => i).filter((i) => take.beats[i].pulse % 2 === 0)
		return { ...take, beats: kept.map((i) => ({ ...take.beats[i], pulse: (take.beats[i].bar % 2) * 2 + take.beats[i].pulse / 2 })), at: kept.map((i) => take.at[i]) }
	}
	return take
}

/** Les temps d'une prise face à ceux de la prise de départ, les deux dans le même ton. */
type Facing = { take: Take; pairs: Int32Array; match: number }
function face(base: Take, take: Take): Facing {
	const pairs = take === base ? Int32Array.from(base.beats, (_, i) => i) : align(base.beats, take.beats, 0).pairs
	let same = 0
	pairs.forEach((j, i) => { if (j >= 0 && agrees(base.beats[i], take.beats[j])) same++ })
	return { take, pairs, match: same / Math.min(base.beats.length, take.beats.length) }
}

function transposed(take: Take, by: number, flats: boolean): Take {
	return by ? { ...take, beats: take.beats.map((beat) => {
		const symbol = transpose(beat.symbol, by, flats)
		return { ...beat, symbol, ...heard(symbol) }
	}) } : take
}

/** Le plus fréquent, le premier rencontré à égalité. */
function most<T>(values: T[]): T | undefined {
	const count = new Map<T, number>()
	for (const value of values) count.set(value, (count.get(value) ?? 0) + 1)
	return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** Un accord posé un temps trop tôt ou trop tard n'en fait pas un de plus dans la mesure. */
export function settle(beats: (string | null)[], before: string | null | undefined, after: string | null | undefined): (string | null)[] {
	if (beats.length < 3) return beats
	const result = [...beats], end = beats.length - 1
	const is = (a: string | null, b: string | null | undefined) => b !== undefined && agrees(heard(a), heard(b))
	if (beats[0] !== beats[1] && is(beats[0], before)) result[0] = beats[1]
	if (beats[end] !== beats[end - 1] && is(beats[end], after)) result[end] = beats[end - 1]
	return result
}

/** Deux façons de jouer la mesure n'en font qu'une, à un temps près. */
export function alike(a: (string | null)[], b: (string | null)[]): boolean {
	const [mine, theirs] = [a.map(heard), b.map(heard)]
	const near = (x: Heard[], y: Heard[]) => x.every((beat, i) => [i, i - 1, i + 1].some((k) => y[k] && agrees(beat, y[k])))
	return near(mine, theirs) && near(theirs, mine)
}

/** L'accord que la plupart jouent à chaque temps ; `bars` : la mesure de chaque temps. */
export function vote(said: (Heard & { symbol: string | null })[][], bars: number[]): (string | null)[] {
	const roots = said.map((beats) => most(beats.map((beat) => beat.root)))
	const result: (string | null)[] = []
	for (let i = 0; i < roots.length;) {
		let j = i
		while (j < roots.length && bars[j] === bars[i] && roots[j] === roots[i]) j++
		// Majeur ou mineur se décide sur toute la tenue : au temps par temps, il clignoterait.
		const held = said.slice(i, j).flat().filter((beat) => beat.root === roots[i])
		const third = most(held.flatMap((beat) => (beat.third ? [beat.third] : []))) ?? null
		const symbol = most(held.filter((beat) => beat.third === third).map((beat) => beat.symbol)) ?? null
		for (; i < j; i++) result.push(symbol)
	}
	return result
}

const together = (base: Take, faces: Facing[]) => vote(
	base.beats.map((_, i) => faces.flatMap(({ pairs, take }) => (pairs[i] >= 0 ? [take.beats[pairs[i]]] : []))),
	base.beats.map((beat) => beat.bar)
)

/** Remet une suite de temps en accords de mesure. */
function chordsOf(bar: Bar, beats: (string | null)[]): Bar['chords'] {
	const step = (bar.end_ms - bar.start_ms) / beats.length
	return beats.flatMap((symbol, k) => (k && symbol === beats[k - 1] ? [] : [{ offset_ms: Math.round(k * step), symbol, review: 'suggested' as const }]))
}
/** Choisit une façon de jouer cette mesure. */
export const playBar = (grid: GridV1, id: string, beats: (string | null)[]): GridV1 => {
	const bar = grid.bars.find((b) => b.id === id)
	return bar ? setBar(grid, id, { chords: chordsOf(bar, beats).map((chord) => ({ ...chord, review: 'approved' })) }) : grid
}

/**
 * `wanted` : la prise de départ demandée ; sinon celle qui ressemble le plus aux autres, de préférence
 * parmi celles dont un membre a gardé la grille. `null` s'il n'y a pas deux prises à comparer.
 */
export async function gatherTakes(inputs: TakeGridInput[], wanted: number | null = null, breathe = async () => {}): Promise<TakesGrid | null> {
	const read_ = inputs.map(readTake).filter((take) => take.beats.length >= 16)
	if (read_.length < 2) return null
	const pace = median(read_.map((take) => take.pace))
	const counted = read_.map((take) => recount(take, pace))
	const flats = counted.filter(({ grid }) => /^([A-G]b|F$|Dm$|Gm$|Cm$|Fm$)/.test(grid.key.symbol ?? '')).length * 2 > counted.length
	// Seule une prise comptée comme les autres peut prêter ses barres.
	const able = new Set(counted.filter((take, i) => take === read_[i]).map((take) => take.id))
	const lengths = counted.filter((take) => able.has(take.id)).map((take) => take.beats.length)
	const start = counted.find((take) => able.has(take.id) && (wanted === null ? take.beats.length === median(lengths) : take.id === wanted))
	if (!start) return null
	const takes: Take[] = []
	for (const take of counted) {
		takes.push(take === start ? take : transposed(take, -transposition(take.beats, start.beats), flats))
		await breathe()
	}

	let base = start
	if (wanted === null) {
		// Un temps sur deux suffit à dire qui ressemble à qui.
		const thin = takes.map((take) => ({ ...take, beats: take.beats.filter((beat) => beat.pulse % 2 === 0) }))
		const total = takes.map(() => 0)
		for (let i = 0; i < thin.length; i++) for (let j = 0; j < i; j++) {
			const [short, long] = [thin[i].beats.length, thin[j].beats.length].sort((a, b) => a - b)
			// Une prise partielle ferait un mauvais départ : la longueur compte ici.
			const shared = (face(thin[i], thin[j]).match * short) / long
			total[i] += shared
			total[j] += shared
			await breathe()
		}
		const scores = takes.map((take, i) => {
			const bars = take.grid.bars
			// À ressemblance égale, des barres sûres valent mieux.
			const sure = bars.filter((bar) => bar.timing === 'estimated' || bar.timing === 'confirmed').length / bars.length
			return { take, score: total[i] / (takes.length - 1) * (.8 + .2 * sure) }
		}).filter(({ take }) => able.has(take.id)).sort((a, b) => b.score - a.score)
		base = scores.find(({ take, score }) => take.saved && score > scores[0].score * .7)?.take ?? scores[0].take
	}

	const faces: Facing[] = []
	for (const take of takes) { faces.push(face(base, take)); await breathe() }
	const voters = faces.filter((f) => f.match >= ALIKE)
	const rows = base.grid.bars.map((): number[] => [])
	base.beats.forEach((beat, i) => rows[beat.bar].push(i))
	/** Les temps d'une suite, mesure par mesure, sans les accords posés un temps à côté. */
	const tidy = (beats: (string | null | undefined)[]) => rows.map((row) => settle(row.map((i) => beats[i] ?? null), beats[row[0] - 1], beats[row.at(-1)! + 1]))
	const shared = tidy(together(base, voters))
	const played = voters.map(({ pairs, take }) => tidy(base.beats.map((_, i) => (pairs[i] >= 0 ? take.beats[pairs[i]].symbol : undefined))))

	let grid: GridV1 = { ...base.grid, key: { symbol: most(voters.map(({ take }) => take.grid.key.symbol)) ?? null, review: 'suggested' } }
	const bars: BarVersions[] = []
	base.grid.bars.forEach((bar, b) => {
		if (!rows[b].length) return
		const versions: BarVersion[] = [{ beats: shared[b], takes: [] }]
		const members = new Map<BarVersion, (string | null)[][]>()
		voters.forEach(({ take, pairs }, v) => {
			const met = rows[b].filter((i) => pairs[i] >= 0)
			if (met.length * 2 < rows[b].length) return
			const beats = played[v][b]
			let version = versions.find((other) => alike(beats, other.beats))
			if (!version) versions.push((version = { beats, takes: [] }))
			version.takes.push({ id: take.id, at_ms: take.at[pairs[met[0]]] })
			members.set(version, [...(members.get(version) ?? []), beats])
		})
		// Chaque façon de jouer s'écrit d'après toutes les prises qui l'ont : l'une entend la tierce, l'autre pas.
		for (const [version, said] of members)
			version.beats = vote(version.beats.map((_, k) => said.flatMap((beats) => (beats[k] === null ? [] : [{ ...heard(beats[k]), symbol: beats[k] }]))), rows[b].map(() => 0))
		// Le vote temps par temps peut mélanger deux façons de jouer : personne ne joue ce mélange.
		const kept = versions.filter((version) => version.takes.length).sort((a, b) => b.takes.length - a.takes.length)
		const chosen = kept.length ? kept : versions
		grid = setBar(grid, bar.id, { chords: chordsOf(bar, chosen[0].beats) })
		bars.push({ id: bar.id, versions: chosen })
	})
	return {
		base: base.id, grid, bars,
		counted: voters.map(({ take }) => take.id), left_out: inputs.map(({ id }) => id).filter((id) => !voters.some(({ take }) => take.id === id))
	}
}

/** Une question à trancher : la même divergence, à chaque retour du même passage. */
export type Question = { bars: string[]; versions: BarVersion[] }

const label = (beats: (string | null)[]) => beats.map((symbol) => { const { root, third } = heard(symbol); return `${root}${third ?? ''}` }).join()

/** Les endroits où plusieurs prises jouent autre chose, les passages semblables n'en faisant qu'un. */
export function questionsOf({ bars }: Pick<TakesGrid, 'bars'>): Question[] {
	const found = new Map<string, Question>()
	bars.forEach(({ id, versions }, i) => {
		const total = versions.reduce((sum, version) => sum + version.takes.length, 0)
		const around = [bars[i - 1]?.versions[0].beats.at(-1), ...versions[0].beats, bars[i + 1]?.versions[0].beats[0]].filter((symbol) => symbol !== undefined)
		const within = (symbol: string | null, list: (string | null)[]) => list.some((other) => agrees(heard(symbol), heard(other)))
		const real = versions.filter((version, k) => !k || (version.takes.length >= REPEATED && version.takes.length >= total * SHARE
			&& !version.beats.includes(null)
			// Les mêmes accords, changés un peu plus tôt ou plus tard : une affaire de placement.
			&& !(version.beats.every((symbol) => within(symbol, around)) && version.beats.some((symbol) => within(symbol, versions[0].beats)))))
		if (real.length < 2) return
		// Le même endroit d'une boucle : les mêmes accords avant, pendant et après, la même divergence.
		const place = [-1, 0, 1].map((k) => (bars[i + k] ? label(bars[i + k].versions[0].beats) : '')).join('|')
		const known = found.get(place)
		if (known) {
			known.bars.push(id)
			for (const version of real) {
				const twin = known.versions.find((other) => alike(other.beats, version.beats))
				if (twin) twin.takes.push(...version.takes.filter((take) => !twin.takes.some((other) => other.id === take.id)))
				else known.versions.push({ ...version, takes: [...version.takes] })
			}
		} else found.set(place, { bars: [id], versions: real.map((version) => ({ ...version, takes: [...version.takes] })) })
	})
	return [...found.values()]
}

/**
 * La grille commune, là où le groupe a déjà tranché : les accords et les sections de sa référence y
 * prennent leur place. Retrouvées par calcul, les sections sont à confirmer.
 */
export function followReference(grid: GridV1, reference: SongGridV1): { grid: GridV1; settled: string[] } {
	const comparison = compareGrids(grid, reference)
	if (!comparison || comparison.match < CLOSE || comparison.shift) return { grid, settled: [] }
	let next = grid
	const settled: string[] = []
	for (const bar of grid.bars) {
		const diff = comparison.bars.get(bar.id)
		if (!diff?.expected.length || diff.open || (diff.kind !== 'same' && diff.kind !== 'changed') || diff.expected.includes(null)) continue
		next = playBar(next, bar.id, diff.held ?? spread(diff.expected, beatsOf(bar).length))
		settled.push(bar.id)
	}
	// Mesure pour mesure la même : rien n'a été retrouvé par calcul, ses sections restent validées.
	const same = !comparison.missing.length && grid.bars.length === reference.bars.length
		&& grid.bars.every((bar, i) => !!bar.meter === !!reference.bars[i].meter && beatsOf(bar).length === reference.bars[i].beats.length)
	if (same) return { grid: { ...next, parts: reference.parts.map(({ first, label }, i) => ({ id: `p${i + 1}`, first_bar_id: grid.bars[first].id, label, review: 'approved' as const })) }, settled }
	return { grid: comparison.parts.length ? suggestParts(next, comparison.parts) : next, settled }
}

/** Des accords écrits à la suite, partagés également entre les temps de la mesure. */
export const spread = (chords: (string | null)[], pulses: number): (string | null)[] =>
	Array.from({ length: pulses }, (_, k) => chords[Math.min(chords.length - 1, Math.floor((k * chords.length) / pulses))])
