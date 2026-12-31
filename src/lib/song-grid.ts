/**
 * Grille de référence d'un morceau, et comparaison avec celle d'une prise.
 *
 * La référence est écrite en mesures et en temps, jamais en secondes : chaque prise a son tempo.
 * Les comparer, c'est recaler deux suites de temps l'une sur l'autre — un couplet sauté, une intro
 * plus longue ou un premier temps décalé ne doivent pas rendre fausse toute la suite.
 */
import { barPulses, partSpans, pulseOf, pulsesOf, type Bar, type GridV1, type Meter } from './recording-grid.ts'

export type SongBar = {
	/** `null` : passage sans pulsation. */
	meter: Meter | null
	/** L'accord de chaque temps. `null` = on ne sait pas, `N` = rien ne joue. */
	beats: (string | null)[]
	/** Recopiée de la feuille quand le groupe a choisi un accord ailleurs (sheet-choices.ts) : ici, il n'a encore rien décidé. */
	open?: true
}
export type SongGridV1 = {
	schema_version: 1
	key: string | null
	bars: SongBar[]
	parts: { first: number; label: string }[]
	/** Tirée de plusieurs prises (takes-grid.ts) : combien. Absent : copie de la grille d'une seule. */
	takes?: number
}

/** L'accord qui tient à chaque temps de la mesure. */
export function beatsOf(bar: Bar): (string | null)[] {
	const beats: (string | null)[] = Array.from({ length: barPulses(bar) }, () => null)
	for (const chord of bar.chords) beats.fill(chord.symbol, pulseOf(bar, chord))
	return beats
}

/** La grille d'une prise, sortie du temps de cette prise. */
export function songGridFrom(grid: GridV1): SongGridV1 {
	return {
		schema_version: 1,
		key: grid.key.symbol,
		bars: grid.bars.map((bar) => ({ meter: bar.meter, beats: beatsOf(bar) })),
		parts: partSpans(grid).map(({ first, label }) => ({ first, label }))
	}
}

/** Suite d'accords d'une mesure, sans répéter celui qui tient. */
const changes = (beats: (string | null)[]) => beats.filter((symbol, i) => i === 0 || symbol !== beats[i - 1])

/** Un temps d'une grille sans instants (`showSongGrid`). */
export const BEAT_MS = 500
/** La référence, dans la forme que les écrans de grille savent montrer. Ses instants ne veulent rien dire. */
export function showSongGrid(song: SongGridV1): GridV1 {
	let at = 0
	const bars = song.bars.map((bar, i): Bar => {
		const start = at
		at += bar.beats.length * BEAT_MS
		return {
			id: `b${i + 1}`, start_ms: start, end_ms: at, meter: bar.meter, timing: bar.meter ? 'confirmed' : 'free',
			chords: bar.beats.flatMap((symbol, k) => k && symbol === bar.beats[k - 1] ? [] : [{ offset_ms: k * BEAT_MS, symbol, review: 'approved' as const }])
		}
	})
	return {
		schema_version: 1, duration_ms: at, key: { symbol: song.key, review: 'approved' }, bars,
		parts: song.parts.map(({ first, label }, i) => ({ id: `p${i + 1}`, first_bar_id: `b${first + 1}`, label, review: 'approved' as const }))
	}
}

// --- Accords ---

export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const pitch = (note: string) => (LETTERS[note[0]] + (note[1] === '#' ? 1 : note[1] === 'b' ? 11 : 0)) % 12
/** La fondamentale d'un accord, de 0 (do) à 11 (si). */
export const pitchOf = (symbol: string) => pitch(symbol.slice(0, 2))

