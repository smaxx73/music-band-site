/**
 * Décaler les paroles d'une feuille en mesures : une ligne, seule ou avec la suite de sa partie, commence plus tôt ou plus
 * tard. La musique ne bouge pas : mêmes mesures, mêmes accords, aux mêmes temps. Seuls les mots changent de mesure.
 */
import { bracket, nearestWord, readCell, writeCell } from './chord-correction.ts'
import type { MeasuredSheet } from './measured-sheet.ts'
import { meterLabel } from './recording-grid.ts'

/** Ce qu'une mesure porte de paroles : avant son premier accord, puis sous chacun. */
type Words = { lead: string; texts: string[] }
type Row = {
	/** Mesures, en rangs dans la feuille. */
	from: number
	to: number
	pickup: string
	/** Paroles écrites sous la ligne d'accords. */
	under: string | null
	/** Des paroles, d'une façon ou de l'autre. */
	sung: boolean
	/** Sa place dans la source. */
	start: number
	end: number
}

/** `by` : en mesures, négatif pour plus tôt. `rest` : avec la suite de la partie. */
export type Shift = { by: number; rest: boolean }

/**
 * Les sources décalées. `line` : la ligne, par sa section et son rang. `null` : pas la place, une ligne n'aurait plus de
 * mesure à elle, ou une mesure a une faute. Dans un refrain écrit une fois, tous ses passages changent.
 */
