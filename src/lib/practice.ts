/**
 * Suivre une feuille écrite en mesures pendant qu'une prise joue : à quel instant tombe chacun de ses
 * temps. La feuille est recalée sur la grille de la prise, comme une grille de référence (song-grid.ts).
 */
import type { MeasuredSheet } from './measured-sheet.ts'
import type { GridV1 } from './recording-grid.ts'
import { agrees, align, heard, transpose, transposition, type Beat } from './song-grid.ts'
import { ALIKE, median, readTake, recount, type Take } from './takes-grid.ts'

export type TakeTiming = {
	/** L'instant de chaque temps de la feuille, en ms ; `null` : la prise ne le joue pas. */
	at: (number | null)[]
	/** Les sections jouées, au moins pour moitié. */
	played: boolean[]
	/** Les sections qu'elle joue sans doute, d'après le temps qu'elle leur laisse, mais où rien ne bat assez nettement. */
	loose: boolean[]
	/** Demi-tons de la prise par rapport à la feuille, de -5 à 6. */
	shift: number
	/** Part des temps qui se retrouvent, de 0 à 1. */
	match: number
	/** Part de la prise que la feuille raconte, de 0 à 1 : un couplet effacé s'y voit, pas dans `match`. */
	covered: number
}
/** En dessous, ce n'est pas cette feuille que joue la prise. */
export const FOLLOWS = ALIKE

function sheetBeats(sheet: MeasuredSheet): Beat[] {
	let bar = -1
	const starts = new Set(sheet.bars)
	let pulse = 0
	return sheet.beats.map((symbol, i) => {
		if (starts.has(i)) { bar++; pulse = 0 } else pulse++
		return { ...heard(symbol), bar, pulse, symbol }
	})
}

export function followTake(sheet: MeasuredSheet, grid: GridV1): TakeTiming | null {
	const take = readTake({ id: 0, grid, saved: true })
	const wanted = sheetBeats(sheet)
	if (take.beats.length < 8 || wanted.length < 8 || take.beats.length > 3000 || wanted.length > 3000) return null

	const face = (counted: Take) => {
		const by = transposition(counted.beats, wanted)
		const asked = wanted.map((beat) => {
			const symbol = transpose(beat.symbol, by, false)
			return { ...beat, ...heard(symbol), symbol }
		})
		const { pairs } = align(asked, counted.beats, 0)
		let same = 0
		pairs.forEach((j, i) => { if (j >= 0 && agrees(asked[i], counted.beats[j])) same++ })
		// Comptée à moitié, une prise ressemble encore à la feuille, mais un temps sur deux y reste sans pareil.
		const met = [...pairs.keys()].filter((i) => pairs[i] >= 0)
		const span = met.length ? Math.max(met.at(-1)! - met[0], pairs[met.at(-1)!] - pairs[met[0]]) + 1 : 1
		return { counted, by, pairs, covered: same / counted.beats.length, match: same / Math.min(asked.length, counted.beats.length), dense: same / span }
	}
	let best = face(take)
	// L'analyse compte parfois à moitié ou au double.
	if (best.dense < .75) for (const pace of [take.pace / 2, take.pace * 2]) {
		const other = face(recount(take, pace))
		if (other.dense > best.dense + .1) best = other
	}

	const at = [...best.pairs].map((j) => (j < 0 ? null : best.counted.at[j]))
	const pace = best.counted.at.length > 1 ? (best.counted.at.at(-1)! - best.counted.at[0]) / (best.counted.at.length - 1) : 500
	// Un temps que l'analyse a manqué au milieu d'un passage joué : réparti entre ses voisins.
	for (let i = 0; i < at.length;) {
		if (at[i] !== null) { i++; continue }
		let j = i
		while (j < at.length && at[j] === null) j++
		if (i && j < at.length && j - i <= 8) {
			const [before, after] = [at[i - 1]!, at[j]!]
			if (after - before < (j - i + 3) * pace * 1.7) for (let k = i; k < j; k++) at[k] = Math.round(before + ((after - before) * (k - i + 1)) / (j - i + 1))
		}
		i = j
	}
	const played = sheet.sections.map(({ from, to }) => at.slice(from, to).filter((t) => t !== null).length * 2 >= to - from)
	const usual = median(at.flatMap((t, i) => (i && t !== null && at[i - 1] !== null ? [t - at[i - 1]!] : [])))
	return {
		at, played,
		loose: sheet.sections.map(({ from, to }, s) => {
			if (played[s]) return false
			const before = at.slice(0, from).findLast((t) => t !== null) ?? 0
			const after = at.slice(to).find((t) => t != null) ?? grid.bars.at(-1)!.end_ms
			return after - before > ((to - from) * usual) / 2
		}),
		shift: best.by > 6 ? best.by - 12 : best.by,
		match: best.match,
		covered: best.covered
	}
}

/** Ce qu'une feuille modifiée fait perdre à « Jouer ». */
export type SheetLoss = {
	/** Elle n'est plus écrite en mesures du tout. */
	unmeasured: boolean
	/** Fautes de plus qu'avant. */
	faults: number
	bars: { before: number; after: number }
	/** La prise qu'elle suit moins bien, et la part qu'elle en raconte. */
	take: { take: number; before: number; after: number } | null
}

/** Une retouche ordinaire déplace la ressemblance de quelques points ; au-delà, un passage manque ou ne va plus. */
const DROP = .1

/** `null` : rien à signaler. `timings` : la même prise, suivie par l'une et l'autre feuille. */
export function sheetLoss(before: MeasuredSheet | null, after: MeasuredSheet | null, timings: { take: number; before: TakeTiming | null; after: TakeTiming | null } | null): SheetLoss | null {
	// Elle ne suivait rien : personne n'y perd.
	if (!before?.beats.length) return null
	const unmeasured = !after?.beats.length
	const faults = unmeasured ? 0 : Math.max(0, after.errors.length - before.errors.length)
	const was = timings?.before && timings.before.match >= FOLLOWS ? timings.before : null
	const now = timings?.after ?? null
	const worse = !unmeasured && was && (!now || now.match < FOLLOWS || now.covered < was.covered - DROP)
	if (!unmeasured && !faults && !worse) return null
	return {
		unmeasured, faults,
		bars: { before: before.bars.length, after: after?.bars.length ?? 0 },
		take: worse ? { take: timings!.take, before: was.covered, after: now?.covered ?? 0 } : null
	}
}
