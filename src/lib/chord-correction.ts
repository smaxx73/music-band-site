/**
 * Corriger un accord d'une feuille en mesures : son nom, sa position à la guitare, pour cet accord seul ou
 * pour tous les mêmes ; en ajouter un pendant qu'il tient, le
 * changer de syllabe, ou le retirer. Rien d'autre ne bouge dans le texte, ni les
 * paroles ni les mesures.
 */
import { guitarEdit, guitarLine, hasGuitarLine, type GuitarShape } from './chord-shapes.ts'
import { isMeasured } from './chordpro.ts'
import { classicShapes } from './guitar-positions.ts'
import type { ChordMark, MeasuredSheet, SheetChord, Sung } from './measured-sheet.ts'
import { spread } from './takes-grid.ts'

export type ChordFix = {
	/** Le nom à écrire : `Bm7`, sans numéro de variante. */
	name: string
	/** La position dessinée. Absente : la position ne change pas. `null` : retirer celle de la feuille. */
	shape?: GuitarShape | null
}

/** Les temps que prend un accord ajouté, dans ceux de l'accord touché. `to` : le premier qu'il ne prend plus. */
export type Span = {
	from: number
	to: number
	/** Où il tombe dans les paroles : tant de lettres des paroles (`Sung`) avant lui, même au milieu d'un mot. Absent : au mot le plus proche. */
	cut?: number
}

export const bracket = (symbol: string) => `[${symbol === 'N' ? 'N.C.' : symbol}]`
const place = ({ block, from }: ChordMark) => `${block}:${from}`
const chordsOf = (sheet: MeasuredSheet): SheetChord[] => sheet.sections.flatMap((section) => section.lines.flatMap((line) => line.chords))
const isWritten = (mark: ChordMark) => mark.from < mark.to
const plain = ({ base, frets, fingers }: GuitarShape) => JSON.stringify([frets.some(Boolean) ? base : 1, frets, fingers?.some(Boolean) ? fingers : null])
export const sameShape = (a: GuitarShape | null, b: GuitarShape | null) => (a && b ? plain(a) === plain(b) : a === b)

/** Combien de fois l'accord paraît, et combien de fois son endroit est redit : un refrain ne s'écrit qu'une fois. */
export function chordCount(sheet: MeasuredSheet, symbol: string | null, chord?: SheetChord): { all: number; here: number } {
	const chords = chordsOf(sheet).filter((other) => other.symbol === symbol)
	const key = chord && place(chord.marks[0])
	return { all: chords.length, here: chords.filter((other) => place(other.marks[0]) === key).length }
}

/** `Bm(2)`, `D(2)/F#` : le même accord dans une autre position. */
function variant(name: string, n: number): string {
	const [chord, bass] = name.split('/')
	return `${chord}(${n})${bass ? `/${bass}` : ''}`
}

/** Les paroles qu'un accord ajouté à ce temps viendrait couper ; à leur premier temps, il les prend toutes. */
export const sungAt = (chord: SheetChord, beat: number): Sung | null =>
	chord.sung.find(({ at, to, text }) => at < beat && beat < to && !!text.trim()) ?? null

/** Le début de mot le plus proche de cette part des paroles ; un mot seul reste entier, du premier côté. */
export function nearestWord(text: string, part: number): number {
	const starts = [...text.matchAll(/\s\S/g)].map((match) => match.index + 1).filter((at) => text.slice(0, at).trim())
	return starts.reduce((best, other) => (Math.abs(other - part * text.length) < Math.abs(best - part * text.length) ? other : best), starts[0] ?? text.length)
}

/** Un accord dans une mesure : ses temps, son crochet et ses paroles. */
export type Part = { start: number; end: number; name: string; text: string }