const REST = 12
const UNKNOWN = 13
/** Ce que l'analyse sait entendre : une fondamentale, et une tierce ou son absence. `dim` : mineure, sous une quinte diminuée. */
export type Heard = { root: number; third: 'major' | 'minor' | 'dim' | null }
export function heard(symbol: string | null): Heard {
	if (symbol === null) return { root: UNKNOWN, third: null }
	if (symbol === 'N') return { root: REST, third: null }
	const [, note, rest] = symbol.match(/^([A-G][#b]?)(.*)$/)!
	const third = /^(5|7?sus)/.test(rest) ? null : /^(dim|°|ø|(m(?!aj)|-)7?\(?b5)/.test(rest) ? 'dim' : /^(m(?!aj)|-)/.test(rest) ? 'minor' : 'major'
	return { root: pitch(note), third }
}
/** Une septième, une basse ou une tierce qu'on n'entend pas ne font pas un autre accord. */
export const agrees = (a: Heard, b: Heard) => a.root === UNKNOWN || b.root === UNKNOWN
	|| (a.root === b.root && (a.third === b.third || a.third === null || b.third === null))

export function transpose(symbol: string | null, by: number, flats: boolean): string | null {
	if (!by || symbol === null || symbol === 'N') return symbol
	return symbol.replace(/(^|\/)([A-G][#b]?)/g, (_, slash: string, note: string) => slash + (flats ? FLATS : SHARPS)[(pitch(note) + by + 12) % 12])
}

// --- Recalage ---

export type Beat = Heard & { bar: number; pulse: number; symbol: string | null }
/** Les temps battus : un passage libre n'a pas de mesures à comparer. */
export const beatsIn = (bars: { meter: Meter | null; beats: (string | null)[] }[]): Beat[] => bars.flatMap((bar, i) =>
	bar.meter ? bar.beats.map((symbol, pulse) => ({ ...heard(symbol), bar: i, pulse, symbol })) : [])

const OPEN = 1.6
const EXTEND = .3
/** Une prise partielle ne dit rien contre la référence : ses bords ne coûtent presque rien. */
const EDGE = .02

function likeness(a: Beat, b: Beat, shift: number): number {
	// Deux premiers temps vont ensemble : un trou tombe alors sur des mesures entières.
	const bar = !a.pulse && !b.pulse ? .35 : !a.pulse || !b.pulse ? -.15 : 0
	if (a.root === UNKNOWN || b.root === UNKNOWN) return .2 + bar
	if (a.root === REST || b.root === REST) return (a.root === b.root ? 1 : -.6) + bar
	if (a.root !== (b.root + shift) % 12) return -1 + bar
	// Diminué ou mineur : un écart à montrer, pas de quoi recaler les deux grilles autrement.
	const plain = (third: Heard['third']) => (third === 'dim' ? 'minor' : third)
	return (plain(a.third) === plain(b.third) || a.third === null || b.third === null ? 1 : -.2) + bar
}

/**
 * Le meilleur alignement de deux suites, trous compris. Rend pour chaque temps de `a` son vis-à-vis
 * dans `b`, ou -1. Trois couches : vis-à-vis, trou dans `b`, trou dans `a` (Gotoh).
 */
export function align(a: Beat[], b: Beat[], shift: number, trace = true): { score: number; pairs: Int32Array } {
	const [n, m] = [a.length, b.length]
	const width = m + 1
	const from = trace ? new Uint8Array((n + 1) * width) : null
	let meet = new Float32Array(width).fill(-1e9)
	let skipA = new Float32Array(width).fill(-1e9)
	let skipB = new Float32Array(width).fill(-1e9)
	meet[0] = 0
	for (let j = 1; j <= m; j++) { skipB[j] = -EDGE * j; if (from) from[j] = 2 << 4 }
	for (let i = 1; i <= n; i++) {
		const nextMeet = new Float32Array(width).fill(-1e9)
		const nextA = new Float32Array(width).fill(-1e9)
		const nextB = new Float32Array(width).fill(-1e9)
		nextA[0] = -EDGE * i
		if (from) from[i * width] = i === 1 ? 0 : 1 << 2
		for (let j = 1; j <= m; j++) {
			// D'où l'on vient : 0 vis-à-vis, 1 temps de `a` sans pareil, 2 temps de `b` sans pareil.
			let best = meet[j - 1], state = 0
			if (skipA[j - 1] > best) { best = skipA[j - 1]; state = 1 }
			if (skipB[j - 1] > best) { best = skipB[j - 1]; state = 2 }
			nextMeet[j] = best + likeness(a[i - 1], b[j - 1], shift)
			let code = state

			const [openA, moreA] = j === m ? [EDGE, EDGE] : [OPEN, EXTEND]
			best = meet[j] - openA; state = 0
			if (skipA[j] - moreA > best) { best = skipA[j] - moreA; state = 1 }
			if (skipB[j] - openA > best) { best = skipB[j] - openA; state = 2 }
			nextA[j] = best
			code |= state << 2

			const [openB, moreB] = i === n ? [EDGE, EDGE] : [OPEN, EXTEND]
			best = nextMeet[j - 1] - openB; state = 0
			if (nextB[j - 1] - moreB > best) { best = nextB[j - 1] - moreB; state = 2 }
			if (nextA[j - 1] - openB > best) { best = nextA[j - 1] - openB; state = 1 }
			nextB[j] = best
			code |= state << 4
			if (from) from[i * width + j] = code
		}
		meet = nextMeet; skipA = nextA; skipB = nextB
	}
	const last = [meet[m], skipA[m], skipB[m]]
	let state = last.indexOf(Math.max(...last))
	const pairs = new Int32Array(n).fill(-1)
	if (from) {
		let i = n, j = m
		while (i > 0 || j > 0) {
			const code = from[i * width + j]
			if (state === 0) { pairs[--i] = --j; state = code & 3 }
			else if (state === 1) { i--; state = (code >> 2) & 3 }
			else { j--; state = (code >> 4) & 3 }
		}
	}
	return { score: Math.max(...last), pairs }
}

/** Au-delà, ce n'est plus un morceau. */
const MAX_BEATS = 3000

/** De combien de demi-tons la prise est au-dessus de la référence : la même grille, un capo plus haut. */
export function transposition(take: Beat[], song: Beat[]): number {
	const count = (beats: Beat[]) => {
		const sum = new Array<number>(12).fill(0)
		for (const { root } of beats) if (root < 12) sum[root]++
		return sum
	}
	const [mine, theirs] = [count(take), count(song)]
	const fit = (shift: number) => theirs.reduce((sum, n, root) => sum + Math.min(n * take.length, mine[(root + shift) % 12] * song.length), 0)
	const likely = [...Array(11).keys()].map((k) => k + 1).sort((a, b) => fit(b) - fit(a)).slice(0, 3)
	// Dans le doute, elle est dans le ton.
	const inKey = align(take, song, 0, false).score + .15 * Math.min(take.length, song.length)
	const best = likely.map((shift) => ({ shift, score: align(take, song, shift, false).score })).sort((a, b) => b.score - a.score)[0]
	return best.score > inKey ? best.shift : 0
}

// --- Comparaison ---

export type BarDiff = {
	/** `extra` : la référence n'a pas cette mesure. `free` : rien n'y bat, elle ne se compare pas. */
	kind: 'same' | 'changed' | 'extra' | 'free'
	/** Les accords de la référence à cet endroit, dans le ton de la prise. */
	expected: (string | null)[]
	/** Les mêmes, temps par temps, quand toute la mesure se retrouve. */
	held?: (string | null)[]
	/** Rien n'est décidé là (`SongBar.open`). */
	open?: true
}
export type Comparison = {
	/** Demi-tons de la prise par rapport à la référence, de -5 à 6. */
	shift: number
	bars: Map<string, BarDiff>
	/** Mesures de la référence que la prise ne joue pas, juste avant cette mesure. */
	missing: { before: string; bars: (string | null)[][] }[]
	/** Ce que la prise ne joue pas avant son début ou après sa fin : une prise partielle. */
	unplayed: { before: number; after: number }
	/** Le premier temps ne tombe pas au même endroit, à partir de cette mesure. */
	downbeat: { id: string; beats: number; bars: number } | null
	/** Les sections de la référence, aux instants de la prise. */
	parts: { start_ms: number; label: string }[]
	same: number
	/** Part de mesures semblables, de 0 à 1, sans compter ce qu'une prise partielle ne joue pas. */
	match: number
}

export function compareGrids(grid: GridV1, song: SongGridV1): Comparison | null {
	const bars = grid.bars.map((bar) => ({ meter: bar.meter, beats: beatsOf(bar) }))
	const [take, wanted] = [beatsIn(bars), beatsIn(song.bars)]
	if (!take.length || !wanted.length || take.length > MAX_BEATS || wanted.length > MAX_BEATS) return null
	const shift = transposition(take, wanted)
	const { pairs } = align(take, wanted, shift)
	const flats = /^([A-G]b|F$|Dm$|Gm$|Cm$|Fm$)/.test(grid.key.symbol ?? '')
	const asked = wanted.map((beat) => ({ ...beat, ...(beat.root < 12 ? { root: (beat.root + shift) % 12 } : {}), symbol: transpose(beat.symbol, shift, flats) }))

	const back = new Int32Array(wanted.length).fill(-1)
	pairs.forEach((r, t) => { if (r >= 0) back[r] = t })
	// Un accord posé un temps trop tôt ou trop tard reste le bon.
	const near = (beat: Beat, others: Beat[], at: number) => [at, at - 1, at + 1].some((k) => others[k] && agrees(beat, others[k]))

	const result = new Map<string, BarDiff>()
	const byBar = grid.bars.map((): number[] => [])
	take.forEach((beat, t) => byBar[beat.bar].push(t))
	const offsets: { id: string; beats: number }[] = []
	grid.bars.forEach((bar, i) => {
		const beats = byBar[i]
		if (!beats.length) return result.set(bar.id, { kind: 'free', expected: [] })
		const met = beats.filter((t) => pairs[t] >= 0)
		if (met.length * 2 < beats.length) return result.set(bar.id, { kind: 'extra', expected: [] })
		const right = met.every((t) => near(take[t], asked, pairs[t]) && near(asked[pairs[t]], take, t))
		result.set(bar.id, { kind: right ? 'same' : 'changed', expected: changes(met.map((t) => asked[pairs[t]].symbol)), ...(met.length === beats.length ? { held: beats.map((t) => asked[pairs[t]].symbol) } : {}) })
		const head = asked[pairs[met[0]]]
		if (song.bars[head.bar].open) result.get(bar.id)!.open = true
		const size = song.bars[head.bar].beats.length
		offsets.push({ id: bar.id, beats: (((take[met[0]].pulse - head.pulse) % size) + size) % size })
	})

	// Là où la référence n'a pas de pulsation, des mesures battues ne sont pas en plus : c'est le même
	// passage, que l'analyse a su compter cette fois.
	const loose = (from: number, to: number) => song.bars.slice(from, to).some((bar) => !bar.meter)
	for (let i = 0; i < grid.bars.length; i++) {
		if (result.get(grid.bars[i].id)!.kind !== 'extra') continue
		let j = i
		while (grid.bars[j + 1] && result.get(grid.bars[j + 1].id)!.kind === 'extra') j++
		const facing = (step: 1 | -1, start: number) => {
			for (let k = start; grid.bars[k]; k += step) {
				const t = byBar[k].find((beat) => pairs[beat] >= 0)
				if (t !== undefined) return wanted[pairs[t]].bar
			}
			return step > 0 ? song.bars.length : 0
		}
		if (loose(facing(-1, i - 1), facing(1, j + 1))) for (let k = i; k <= j; k++) result.set(grid.bars[k].id, { kind: 'free', expected: [] })
		i = j
	}

	// Ce que la prise saute : les mesures de la référence dont moins de la moitié a un vis-à-vis.
	const met = song.bars.map(() => 0)
	back.forEach((t, r) => { if (t >= 0) met[wanted[r].bar]++ })
	const [first, last] = [back.findIndex((t) => t >= 0), back.findLastIndex((t) => t >= 0)]
	const missing: Comparison['missing'] = []
	const unplayed = { before: 0, after: 0 }
	song.bars.forEach((bar, i) => {
		if (!bar.meter || met[i] * 2 >= bar.beats.length) return
		const start = wanted.findIndex((beat) => beat.bar === i)
		if (first < 0 || start < first) return unplayed.before++
		if (start > last) return unplayed.after++
		let r = start + bar.beats.length
		while (back[r] < 0) r++
		// La prise s'arrête au milieu de cette mesure : plus rien ne suit.
		if (r >= back.length) return unplayed.after++
		const next = take[back[r]]
		const at = next.pulse * 2 >= bars[next.bar].beats.length ? next.bar + 1 : next.bar
		// Jouées sans pulsation nette, elles ne manquent pas.
		if (grid.bars[at - 1]?.meter === null || !grid.bars[at]) return
		const chords = changes(asked.slice(start, start + bar.beats.length).map((beat) => beat.symbol))
		const open = missing.at(-1)
		if (open?.before === grid.bars[at].id) open.bars.push(chords)
		else missing.push({ before: grid.bars[at].id, bars: [chords] })
	})

	// Un premier temps qui ne tombe pas au même endroit, sur quatre mesures de suite au moins.
	let downbeat: Comparison['downbeat'] = null
	for (let i = 0; i < offsets.length;) {
		let j = i
		while (j < offsets.length && offsets[j].beats === offsets[i].beats) j++
		if (offsets[i].beats && j - i >= 4 && !downbeat) downbeat = { ...offsets[i], bars: j - i }
		i = j
	}

	const parts: Comparison['parts'] = []
	const isFree = (at: number) => !!grid.bars[at] && result.get(grid.bars[at].id)!.kind === 'free'
	const put = (at: number, label: string) => {
		if (grid.bars[at] && parts.at(-1)?.start_ms !== grid.bars[at].start_ms) parts.push({ start_ms: grid.bars[at].start_ms, label })
	}
	/** Section sans un temps battu : elle se place quand on sait où commence la suivante. */
	let waiting: string | null = null
	let reached = -1
	song.parts.forEach(({ first: from, label }, k) => {
		const end = song.parts[k + 1]?.first ?? song.bars.length
		// Le début de la section, ou sa première mesure jouée si la prise l'entame plus loin.
		const r = wanted.findIndex((beat, i) => beat.bar >= from && beat.bar < end && back[i] >= 0)
		if (r < 0) {
			if (song.bars.slice(from, end).every((bar) => !bar.meter)) waiting = label
			return
		}
		const beat = take[back[r]]
		let at = beat.pulse * 2 >= bars[beat.bar].beats.length && grid.bars[beat.bar + 1] ? beat.bar + 1 : beat.bar
		// Une section qui s'ouvre sans pulsation commence avec ce passage, pas à son premier temps battu.
		if (!song.bars[from].meter) while (isFree(at - 1)) at--
		else if (waiting) {
			let lead = at
			while (isFree(lead - 1)) lead--
			if (lead < at) put(lead, waiting)
		}
		waiting = null
		put(at, label)
	})
	take.forEach((beat, t) => { if (pairs[t] >= 0) reached = beat.bar })
	if (waiting && isFree(reached + 1)) put(reached + 1, waiting)

	const kinds = [...result.values()].map((diff) => diff.kind)
	const same = kinds.filter((kind) => kind === 'same').length
	const counted = kinds.filter((kind) => kind !== 'free').length + missing.reduce((sum, gap) => sum + gap.bars.length, 0)
	return { shift: shift > 6 ? shift - 12 : shift, bars: result, missing, unplayed, downbeat, parts, same, match: same / counted }
}
