/**
 * Une feuille de répétition écrite en mesures : sections, accords et paroles, sans aucun instant.
 *
 * C'est du ChordPro, plus une règle : chaque barre `|` ouvre une mesure. Une mesure sans accord garde
 * celui d'avant, plusieurs accords se partagent la mesure. Une ligne d'accords peut porter ses paroles
 * dessous. Le texte s'écrit une fois ; practice.ts retrouve ensuite ses temps dans chaque prise.
 */
import { noShapes, readShape, type ChordShapes } from './chord-shapes.ts'
import { isMeasured, parseChordPro } from './chordpro.ts'
import { barPulses, meterLabel, parseChordSymbol, partSpans, partTitles, pulseOf, pulsesOf, usualMeter, type Bar, type GridV1, type Meter } from './recording-grid.ts'
import { agrees, heard, showSongGrid } from './song-grid.ts'
import { spread } from './takes-grid.ts'

/** Où un accord est écrit : son `[Bm]` dans la source du bloc. `from` = `to` : une mesure vide, où l'écrire. */
export type ChordMark = { block: number; from: number; to: number }
/** Un accord tenu, et les paroles chantées dessus. `at`, `beats` : en temps, depuis le début du morceau. */
export type SheetChord = { symbol: string | null; at: number; beats: number; text: string; marks: ChordMark[]; sung: Sung[] }
/** Des paroles telles qu'écrites, à partir de ce temps : une mesure tenue peut porter les siennes. */
export type Sung = { at: number; to: number; text: string }
export type SheetLine = {
	from: number
	to: number
	/** Paroles chantées avant la première barre. */
	pickup: string
	chords: SheetChord[]
	/** Paroles écrites sous une ligne d'accords, sans place précise. */
	under: string | null
}
export type SheetSection = { name: string; from: number; to: number; lines: SheetLine[] }
export type MeasuredSheet = {
	/** L'accord de chaque temps du morceau. */
	beats: (string | null)[]
	/** Le premier temps de chaque mesure. */
	bars: number[]
	/** Et sa signature. */
	meters: Meter[]
	/** Ce que la source écrit dans chacune, entre ses barres. */
	cells: ChordMark[]
	sections: SheetSection[]
	shapes: ChordShapes
	/** Ce qui ne se lit pas, avec son numéro de ligne. */
	errors: string[]
}

