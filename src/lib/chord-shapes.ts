/**
 * Comment jouer un accord : ce qu'en dit la feuille (`{define-guitar: …}`, `{define-keyboard: …}`), sinon la
 * position classique à la guitare (guitar-positions.ts), la position fondamentale au clavier.
 */
import { classicShapes, qualityOf } from './guitar-positions.ts'
import { parseChordSymbol } from './recording-grid.ts'
import { pitchOf } from './song-grid.ts'

export type Instrument = 'guitar' | 'keyboard'
export type GuitarShape = {
	/** Case de la première ligne du schéma. */
	base: number
	/** De la grave à l'aiguë, comptées depuis `base` ; 0 = à vide, `null` = muette. */
	frets: (number | null)[]
	fingers: (number | null)[] | null
}
/** Demi-tons depuis la fondamentale. */
export type KeyboardShape = { keys: number[] }
export type ChordShapes = {
	guitar: Record<string, GuitarShape>
	keyboard: Record<string, KeyboardShape>
	/** Le nom affiché d'une variante : `Bm(2)` se lit « Bm ». */
	names: Record<string, string>
}
export const noShapes = (): ChordShapes => ({ guitar: {}, keyboard: {}, names: {} })

const FIELDS = ['base-fret', 'frets', 'fingers', 'keys', 'display']

/** Lit une ligne `{define…}` et la range dans `shapes`. Rend ce qui ne va pas, `null` si tout va. */
export function readShape(selector: string | undefined, body: string, shapes: ChordShapes): string | null {
	const [name = '', ...words] = body.trim().split(/\s+/)
	const symbol = parseChordSymbol(name)
	if (!symbol || symbol === 'N') return `« ${name} » n’est pas un accord que je sais lire.`
	const got: Record<string, string[]> = {}
	let field = ''
	for (const word of words) {
		const known = word.toLowerCase().replace('_', '-')
		if (FIELDS.includes(known)) got[(field = known)] = []
		else if (field && (field === 'display' ? !got.display.length : /^(\d+|-1|[xXnN])$/.test(word))) got[field].push(word)
		else return `« ${word} » n’est pas pris en charge dans un schéma.`
	}
	const kind = selector ? selector.toLowerCase() : got.keys ? 'keyboard' : 'guitar'
	if (kind !== 'guitar' && kind !== 'keyboard') return `je ne connais que « guitar » et « keyboard », pas « ${selector} ».`
	if (got.display) {
		const shown = parseChordSymbol(got.display[0] ?? '')
		if (!shown) return 'le nom à afficher, après « display », n’est pas un accord.'
		shapes.names[symbol] = shown
	}
	if (kind === 'keyboard') {
		const keys = (got.keys ?? []).map(Number)
		if (!keys.length || keys.some((key) => !Number.isInteger(key) || key < 0 || key > 24))
			return 'il faut les touches, en demi-tons depuis la fondamentale : « keys 0 4 7 ».'
		shapes.keyboard[symbol] = { keys }
		return null
	}
	const frets = (got.frets ?? []).map((fret) => (/^\d+$/.test(fret) ? Number(fret) : null))
	if (frets.length !== 6) return `il faut une position par corde, donc 6 ; j’en lis ${frets.length}.`
	const base = Number(got['base-fret']?.[0] ?? 1)
	if (!(base >= 1 && base <= 20) || frets.some((fret) => fret !== null && fret > 5)) return 'une position dépasse 5 cases : monte « base-fret ».'
	if (got.fingers && got.fingers.length !== 6) return `il faut un doigt par corde, donc 6 ; j’en lis ${got.fingers.length}.`
	shapes.guitar[symbol] = { base, frets, fingers: got.fingers?.map((finger, i) => (frets[i] && /^[1-4]$/.test(finger) ? Number(finger) : null)) ?? null }
	return null
}

/** Les accords que l'on sait dessiner au clavier, et nommer d'après leurs notes (chord-names.ts). */
export const CHORD_KEYS: Record<string, number[]> = {
	'': [0, 4, 7], m: [0, 3, 7], 5: [0, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 6: [0, 4, 7, 9],
	m6: [0, 3, 7, 9], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], add9: [0, 4, 7, 14], dim: [0, 3, 6], aug: [0, 4, 8],
	9: [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], madd9: [0, 3, 7, 14], 'm(maj7)': [0, 3, 7, 11],
	m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], '7b9': [0, 4, 7, 10, 13], '7#9': [0, 4, 7, 10, 15], '7#5': [0, 4, 8, 10],
	add11: [0, 4, 7, 17], m11: [0, 3, 7, 10, 17], 13: [0, 4, 7, 10, 21]
}