/** `held` tenait depuis avant. `null` : la mesure porte plus d'accords que de temps. */
export function readCell(cell: string, pulses: number, held: string): { lead: string; parts: Part[] } | null {
	const [lead, ...bits] = cell.split(/\[([^\]]*)\]/)
	const count = bits.length / 2
	if (count > pulses) return null
	if (!count) return { lead: '', parts: [{ start: 0, end: pulses, name: bracket(held), text: lead }] }
	const shared = spread(Array.from({ length: count }, (_, k) => String(k)), pulses).map(Number)
	const parts: Part[] = []
	for (let k = 0; k < count; k++) {
		const part = { start: shared.indexOf(k), end: shared.lastIndexOf(k) + 1, name: `[${bits[2 * k]}]`, text: bits[2 * k + 1] }
		const last = parts.at(-1)
		// Redit sans paroles, il ne fait que durer.
		if (last?.name === part.name && !part.text.trim()) { last.end = part.end; last.text += part.text }
		else parts.push(part)
	}
	return { lead, parts }
}
export function writeCell(lead: string, parts: Part[], pulses: number): string {
	const even = spread(parts.map((_, k) => String(k)), pulses).every((k, at) => at >= parts[Number(k)].start && at < parts[Number(k)].end)
	// À parts inégales, un crochet par temps ; les paroles vont au premier.
	return lead + parts.map(({ start, end, name, text }) => name + text + (even ? '' : name.repeat(end - start - 1))).join('')
}
/** Un seul accord, du temps `from` au temps `to`, qui tombent entre deux accords. Les paroles se rejoignent. */
function merge(parts: Part[], from: number, to: number, symbol: string): Part[] {
	const taken = parts.filter((part) => part.start >= from && part.end <= to)
	return [
		...parts.filter((part) => part.end <= from),
		{ start: from, end: to, name: bracket(symbol), text: taken.map((part) => part.text).join('') },
		...parts.filter((part) => part.start >= to)
	]
}

/** Une mesure récrite, avec `added` sur ses temps `from` à `to`. */
function splitCell(cell: string, pulses: number, held: string, added: string, from: number, to: number, cut?: number): string | null {
	const read = readCell(cell, pulses, held)
	if (!read) return null
	let { parts } = read
	for (const at of [from, to]) parts = parts.flatMap((part) => {
		if (at <= part.start || at >= part.end) return [part]
		let letter = at === from && cut !== undefined ? cut : nearestWord(part.text, (at - part.start) / (part.end - part.start))
		// L'espace reste au mot d'avant : seul sous un accord, il se perdrait et collerait deux mots.
		while (letter && letter < part.text.length && !part.text[letter].trim()) letter++
		return [{ ...part, end: at, text: part.text.slice(0, letter) }, { ...part, start: at, text: part.text.slice(letter) }]
	})
	return writeCell(read.lead, merge(parts, from, to, added), pulses)
}

type Edits = Map<string, ChordMark & { text: string }>
function applyEdits(sources: string[], edits: Edits): string[] {
	const next = [...sources]
	for (const { block, from, to, text } of [...edits.values()].sort((a, b) => b.from - a.from))
		next[block] = next[block].slice(0, from) + text + next[block].slice(to)
	return next
}

/** Écrit la position d'un accord dans les sources ; `null` : elles n'en disent plus rien. */
function setGuitarLine(sources: string[], as: string, line: string | null) {
	const measured = sources.flatMap((source, i) => (isMeasured(source) ? [i] : []))
	const saying = measured.filter((i) => hasGuitarLine(sources[i], as))
	// D'un bloc à l'autre, le dernier schéma écrit l'emporte. Un schéma neuf va en tête de la feuille.
	for (const i of !line ? saying : saying.length ? saying.slice(-1) : measured.slice(0, 1)) {
		const edit = guitarEdit(sources[i], as, line)
		if (edit) sources[i] = sources[i].slice(0, edit.from) + edit.text + sources[i].slice(edit.to)
	}
}

/**
 * Les sources corrigées, dans l'ordre de `sources`, celles que la feuille a lues. `chord` : celui qu'on a
 * touché, seul à changer ; sans lui, tous les `symbol` du morceau. `span` : le nouvel accord ne prend que ces
 * temps-là, l'ancien garde les autres. `null` : une de ces mesures a une faute à corriger d'abord.
 */