export function shiftLine(sources: string[], sheet: MeasuredSheet, line: { section: number; rank: number }, { by, rest }: Shift): string[] | null {
	if (!by) return sources
	const { sections, bars, cells } = sheet
	const barOf = (beat: number) => (beat >= sheet.beats.length ? bars.length : bars.indexOf(beat))
	const key = (s: number) => `${cells[barOf(sections[s].from)].block}:${cells[barOf(sections[s].from)].from}`
	// Un {chorus} se décale là où il est écrit.
	const own = sections.findIndex((_, s) => key(s) === key(line.section))
	const writtenOnce = (s: number) => sections.filter((_, other) => key(other) === key(s)).length === 1
	const { block } = cells[barOf(sections[own].from)]
	const source = sources[block]

	const rowsOf = (s: number): Row[] => sections[s].lines.map((read) => {
		const [from, to] = [barOf(read.from), barOf(read.to)]
		const start = Math.max(source.lastIndexOf('\n', cells[from].from - 1) + 1, source.startsWith('\uFEFF') ? 1 : 0)
		let end = endOfRow(source, cells[to - 1].to)
		if (read.under !== null) do end = endOfRow(source, end + 1); while (source.slice(source.lastIndexOf('\n', end - 1) + 1, end).trim() !== read.under)
		const head = source.slice(start, cells[from].from).replace(/\|$/, '').trimStart()
		return { from, to, pickup: head, under: read.under, sung: read.under !== null || !!read.pickup.trim() || read.chords.some((chord) => !!chord.text.trim()), start, end }
	})
	const rows = rowsOf(own)
	const target = rows[line.rank]
	if (!target?.sung) return null

	// --- Le début de la partie suit sa première ligne, si celle d'avant peut céder ou prendre des mesures ---

	const opening = rows[0].from
	const movable = target === rows[0] && own > 0 && writtenOnce(own) && writtenOnce(own - 1) && cells[barOf(sections[own - 1].from)].block === block
	const before = movable ? rowsOf(own - 1) : []
	const boundary = movable ? opening + by : opening
	if (movable && boundary <= before[0].from) return null
	const all = [...before, ...rows]
	const [first, last] = [all[0].from, rows.at(-1)!.to]

	// --- Les lignes chantées, à leur nouvelle place ---

	const worded = all.filter((row) => row.sung).map((row) => {
		const moved = row === target || (rest && row.from > target.from) ? by : 0
		return { row, moved, from: row.from + moved, to: row.to + moved }
	})
	for (const [i, placed] of worded.entries()) {
		const next = worded[i + 1]
		// Une ligne ne sort pas de sa partie.
		const [floor, ceiling] = placed.row.from < opening ? [first, boundary] : [boundary, last]
		placed.to = Math.min(placed.to, next?.from ?? last, ceiling)
		if (placed.from < floor || placed.from >= placed.to) return null
	}
	const wasSung = (bar: number) => worded.some(({ row }) => bar >= row.from && bar < row.to)
	const breaks = new Set(all.map((row) => row.from))
	type Made = { from: number; to: number; placed: (typeof worded)[number] | null }
	const made: Made[] = []
	for (let bar = first; bar < last;) {
		const placed = worded.find(({ from }) => from === bar)
		const previous = made.at(-1)
		if (placed) { made.push({ from: bar, to: placed.to, placed }); bar = placed.to; continue }
		// Une mesure que des paroles viennent de quitter : la ligne d'avant tient jusque-là. À plusieurs, elles font leur ligne.
		if (previous && bar !== boundary && (previous.placed ? Math.abs(by) === 1 && wasSung(bar) : !breaks.has(bar) || (wasSung(bar) && previous.to - previous.from < 4))) previous.to++
		else made.push({ from: bar, to: bar + 1, placed: null })
		bar++
	}

	// --- L'écriture ---

	const pulses = (bar: number) => (bars[bar + 1] ?? sheet.beats.length) - bars[bar]
	const parse = (bar: number) => readCell(source.slice(cells[bar].from, cells[bar].to), pulses(bar), sheet.beats[bars[bar]] ?? 'N')
	/** Les mots de chaque mesure de cette ligne, à leur nouvelle place ; ce qui déborde rejoint la dernière. */
	function wordsOf({ to, placed }: Made): Map<number, string> | null {
		const words = new Map<number, string>()
		if (!placed || placed.row.under !== null) return words
		for (let bar = placed.row.from; bar < placed.row.to; bar++) {
			const cell = parse(bar)
			if (!cell) return null
			const at = Math.min(bar + placed.moved, to - 1)
			words.set(at, (words.get(at) ?? '') + cell.lead + cell.parts.map((part) => part.text).join(''))
		}
		return words
	}
	function writeRow(row: Made): string[] | null {
		const words = wordsOf(row)
		if (!words) return null
		const tail = Math.max(-1, ...[...words].filter(([, text]) => text.trim()).map(([bar]) => bar))
		const written: string[] = []
		let text = row.placed?.row.pickup ?? ''
		for (let bar = row.from; bar < row.to; bar++) {
			if (bar > row.from && meterLabel(sheet.meters[bar]) !== meterLabel(sheet.meters[bar - 1])) { written.push(text.trimEnd()); text = '' }
			const kept = source.slice(cells[bar].from, cells[bar].to)
			// La même mesure, avec les mêmes mots.
			if (row.placed && !row.placed.moved && row.placed.row.under === null && bar < row.placed.row.to && row.to >= row.placed.row.to && !(bar === boundary && !kept.includes('['))) { text += `|${kept}`; continue }
			const cell = parse(bar)
			if (!cell) return null
			const sung = words.get(bar) ?? ''
			// Une ligne, et surtout une partie, s'ouvre sur son accord même s'il tenait déjà.
			if (!kept.includes('[') && text !== '' && bar !== row.from) { text += `|${sung || ' '}`; continue }
			if (sheet.beats[bars[bar]] === null) return null
			text += `|${writeCell('', share(sung, cell.parts), pulses(bar))}${bar > tail ? ' ' : ''}`
		}
		written.push(text.trimEnd())
		return written
	}

	const eol = source.includes('\r\n') ? '\r\n' : '\n'
	const glue = betweenRows(source, all, opening).map(({ at, text, title }) => ({ at: title ? boundary : at, text })).sort((a, b) => a.at - b.at)
	const out: string[] = []
	let meter = meterLabel(sheet.meters[first])
	for (const row of made) {
		while (glue.length && glue[0].at <= row.from) out.push(glue.shift()!.text)
		const time = (bar: number) => {
			const label = meterLabel(sheet.meters[bar])
			if (label !== meter) out.push(`{time: ${label}}`)
			meter = label
		}
		time(row.from)
		const same = all.find(({ from, to }) => from === row.from && to === row.to)
		const opens = row.from === boundary && !source.slice(cells[row.from].from, cells[row.from].to).includes('[')
		if (same && !opens && (row.placed ? row.placed.row === same && !row.placed.moved : !same.sung)) { out.push(source.slice(same.start, same.end).replace(/\r$/, '')); continue }
		const pieces = writeRow(row)
		if (!pieces) return null
		let bar = row.from
		pieces.forEach((piece, i) => {
			time(bar)
			out.push(piece)
			// Sous ses premières mesures : une ligne ne porte qu'une signature.
			if (!i && row.placed?.row.under != null) out.push(row.placed.row.under)
			while (bar < row.to && meterLabel(sheet.meters[bar]) === meter) bar++
		})
	}
	out.push(...glue.map(({ text }) => text))
	const next = [...sources]
	next[block] = source.slice(0, all[0].start) + out.join(eol) + source.slice(all.at(-1)!.end).replace(/^(?=\n)/, eol === '\r\n' ? '\r' : '')
	return next
}

function endOfRow(source: string, from: number): number {
	const end = source.indexOf('\n', from)
	return end < 0 ? source.length : end
}

/** Ce qui sépare les lignes : blancs, remarques, titres. Les signatures se récrivent avec les mesures. `at` : la mesure qui suit. */
function betweenRows(source: string, rows: Row[], opening: number): { at: number; text: string; title: boolean }[] {
	return rows.slice(1).flatMap((row, i) => source.slice(rows[i].end + 1, Math.max(rows[i].end + 1, row.start - 1)).split('\n')
		.filter((_, k, texts) => row.start > rows[i].end + 1 || texts.length > 1 || k > 0)
		.map((text) => text.replace(/\r$/, ''))
		.filter((text) => !/^\s*\{\s*time\s*:/i.test(text))
		.map((text) => ({ at: row.from, text, title: row.from === opening })))
}

/** Les mots d'une mesure sous ses accords, chacun au début de mot le plus proche de son temps. */
function share(text: string, parts: { start: number; end: number; name: string }[]) {
	const size = parts.at(-1)!.end
	const cuts = parts.map((part, k) => (k ? (text.trim() ? nearestWord(text, part.start / size) : text.length) : 0))
	return parts.map((part, k) => ({ ...part, text: text.slice(cuts[k], Math.max(cuts[k], cuts[k + 1] ?? text.length)) }))
}