const CHORUS = /^\s*\{\s*(soc|start[_-]of[_-]chorus)\b/i
const clean = (text: string) => text.replace(/\s+/g, ' ').replace(/^ $/, '')

/** Lit les blocs écrits en mesures ; les autres (paroles seules, grilles libres) ne comptent pas. `null` : aucun ne l'est. */
export function readMeasuredSheet(blocks: { label: string; source: string }[]): MeasuredSheet | null {
	const measured = blocks.map((block, index) => ({ ...block, index })).filter((block) => isMeasured(block.source))
	if (!measured.length) return null
	const sheet: MeasuredSheet = { beats: [], bars: [], meters: [], cells: [], sections: [], shapes: noShapes(), errors: [] }
	const { beats, bars, meters, cells } = sheet
	type Open = SheetSection & { chorus: boolean }
	const sections: Open[] = []
	let meter: Meter = { numerator: 4, denominator: 4 }
	let pulses = 4

	for (const { label, source, index } of measured) {
		let section: Open | null = null
		/** Ligne d'accords qui attend peut-être ses paroles. */
		let waiting: SheetLine | null = null
		const open = (name: string, chorus = false): Open => {
			const next = { name, chorus, from: beats.length, to: beats.length, lines: [] }
			sections.push(next)
			waiting = null
			return next
		}
		let offset = source.startsWith('\uFEFF') ? 1 : 0
		source.slice(offset).split('\n').forEach((raw, i) => {
			const start = offset
			offset += raw.length + 1
			const row = raw.replace(/\r$/, '')
			const wrong = (message: string) => { sheet.errors.push(`${measured.length > 1 ? `${label || 'Sans titre'}, ligne` : 'Ligne'} ${i + 1} : ${message}`) }
			const shape = row.match(/^\s*\{\s*define(?:-([^:\s]+))?\s*:\s*(.*?)\s*\}\s*$/i)
			if (shape) {
				const problem = readShape(shape[1], shape[2], sheet.shapes)
				return problem ? wrong(problem) : undefined
			}
			const time = row.match(/^\s*\{\s*time\s*:\s*(.*?)\s*\}\s*$/i)
			if (time) {
				const read = time[1].match(/^(\d{1,2})\/(2|4|8)$/)
				if (read && +read[1]) {
					meter = { numerator: +read[1], denominator: +read[2] }
					pulses = pulsesOf(meter)
				}
				else wrong(`« ${time[1]} » n’est pas une mesure que je connais.`)
				return
			}
			const [line] = parseChordPro(row)
			if (line.kind === 'empty') return
			if (line.kind === 'section') {
				if (!/^\s*\{\s*chorus\b/i.test(row)) { section = open(line.label, CHORUS.test(row)); return }
				// {chorus} : le dernier refrain écrit, redit en entier.
				const model = sections.findLast((other) => other.chorus)
				if (!model) return wrong('{chorus} rappelle un refrain, mais aucun n’est écrit avant.')
				section = open(line.label)
				const by = section.from - model.from
				const redone = bars.flatMap((at, k) => (at >= model.from && at < model.to ? [k] : []))
				cells.push(...redone.map((k) => cells[k]))
				meters.push(...redone.map((k) => meters[k]))
				bars.push(...redone.map((k) => bars[k] + by))
				beats.push(...beats.slice(model.from, model.to))
				section.lines = model.lines.map((l) => ({ ...l, from: l.from + by, to: l.to + by, chords: l.chords.map((chord) => ({ ...chord, at: chord.at + by, sung: chord.sung.map((bit) => ({ ...bit, at: bit.at + by, to: bit.to + by })) })) }))
				section.to = beats.length
				return
			}
			let text = row.trim()
			/** Où l'on en est dans la source, au fil de la ligne. */
			let cursor = start + row.length - row.trimStart().length
			if (!text.includes('|')) {
				if (/\[[^\]]+\]/.test(text)) return wrong('des accords sans barre de mesure. Mets un | au début de chaque mesure.')
				if (!waiting) return wrong('des paroles sans mesures. Mets des | dans la ligne, ou une ligne d’accords juste au-dessus.')
				waiting.under = text
				waiting = null
				return
			}
			// « [Am] | [F] » : la première barre va de soi.
			if (text.startsWith('[')) { text = `|${text}`; cursor-- }
			const [pickup, ...written] = text.split('|')
			if (pickup.includes('[')) return wrong('un accord avant la première barre.')
			section ??= open(label || 'Début')
			cursor += pickup.length + 1
			const made: SheetLine = { from: beats.length, to: 0, pickup, chords: [], under: null }
			for (const cell of written) {
				const at = beats.length
				bars.push(at)
				meters.push(meter)
				const [lead, ...bits] = cell.split(/\[([^\]]*)\]/)
				const chords: { symbol: string | null; text: string; mark: ChordMark }[] = []
				const empty: ChordMark = { block: index, from: cursor, to: cursor }
				cells.push({ block: index, from: cursor, to: cursor + cell.length })
				let from = cursor + lead.length
				cursor += cell.length + 1
				for (let k = 0; k < bits.length; k += 2) {
					const mark = { block: index, from, to: from + bits[k].length + 2 }
					from = mark.to + bits[k + 1].length
					const symbol = parseChordSymbol(bits[k])
					if (symbol === undefined) wrong(`« ${bits[k]} » n’est pas un accord que je sais lire.`)
					chords.push({ symbol: symbol ?? null, text: bits[k + 1], mark })
				}
				const last = made.chords.at(-1)
				if (!chords.length) {
					// Rien d'écrit : l'accord d'avant tient toujours.
					if (at === section.from) wrong('la première mesure d’une section doit porter son accord.')
					const held = at > section.from ? beats[at - 1] : null
					if (last) { last.beats += pulses; last.text += lead; last.sung.push({ at, to: at + pulses, text: lead }) }
					else made.chords.push({ symbol: held, at, beats: pulses, text: lead, marks: [empty], sung: [{ at, to: at + pulses, text: lead }] })
					for (let k = 0; k < pulses; k++) beats.push(held)
					continue
				}
				if (chords.length > pulses) { wrong(`${chords.length} accords dans une mesure à ${pulses} temps.`); chords.length = pulses }
				// Même un simple espace compte : « rien| [D]du » fait deux mots.
				if (last) last.text += lead
				else if (lead.trim()) made.pickup += lead
				const shared = spread(chords.map((_, k) => String(k)), pulses).map(Number)
				shared.forEach((k, n) => {
					const { symbol, text: sung, mark } = chords[k]
					const open = n ? made.chords.at(-1)! : null
					// Le même accord réécrit (« [G][G][G][D] ») dit combien de temps il tient, pas qu'il change.
					if (open && (k === shared[n - 1] || (open.symbol === symbol && !sung.trim()))) {
						open.beats++
						open.sung.at(-1)!.to++
						if (k !== shared[n - 1]) open.marks.push(mark)
					} else made.chords.push({ symbol, at: at + n, beats: 1, text: sung, marks: [mark], sung: [{ at: at + n, to: at + n + 1, text: sung }] })
					beats.push(symbol)
				})
			}
			made.to = section.to = beats.length
			made.pickup = clean(made.pickup)
			let sung: { text: string } | null = null
			for (const chord of made.chords) {
				const blank = !chord.text.trim()
				// Un accord sans paroles, mais suivi d'un espace : il sépare le mot d'avant du suivant.
				if (blank && chord.text) {
					if (sung) sung.text = clean(`${sung.text} `)
					else if (made.pickup.trim()) made.pickup = clean(`${made.pickup} `)
				}
				chord.text = blank ? '' : clean(chord.text)
				if (!blank) sung = chord
			}
			section.lines.push(made)
			waiting = made.pickup.trim() || made.chords.some((chord) => chord.text.trim()) ? null : made
		})
	}
	sheet.sections = sections.filter((s) => s.to > s.from).map(({ name, from, to, lines }) => ({ name, from, to, lines }))
	return sheet
}