export function correctChord(sources: string[], sheet: MeasuredSheet, symbol: string | null, { name, shape }: ChordFix, chord?: SheetChord, span?: Span): string[] | null {
	const adding = !!chord && !!span && (span.from > chord.at || span.to < chord.at + chord.beats)
	const all = chordsOf(sheet)
	const { names, guitar } = sheet.shapes
	const nameOf = (other: string) => names[other] ?? other
	const here = chord && place(chord.marks[0])
	const concerned = (other: SheetChord) => (chord ? place(other.marks[0]) === here : other.symbol === symbol)
	// Un accord ajouté laisse l'ancien autour de lui.
	const elsewhere = new Set(all.filter((other) => adding || !concerned(other)).map((other) => other.symbol))

	// --- Sous quel nom l'écrire : une position qui ne vaut que là a besoin du sien ---

	let written = symbol !== null && nameOf(symbol) === name ? symbol : name
	let define = false
	if (shape !== undefined && name !== 'N') {
		const drawn = (other: string) => guitar[other] ?? guitar[nameOf(other)] ?? classicShapes(nameOf(other))[0] ?? null
		const known = [name, ...Object.keys(names).filter((other) => names[other] === name)]
		const same = known.find((other) => sameShape(drawn(other), shape))
		if (shape === null) define = true
		else if (same) written = same
		else {
			define = true
			if (elsewhere.has(written)) written = name
			for (let n = 2; elsewhere.has(written) || (written !== name && written !== symbol && guitar[written]); n++) written = variant(name, n)
		}
	}

	// --- Les accords ---

	const edits: Edits = new Map()
	const put = (mark: ChordMark, value: string) => edits.set(place(mark), { ...mark, text: bracket(value) })
	if (adding && symbol !== null && written !== symbol) {
		const { from, to } = span
		const end = chord.at + chord.beats
		for (const [i, start] of sheet.bars.entries()) {
			const stop = sheet.bars[i + 1] ?? sheet.beats.length
			if (stop <= chord.at || start >= end) continue
			const cell = sheet.cells[i]
			const source = sources[cell.block].slice(cell.from, cell.to)
			const empty = !source.includes('[')
			const opening = { ...cell, to: cell.from }
			if (from >= stop || to <= start) {
				// L'ancien revient au début d'une mesure vide : il faut l'y écrire.
				if (start === to && empty) put(opening, symbol)
			} else if (from <= start && to >= stop) {
				if (!empty) for (const mark of chord.marks) { if (mark.block === cell.block && mark.from >= cell.from && mark.to <= cell.to) put(mark, written) }
				else if (start === from) put(opening, written)
			} else {
				const text = splitCell(source, stop - start, symbol, written, Math.max(0, from - start), Math.min(stop, to) - start, span.cut)
				if (text === null) return null
				edits.set(place(cell), { ...cell, text })
			}
		}
		const after = all.find((follower) => follower.at === end)
		if (to === end && after?.symbol === symbol && !isWritten(after.marks[0])) put(after.marks[0], symbol)
	} else if (written !== symbol) for (const other of all.filter(concerned)) {
		for (const mark of other.marks) if (chord || isWritten(mark)) put(mark, written)
		if (!chord || symbol === null) continue
		// La mesure vide de la ligne suivante tenait l'ancien accord : elle le garde, mais il faut l'écrire.
		const after = all.find((follower) => follower.at === other.at + other.beats)
		if (after?.symbol === symbol && !isWritten(after.marks[0])) put(after.marks[0], symbol)
	}
	const next = applyEdits(sources, edits)

	// --- Sa position ---

	if (define) {
		const classic = sameShape(shape!, classicShapes(name)[0] ?? null)
		setGuitarLine(next, written, shape && !(classic && written === name) ? guitarLine(written, shape, written === name ? undefined : name) : null)
	}
	// Plus personne ne joue l'ancien : son schéma ne sert plus.
	if (symbol !== null && written !== symbol && !elsewhere.has(symbol)) setGuitarLine(next, symbol, null)
	return next
}

/** Les bornes d'une ligne ne se franchissent pas : une mesure vide n'y tient que l'accord de la même ligne. */
const sameRow = (source: string, a: ChordMark, b: ChordMark) => a.block === b.block && a.to <= b.from && !source.slice(a.to, b.from).includes('\n')

/**
 * Les sources avec d'autres accords dans ces mesures, temps par temps (`wanted` : rang de la mesure → ses accords).
 * Paroles, barres et autres mesures ne bougent pas. Une mesure redite par `{chorus}` change à tous ses passages.
 * `null` : une de ces mesures a une faute à corriger d'abord.
 */
