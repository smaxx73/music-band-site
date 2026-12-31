/**
 * Les endroits de la feuille où le groupe a quelque chose à choisir : ses prises n'y jouent pas toujours pareil, ou la
 * feuille ne dit pas ce qu'elles jouent, ni ce qui a été décidé. Chaque prise est recalée sur la feuille, comme pour
 * la suivre (practice.ts) : les mesures sont donc toujours celles qu'on lit. Rien ne se choisit ici.
 */
import type { MeasuredSheet } from './measured-sheet.ts'
import { FOLLOWS, followTake } from './practice.ts'
import type { GridV1 } from './recording-grid.ts'
import { decidedBars } from './sheet-reference.ts'
import { heard, transpose, type SongGridV1 } from './song-grid.ts'
import { alike, questionsOf, settle, vote, type BarVersion, type BarVersions, type TakeGridInput } from './takes-grid.ts'

export type SheetChoice = {
	/** Rang des mesures concernées dans la feuille : tous les passages semblables, et ceux que la feuille n'écrit qu'une fois. */
	bars: number[]
	/** La plus jouée d'abord. Une version décidée que personne ne joue n'a pas de prise. */
	versions: BarVersion[]
	/** Ce que le groupe a décidé là, au ton de la feuille. */
	decided: (string | null)[] | null
	/** Décidé, et la feuille le dit. */
	settled: boolean
}
/** Ce que jouent les prises, avant de regarder ce qui a été décidé. */
export type SheetTakes = { choices: Pick<SheetChoice, 'bars' | 'versions'>[]; bars: BarVersions[]; counted: number }

/** L'accord qui tient à cet instant de la prise. */
function chordAt(grid: GridV1, ms: number): string | null {
	// Les instants sont arrondis.
	const bar = grid.bars.findLast((b) => b.start_ms <= ms + 1)
	return bar?.chords.findLast((chord) => bar.start_ms + chord.offset_ms <= ms + 20)?.symbol ?? null
}
const writtenIn = (sheet: MeasuredSheet, bar: number) =>
	sheet.beats.slice(sheet.bars[bar], sheet.bars[bar + 1]).map((symbol) => (symbol === null ? null : sheet.shapes.names[symbol] ?? symbol))

/** `versions` rejoint `into` : une même façon de jouer n'y est qu'une fois, une même prise aussi. */
function gather(into: BarVersion[], versions: BarVersion[]) {
	for (const { beats, takes } of versions) {
		const twin = into.find((other) => alike(other.beats, beats))
		if (twin) twin.takes.push(...takes.filter((take) => !twin.takes.some(({ id }) => id === take.id)))
		else into.push({ beats, takes: [...takes] })
	}
	return into.sort((a, b) => b.takes.length - a.takes.length)
}