/** Les paroles d'une ligne, d'un seul tenant. */
export const lineText = (line: SheetLine) => line.under ?? clean(line.pickup + line.chords.map((chord) => chord.text).join('')).trim()

/** La feuille en grille, dans la forme que RecordingGrid et GridStructure savent montrer. `named` : le nom d'un accord, dans le ton lu. */
export function sheetGrid(sheet: MeasuredSheet, named: (symbol: string | null) => string | null): GridV1 {
	return showSongGrid({
		schema_version: 1,
		key: null,
		bars: sheet.bars.map((from, i) => ({ meter: sheet.meters[i], beats: sheet.beats.slice(from, sheet.bars[i + 1]).map(named) })),
		parts: sheet.sections.map(({ name, from }) => ({ first: sheet.bars.indexOf(from), label: name }))
	})
}

// --- D'une grille à une feuille ---

const BLOCKS: [RegExp, string][] = [[/^couplet/i, 'verse'], [/^refrain/i, 'chorus'], [/^pont/i, 'bridge']]

function beatsOf(bar: Bar): (string | null)[] {
	const beats: (string | null)[] = Array.from({ length: barPulses(bar) }, () => null)
	for (const chord of bar.chords) beats.fill(chord.symbol, pulseOf(bar, chord))
	return beats
}
const write = (symbol: string | null) => `[${symbol === 'N' || symbol === null ? 'N.C.' : symbol}]`

/** Des paroles à écrire avec la grille : jusqu'à quelle mesure va la ligne, telle qu'écrite, accords compris. */
export type LineWords = { to: number; source: string }

/**
 * Une ligne et ses mesures d'un seul tenant (« With |[E]what nature |[C#m]yields »), chaque accord sur la syllabe où le
 * texte le portait. `null` : ses accords ne sont pas ceux des mesures, la syllabe ne se sait pas.
 */
function inlineWords(source: string, bars: Bar[]): string | null {
	const [lead, ...bits] = source.split(/\[([^\]]*)\]/)
	const text = [lead, ...bits.filter((_, k) => k % 2)].join('')
	const own: { symbol: string; at: number }[] = []
	let at = lead.length
	for (let k = 0; k < bits.length; at += bits[k + 1].length, k += 2) own.push({ symbol: bits[k], at })
	if (!own.length || own.some(({ symbol }) => !parseChordSymbol(symbol))) return null
	type Mark = { bar: number; time: number; symbol: string | null; at: number }
	const marks: Mark[] = []
	let held: string | null = null
	bars.forEach((bar, b) => {
		const beats = beatsOf(bar)
		beats.forEach((symbol, k) => {
			const next = symbol ?? held ?? 'N'
			if (!k || next !== held) marks.push({ bar: b, time: b + k / beats.length, symbol: next, at: -1 })
			held = next
		})
	})
	let from = 0
	for (const { symbol, at } of own) {
		const met = marks.findIndex((mark, k) => k >= from && agrees(heard(mark.symbol), heard(symbol)))
		if (met < 0) return null
		// « F#m4 » en dit plus que le « F#m » entendu.
		marks[met].symbol = symbol
		marks[met].at = at
		from = met + 1
	}
	// Les autres se posent entre deux accords connus, au début du mot le plus proche.
	const words = [0, ...[...text.matchAll(/\s+(?=\S)/g)].map((gap) => gap.index + gap[0].length), text.length]
	marks.forEach((mark, k) => {
		if (mark.at >= 0) return
		const before = marks[k - 1] ?? { time: 0, at: 0 }
		if (!k) { mark.at = 0; return }
		const after = marks.slice(k + 1).find((other) => other.at >= 0) ?? { time: bars.length, at: text.length }
		const wanted = before.at + ((mark.time - before.time) / (after.time - before.time)) * (after.at - before.at)
		mark.at = words.filter((word) => word >= before.at && word <= after.at).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0] ?? before.at
	})
	let result = text.slice(0, marks[0].at)
	bars.forEach((bar, b) => {
		const inside = marks.filter((mark) => mark.bar === b)
		const pulses = beatsOf(bar).length
		const even = spread(inside.map((_, k) => String(k)), pulses).every((k, pulse) => Number(k) === inside.findLastIndex((mark) => (mark.time - b) * pulses <= pulse + .01))
		result += '|'
		inside.forEach((mark, k) => {
			const next = inside[k + 1] ?? marks.find((other) => other.bar > b)
			const lasts = Math.round(((inside[k + 1]?.time ?? b + 1) - mark.time) * pulses)
			result += write(mark.symbol) + text.slice(mark.at, next?.at ?? text.length) + (even ? '' : write(mark.symbol).repeat(lasts - 1))
		})
	})
	return result.trimEnd()
}