export function setBars(sources: string[], sheet: MeasuredSheet, wanted: ReadonlyMap<number, (string | null)[]>): string[] | null {
	const byCell = new Map([...wanted].map(([i, beats]) => [place(sheet.cells[i]), beats]))
	const old = (i: number) => sheet.beats.slice(sheet.bars[i], sheet.bars[i + 1])
	const now = (i: number) => byCell.get(place(sheet.cells[i])) ?? old(i)
	const opens = new Set(sheet.sections.map((section) => section.from))
	const edits: Edits = new Map()
	for (const [i, start] of sheet.bars.entries()) {
		const cell = sheet.cells[i]
		const source = sources[cell.block].slice(cell.from, cell.to)
		const [beats, before] = [now(i), old(i)]
		const first = opens.has(start)
		const changed = beats.some((symbol, k) => symbol !== before[k])
		if (!changed) {
			// Vide, elle tenait l'accord d'avant, qui vient de changer : il faut l'y écrire.
			if (!first && !source.includes('[') && before[0] !== null && now(i - 1).at(-1) !== old(i - 1).at(-1)) edits.set(place(cell), { ...cell, to: cell.from, text: bracket(before[0]) })
			continue
		}
		let text: string | null = source
		const whole = beats.every((symbol) => symbol === beats[0])
		if (whole && !first && beats[0] === now(i - 1).at(-1) && sameRow(sources[cell.block], sheet.cells[i - 1], cell)) text = source.replace(/\[[^\]]*\]/g, '')
		else for (let from = 0; from < beats.length && text !== null;) {
			let to = from + 1
			while (to < beats.length && beats[to] === beats[from]) to++
			if (beats[from] !== null) text = splitCell(text, beats.length, before[0] ?? 'N', beats[from]!, from, to)
			from = to
		}
		if (text === null) return null
		// « [Bm]|[G] » sous-entend sa première barre : sans son accord, il faut l'écrire.
		const bar = sources[cell.block][cell.from - 1] === '|' || text.startsWith('[') ? '' : '|'
		edits.set(place(cell), { ...cell, text: bar + text })
	}
	const next = applyEdits(sources, edits)
	// Un accord que plus personne ne joue n'a plus besoin de son schéma.
	const played = new Set(sheet.bars.flatMap((_, i) => now(i)))
	for (const symbol of new Set(sheet.beats)) if (symbol !== null && !played.has(symbol)) setGuitarLine(next, symbol, null)
	return next
}

/** Qui prend la place d'un accord retiré : celui d'avant, ou celui d'après au début d'une partie. */
export type Heir = { chord: SheetChord; before: boolean }
/** `held` : il ne fait que tenir celui de la ligne d'avant ; `alone` : le seul de sa partie. */
export function heirOf(sheet: MeasuredSheet, chord: SheetChord): Heir | 'held' | 'alone' {
	if (!isWritten(chord.marks[0])) return 'held'
	const part = sheet.sections.find(({ from, to }) => chord.at >= from && chord.at < to)
	const chords = part?.lines.flatMap((line) => line.chords) ?? []
	const i = chords.findIndex(({ at }) => at === chord.at)
	if (chords[i - 1]?.symbol) return { chord: chords[i - 1], before: true }
	return chords[i + 1]?.symbol ? { chord: chords[i + 1], before: false } : 'alone'
}

/** Les sources sans cet accord. `null` : rien ne peut prendre sa place, ou une de ces mesures a une faute. */
export function removeChord(sources: string[], sheet: MeasuredSheet, chord: SheetChord): string[] | null {
	const heir = heirOf(sheet, chord)
	if (typeof heir === 'string') return null
	const symbol = heir.chord.symbol!
	const end = chord.at + chord.beats
	const line = sheet.sections.flatMap((section) => section.lines).find(({ from, to }) => chord.at >= from && chord.at < to)
	const after = chordsOf(sheet).find((other) => other.at === end)
	const from = Math.min(chord.at, heir.chord.at)
	let to = heir.before ? end : end + heir.chord.beats
	// Le même des deux côtés, sur la même ligne : ils n'en font plus qu'un.
	if (heir.before && after?.symbol === symbol && line?.chords.some(({ at }) => at === end)) to += after.beats

	const edits: Edits = new Map()
	for (const [i, start] of sheet.bars.entries()) {
		const stop = sheet.bars[i + 1] ?? sheet.beats.length
		if (stop <= from || start >= to) continue
		const cell = sheet.cells[i]
		const source = sources[cell.block].slice(cell.from, cell.to)
		const read = readCell(source, stop - start, symbol)
		if (!read) return null
		// Celui d'avant tient déjà : une mesure tout à lui, après la première, n'a rien à redire.
		const text = start > from && stop <= to ? source.replace(/\[[^\]]*\]/g, '')
			// Vide, c'est la suite de la ligne d'avant.
			: start === heir.chord.at && !source.includes('[') ? source
			: writeCell(read.lead, merge(read.parts, Math.max(0, from - start), Math.min(stop, to) - start, symbol), stop - start)
		// « [Bm]|[G] » sous-entend sa première barre : sans son accord, il faut l'écrire.
		const bar = sources[cell.block][cell.from - 1] === '|' || text.startsWith('[') ? '' : '|'
		if (text !== source) edits.set(place(cell), { ...cell, text: bar + text })
	}
	// Tenu sur la ligne suivante, il y reste : il faut l'y écrire.
	if (chord.symbol !== null && after?.symbol === chord.symbol && !isWritten(after.marks[0])) edits.set(place(after.marks[0]), { ...after.marks[0], text: bracket(chord.symbol) })

	const next = applyEdits(sources, edits)
	const here = place(chord.marks[0])
	if (chord.symbol !== null && !chordsOf(sheet).some((other) => other.symbol === chord.symbol && place(other.marks[0]) !== here)) setGuitarLine(next, chord.symbol, null)
	return next
}