/** Celle de la feuille, sinon la plus classique ; `null` pour un accord qui n'en a pas de connue. */
export const guitarShape = (symbol: string, shapes: ChordShapes): GuitarShape | null =>
	shapes.guitar[symbol] ?? shapes.guitar[shapes.names[symbol]] ?? classicShapes(shapes.names[symbol] ?? symbol)[0] ?? null

export function keyboardShape(symbol: string, shapes: ChordShapes): KeyboardShape | null {
	const name = shapes.names[symbol] ?? symbol
	const defined = shapes.keyboard[symbol] ?? shapes.keyboard[name]
	const keys = defined?.keys ?? CHORD_KEYS[qualityOf(name)]
	return keys ? { keys } : null
}

/** Les touches à enfoncer sur deux octaves, de do à si ; `true` : la fondamentale. */
export function keysOf(symbol: string, shape: KeyboardShape): Map<number, boolean> {
	const root = pitchOf(symbol)
	return new Map(shape.keys.map((key) => {
		let at = root + key
		while (at > 23) at -= 12
		return [at, key % 12 === 0]
	}))
}

// --- Écrire un schéma dans la feuille ---

const DEFINE = /^[ \t]*\{[ \t]*define(?:-([^:\s]+))?[ \t]*:[ \t]*(\S+)(.*)\}[ \t]*$/i
/** Ce qui se dit du morceau, en tête de la feuille : les schémas viennent après. */
const HEADER = /^\s*(\{\s*(title|t|subtitle|st|artist|composer|lyricist|album|year|key|time|tempo|duration|capo|meta)\b.*\})?\s*$/i

export function guitarLine(symbol: string, { base, frets, fingers }: GuitarShape, display?: string): string {
	const row = (values: (number | null)[]) => values.map((value) => value ?? 'x').join(' ')
	return `{define-guitar: ${symbol}${base > 1 ? ` base-fret ${base}` : ''} frets ${row(frets)}${fingers?.some((finger) => finger !== null) ? ` fingers ${row(fingers)}` : ''}${display ? ` display ${display}` : ''}}`
}

const guitarRows = (source: string, symbol: string) => {
	let at = 0
	return source.split('\n').flatMap((row) => {
		const from = at
		at += row.length + 1
		const [, selector, name, body] = row.replace(/\r$/, '').match(DEFINE) ?? []
		const guitar = name && (selector ? selector.toLowerCase() === 'guitar' : !/\bkeys\b/i.test(body))
		return guitar && parseChordSymbol(name) === symbol ? [{ from, to: from + row.length }] : []
	})
}

/** Ce bloc dit-il comment jouer cet accord ? */
export const hasGuitarLine = (source: string, symbol: string) => guitarRows(source, symbol).length > 0

/** Le remplacement à faire dans la source pour y écrire ce schéma, ou l'en retirer (`line` à `null`). */
export function guitarEdit(source: string, symbol: string, line: string | null): { from: number; to: number; text: string } | null {
	const rows = guitarRows(source, symbol)
	if (rows.length) {
		// Écrit deux fois, c'est le dernier qui compte : il n'en reste qu'un.
		const from = rows[0].from
		const end = rows.at(-1)!.to
		const kept = rows.slice(1).map((row, i) => source.slice(rows[i].to + 1, row.from)).join('')
		if (line !== null) return { from, to: end, text: kept + line }
		return { from, to: Math.min(source.length, end + 1), text: kept }
	}
	if (line === null) return null
	const all = source.split('\n')
	const last = all.findLastIndex((row) => DEFINE.test(row.replace(/\r$/, '')))
	let index = last + 1
	if (last < 0) {
		const body = all.findIndex((row) => !HEADER.test(row))
		index = body < 0 ? all.length : body
		// Sous l'en-tête, avant la ligne vide qui le sépare du morceau.
		while (index > 0 && !all[index - 1].trim()) index--
	}
	const from = all.slice(0, index).join('\n').length
	return index ? { from, to: from, text: `\n${line}` } : { from: 0, to: 0, text: `${line}\n` }
}