/** Une grille, écrite pour la feuille de répétition : quatre mesures par ligne. `words` : les paroles, par première mesure. */
export function gridToChordPro(grid: GridV1, words = new Map<number, LineWords>()): string {
	const titles = partTitles(grid)
	const parts = partSpans(grid).map(({ id, first, last }) => ({ first, last, label: titles.get(id)!.replace(/[{}]/g, '') }))
	const spans = !parts.length ? [{ label: '', first: 0, last: grid.bars.length - 1 }]
		: parts[0].first > 0 ? [{ label: 'Début', first: 0, last: parts[0].first - 1 }, ...parts] : parts
	let meter = usualMeter(grid) ?? '4/4'
	const sheet = [`{time: ${meter}}`]
	let chorus: string | null = null
	for (const { label, first, last } of spans) {
		const rows: string[] = []
		const start = meter
		let row = ''
		let count = 0
		let held: string | null = null
		let previous: string | null = null
		/** Paroles qui attendent la fin de leur ligne d'accords. */
		let under: string | null = null
		const flush = () => {
			if (row) rows.push(row.trimEnd())
			if (row && under) { rows.push(under); under = null }
			row = ''; count = 0
		}
		for (let i = first; i <= last; i++) {
			const bar = grid.bars[i]
			const line = words.get(i)
			if (line) {
				flush()
				const bars = grid.bars.slice(i, line.to)
				const inline = bars.every(({ meter: own }) => own && meterLabel(own) === meter) ? inlineWords(line.source, bars) : null
				if (inline) { rows.push(inline); held = previous = null; i = line.to - 1; continue }
				under = line.source.replace(/\[[^\]]*\]/g, '').replace(/ {2,}/g, ' ').trim()
			}
			else if ([...words].some(([, { to }]) => to === i)) flush()
			if (!bar.meter) {
				flush()
				// Rien n'y bat : la feuille ne le compte pas, mais elle le dit.
				rows.push(`# Passage libre : ${bar.chords.map((chord) => write(chord.symbol)).join(' ')}`)
				continue
			}
			if (meterLabel(bar.meter) !== meter) { flush(); meter = meterLabel(bar.meter); rows.push(`{time: ${meter}}`) }
			if (count === 4) flush()
			// Un accord qu'on n'a pas entendu : celui d'avant tient.
			const beats = beatsOf(bar).map((symbol) => (held = symbol ?? held ?? 'N'))
			const changes = beats.filter((symbol, k) => !k || symbol !== beats[k - 1])
			const goesOn = count > 0 && changes.length === 1 && changes[0] === previous
			const even = spread(changes, beats.length).every((symbol, k) => symbol === beats[k])
			row += `|${goesOn ? '' : (even ? changes : beats).map(write).join('')} `
			previous = held
			count++
		}
		flush()
		const body = rows.join('\n')
		const kind = BLOCKS.find(([name]) => name.test(label))?.[1]
		if (kind === 'chorus') {
			// Le même refrain ne s'écrit qu'une fois, paroles comprises.
			if (body === chorus && start === meter) { sheet.push('{chorus}'); continue }
			chorus = body
		}
		sheet.push(!label ? body : kind ? `{start_of_${kind}: ${kind === 'chorus' ? 'Refrain' : label}}\n${body}\n{end_of_${kind}}` : `{comment: ${label}}\n${body}`)
	}
	return sheet.join('\n\n')
}

/** Une variante `Bm(2)` n'a de sens que pour son schéma : à la lecture, c'est un Bm. */
export const withoutVariants = (source: string, sheet: MeasuredSheet | null): string =>
	Object.entries(sheet?.shapes.names ?? {}).reduce((text, [symbol, name]) => text.replaceAll(`[${symbol}]`, `[${name}]`), source)