/** Les paroles autour d'un accord, et la lettre où il tombe. */
export type Syllables = { text: string; cut: number }
type Slot = Syllables & { block: number; from: number; to: number; unit: string }

/** Ce qui précède et suit un accord dans sa ligne : `unit`, l'accord et ses barres, se déplace d'un bloc entre les deux. */
function slotOf(sources: string[], sheet: MeasuredSheet, chord: SheetChord): Slot | null {
	const mark = chord.marks[0]
	if (!isWritten(mark)) return null
	const { block } = mark
	const source = sources[block]
	const chords = sheet.sections.flatMap((section) => section.lines).find(({ from, to }) => chord.at >= from && chord.at < to)!.chords
	const previous = chords[chords.findIndex(({ at }) => at === chord.at) - 1]
	const row = Math.max(source.lastIndexOf('\n', mark.from - 1) + 1, source.startsWith('\uFEFF') ? 1 : 0)
	const floor = previous ? previous.marks[0].to : row + source.slice(row).search(/\S/)

	// En remontant : les barres, et l'accord d'avant redit sans paroles.
	let start = mark.from
	for (let at = start; at > floor;) {
		const again = previous?.marks.slice(1).find((other) => other.to === at)
		if (again) start = at = again.from
		else if (source[at - 1] === '|') start = --at
		else if (!source[at - 1].trim()) at--
		else break
	}
	const lead = source.slice(floor, start).search(/\s*$/)
	let from = floor
	for (let at = floor + lead; at > floor; at--) if ('|]'.includes(source[at - 1])) { from = at; break }
	const before = source.slice(from, start)
	const after = source.slice(mark.to).match(/^[^[|\r\n]*/)![0]
	let unit = source.slice(start, mark.to)
	// « [Bm]Le matin » sous-entend sa première barre : des paroles devant, il faut l'écrire.
	if (!previous && !unit.includes('|')) unit = `|${unit}`
	const gap = /\s/.test(unit.replace(/\[[^\]]*\]/g, '')) && before.trim() && !/\s$/.test(before) ? ' ' : ''
	const text = before + gap + after
	return text.trim() ? { text, cut: before.length + gap.length, block, from, to: mark.to + after.length, unit } : null
}

/** `null` : pas de paroles à cet endroit, ou l'accord ne fait que tenir celui de la ligne d'avant. */
export function syllablesOf(sources: string[], sheet: MeasuredSheet, chord: SheetChord): Syllables | null {
	const slot = slotOf(sources, sheet, chord)
	return slot && { text: slot.text, cut: slot.cut }
}

/** Les sources avec l'accord devant une autre lettre de ses `Syllables`. Ses temps et sa mesure ne changent pas. */
export function moveChord(sources: string[], sheet: MeasuredSheet, chord: SheetChord, cut: number): string[] | null {
	const slot = slotOf(sources, sheet, chord)
	if (!slot) return null
	const { text, block, from, to } = slot
	while (cut && cut < text.length && !text[cut].trim()) cut++
	const [before, after] = [text.slice(0, cut), text.slice(cut)]
	// Au milieu d'un mot, un blanc entre deux barres le couperait en deux.
	const unit = /\S$/.test(before) && after.trim() ? slot.unit.replace(/\s+/g, '') : slot.unit
	const next = [...sources]
	next[block] = next[block].slice(0, from) + before + unit + after + next[block].slice(to)
	return next
}