export async function sheetTakes(sheet: MeasuredSheet, takes: TakeGridInput[], breathe = async () => {}): Promise<SheetTakes> {
	const flats = sheet.beats.some((symbol) => symbol?.[1] === 'b')
	const played: { id: number; at: (number | null)[]; beats: (string | null | undefined)[] }[] = []
	for (const { id, grid } of takes) {
		const timing = followTake(sheet, grid)
		await breathe()
		if (!timing || timing.match < FOLLOWS) continue
		played.push({ id, at: timing.at, beats: timing.at.map((ms) => (ms === null ? undefined : transpose(chordAt(grid, ms), (12 - timing.shift) % 12, flats))) })
	}
	const bars = sheet.bars.flatMap((from, i): BarVersions[] => {
		const to = sheet.bars[i + 1] ?? sheet.beats.length
		const versions: BarVersion[] = []
		const members = new Map<BarVersion, (string | null)[][]>()
		for (const { id, at, beats } of played) {
			const row = beats.slice(from, to)
			if (row.filter((symbol) => symbol !== undefined).length * 2 < row.length) continue
			const mine = settle(row.map((symbol) => symbol ?? null), beats[from - 1], beats[to])
			let version = versions.find((other) => alike(mine, other.beats))
			if (!version) versions.push((version = { beats: mine, takes: [] }))
			version.takes.push({ id, at_ms: at.slice(from, to).find((ms) => ms !== null)! })
			members.set(version, [...(members.get(version) ?? []), mine])
		}
		// Chaque façon de jouer s'écrit d'après toutes les prises qui l'ont : l'une entend la tierce, l'autre pas.
		for (const [version, said] of members)
			version.beats = vote(version.beats.map((_, k) => said.flatMap((beats) => (beats[k] === null ? [] : [{ ...heard(beats[k]), symbol: beats[k] }]))), version.beats.map(() => 0))
		return versions.length ? [{ id: String(i), versions: versions.sort((a, b) => b.takes.length - a.takes.length) }] : []
	})

	const found = questionsOf({ bars }).map(({ bars, versions }) => ({ bars: bars.map(Number), versions }))
	const asked = new Set(found.flatMap((choice) => choice.bars))
	// Les prises s'accordent entre elles, mais pas avec la feuille.
	for (const { id, versions } of bars) {
		const [most] = versions
		if (asked.has(Number(id)) || most.takes.length < 2 || most.beats.includes(null) || alike(writtenIn(sheet, Number(id)), most.beats)) continue
		found.push({ bars: [Number(id)], versions: versions.filter((version) => version.takes.length > 1 || alike(writtenIn(sheet, Number(id)), version.beats)) })
	}

	// Un refrain ne s'écrit qu'une fois : ses passages se choisissent ensemble.
	const cellOf = (bar: number) => `${sheet.cells[bar].block}:${sheet.cells[bar].from}`
	const passages = new Map<string, number[]>()
	sheet.bars.forEach((_, i) => passages.set(cellOf(i), [...(passages.get(cellOf(i)) ?? []), i]))
	const heardIn = new Map(bars.map((bar) => [Number(bar.id), bar.versions]))
	const choices: SheetTakes['choices'] = []
	for (const { bars: at, versions } of found) {
		const all = new Set(at.flatMap((bar) => passages.get(cellOf(bar))!))
		const merged = gather([], versions)
		for (const bar of all) if (!at.includes(bar)) gather(merged, (heardIn.get(bar) ?? []).filter((version) => merged.some((other) => alike(other.beats, version.beats))))
		const known = choices.find((choice) => choice.bars.some((bar) => all.has(bar)))
		if (!known) choices.push({ bars: [...all].sort((a, b) => a - b), versions: merged })
		else {
			known.bars = [...new Set([...known.bars, ...all])].sort((a, b) => a - b)
			gather(known.versions, merged)
		}
	}
	return { choices, bars, counted: played.length }
}

/** Avec ce que le groupe a décidé : ce qui est réglé, et les endroits où la feuille s'en écarte. */
export function sheetChoices(sheet: MeasuredSheet, { choices, bars }: SheetTakes, reference: SongGridV1 | null): SheetChoice[] {
	const decided = decidedBars(sheet, reference)
	const asked = new Set(choices.flatMap((choice) => choice.bars))
	const apart = decided.flatMap((bar, i) => (bar && !bar.agreed && !asked.has(i) && bar.beats.length === writtenIn(sheet, i).length
		? [{ bars: [i], versions: bars.find(({ id }) => id === String(i))?.versions.filter(({ takes }) => takes.length > 1) ?? [] }] : []))
	return [...choices, ...apart].map(({ bars, versions }) => {
		const known = bars.flatMap((bar) => decided[bar] ?? [])
		const beats = known.find((bar) => !bar.agreed)?.beats ?? known[0]?.beats ?? null
		const shown = beats && !versions.some((version) => alike(version.beats, beats)) ? [...versions, { beats, takes: [] }] : versions
		return { bars, versions: shown, decided: beats, settled: bars.every((bar) => decided[bar]?.agreed) }
	}).sort((a, b) => a.bars[0] - b.bars[0])
}
