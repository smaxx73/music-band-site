export type ChordProLine =
	| { kind: 'section'; label: string }
	| { kind: 'line'; source: string }
	| { kind: 'empty' }

/** Une barre suivie d'un accord : cette feuille est écrite en mesures (measured-sheet.ts). */
export const isMeasured = (source: string) => /\|[ \t]*\[[^\]\n]+\]/.test(source)

const sections: Record<string, string> = {
	start_of_chorus: 'Refrain', soc: 'Refrain',
	start_of_verse: 'Couplet', sov: 'Couplet',
	start_of_bridge: 'Pont', sob: 'Pont',
	start_of_tab: 'Tablature', sot: 'Tablature',
	start_of_grid: 'Grille', sog: 'Grille'
}
const metadata = new Set(['title', 't', 'sorttitle', 'subtitle', 'st', 'artist', 'sortartist', 'composer', 'lyricist', 'copyright', 'album', 'year', 'key', 'time', 'tempo', 'duration', 'capo', 'tag', 'meta', 'define', 'chord', 'new_song', 'ns', 'end_of_chorus', 'eoc', 'end_of_verse', 'eov', 'end_of_bridge', 'eob', 'end_of_tab', 'eot', 'end_of_grid', 'eog'])

export function parseChordPro(source: string): ChordProLine[] {
	return source.replace(/^\uFEFF/, '').split(/\r?\n/).map((raw) => {
		const line = raw.trim()
		if (!line) return { kind: 'empty' }
		if (line.startsWith('#')) return { kind: 'empty' }
		const directive = line.match(/^\{\s*([a-z][\w-]*)(?:\s*:\s*|\s+)?(.*?)\s*\}$/i)
		if (!directive) return { kind: 'line', source: raw }
		const name = directive[1].toLowerCase().replace(/-/g, '_')
		const value = (directive[2] ?? '').trim().replace(/^label\s*=\s*(["'])(.*?)\1$/i, '$2')
		if (name in sections) return { kind: 'section', label: value || sections[name] }
		if (name === 'chorus') return { kind: 'section', label: value || 'Refrain' }
		if (name === 'comment' || name === 'c' || name === 'comment_italic' || name === 'ci' || name === 'comment_box' || name === 'cb' || name === 'highlight') {
			return value ? { kind: 'section', label: value } : { kind: 'empty' }
		}
		// `{define-guitar: …}` : un schéma d'accord, pour l'écran « Jouer ».
		if (metadata.has(name) || name.startsWith('define_')) return { kind: 'empty' }
		// Une directive inconnue reste visible : ne pas faire disparaître du contenu.
		return { kind: 'line', source: raw }
	})
}

export function chordProTitle(source: string): string | null {
	const match = source.replace(/^\uFEFF/, '').match(/^\{\s*(?:title|t)(?:\s*:\s*|\s+)([^}]+)\}/im)
	return match?.[1].trim() || null
}

/** Ce qu'une feuille montre en lecture : tout, la part de chaque musicien, ou ses mesures par quatre (feuille en mesures). */
export type SheetView = 'all' | 'lyrics' | 'chords' | 'grid'

export type LyricLine = { kind: 'section'; label: string } | { kind: 'lyrics'; text: string } | { kind: 'empty' }
export type ChordRow = { kind: 'section'; label: string } | { kind: 'chords'; chords: string[]; repeat: number; bars?: string[][] } | { kind: 'empty' }

const CHORD = /\[([^\]]+)\]/g

/** Les paroles d'une ligne écrite en mesures, sans ses barres. */
export const withoutBars = (source: string) => source.replace(/\s*\|[\s|]*/g, (bars) => (/\s/.test(bars) ? ' ' : ''))

/** Les accords de chaque mesure d'une ligne ; une mesure vide garde celui d'avant. `null` : pas de barres. */
export function lineBars(source: string): string[][] | null {
	if (!source.includes('|')) return null
	const [first, ...bars] = source.split('|')
	return (lineChords(first).length ? [first, ...bars] : bars).map(lineChords)
}

/** Les accords d'une ligne, dans l'ordre où ils se jouent. */
export function lineChords(source: string): string[] {
	return [...source.matchAll(CHORD)].map((match) => match[1].trim()).filter(Boolean)
}

const BARE_CHORD = /^(?:[A-G][#b]?|(?:do|r[ée]|mi|fa|sol|la|si)[#b]?)(?:m|maj|min|dim|aug|sus|add|[\d°ø+#b()/]|(?<=\/)(?:[A-G]|do|r[ée]|mi|fa|sol|la|si))*$/i

/** Rien que des accords, même sans crochets (« Fa – Mi – Ré# »). */
export const chordOnly = (text: string) => {
	const words = text.replace(/[[\]|:]/g, ' ').split(/[\s,–—-]+/).filter(Boolean)
	return words.length > 0 && words.every((word) => BARE_CHORD.test(word)) && (words.length > 1 || text.includes('['))
}

// Les blancs répétés de suite n'en font qu'un : retirer une ligne laisse sinon deux trous.
export function collapseEmpty<T extends { kind: string }>(lines: T[]): T[] {
	return lines.filter((line, index) => line.kind !== 'empty' || (index > 0 && lines[index - 1].kind !== 'empty'))
}

export type ChartSection<T> = { heading: string | null; lines: T[] }

/**
 * Les lignes rangées sous leur titre de section. À l'impression, une section se garde
 * d'un tenant quand elle tient sur une page, et son titre ne reste jamais seul en bas.
 */
export function chartSections<T extends { kind: string; label?: string }>(lines: T[]): ChartSection<T>[] {
	const sections: ChartSection<T>[] = []
	for (const line of lines) {
		if (line.kind === 'section') sections.push({ heading: line.label ?? '', lines: [] })
		else if (sections.length) sections[sections.length - 1].lines.push(line)
		else sections.push({ heading: null, lines: [line] })
	}
	return sections
}

/**
 * Les paroles seules. Une ligne qui ne portait que des accords disparaît ; des accords
 * écrits sans crochets (« Intro : D G A ») ne se distinguent pas du texte et restent.
 */
export function lyricLines(source: string): LyricLine[] {
	const measured = isMeasured(source)
	return collapseEmpty(parseChordPro(source).flatMap((line): LyricLine[] => {
		if (line.kind !== 'line') return [line]
		const text = (measured ? withoutBars(line.source.replace(CHORD, '')).trimStart() : line.source.replace(CHORD, '')).replace(/ {2,}/g, ' ').trimEnd()
		return text.trim() ? [{ kind: 'lyrics', text }] : []
	}))
}

/**
 * Les accords seuls, une rangée par ligne de paroles. Sans barres, ChordPro ne dit pas où tombent
 * les mesures : on garde l'ordre des accords, pas leur place dans la phrase. Les rangées
 * identiques qui se suivent n'en font qu'une (« ×2 »), comme on le dirait au groupe.
 */
export function chordRows(source: string): ChordRow[] {
	const rows: ChordRow[] = []
	const measured = isMeasured(source)
	for (const line of parseChordPro(source)) {
		if (line.kind !== 'line') { rows.push(line); continue }
		const chords = lineChords(line.source)
		if (!chords.length) continue
		const bars = measured ? lineBars(line.source) : null
		const previous = rows.at(-1)
		if (previous?.kind === 'chords' && previous.chords.join(' ') === chords.join(' ') && JSON.stringify(previous.bars) === JSON.stringify(bars ?? undefined)) previous.repeat++
		else rows.push({ kind: 'chords', chords, repeat: 1, ...(bars ? { bars } : {}) })
	}
	return collapseEmpty(rows)
}

export type ChartToken = { chord: string | null; text: string }
export type ChartLine =
	| { kind: 'section'; label: string }
	/** Des mesures sans paroles : une rangée d'accords, barres comprises. */
	| { kind: 'bars'; bars: string[][] }
	| { kind: 'words'; tokens: ChartToken[]; chorded: boolean }
	| { kind: 'empty' }

/** Une ligne coupée à ses accords, chacun avec le texte qui le suit. */
function chartTokens(source: string, measured: boolean): ChartToken[] {
	const tokens: ChartToken[] = []
	let position = 0
	let chord: string | null = null
	for (const match of source.matchAll(CHORD)) {
		const text = source.slice(position, match.index)
		if (text || chord) tokens.push({ chord, text })
		chord = match[1]
		position = match.index + match[0].length
	}
	const tail = source.slice(position)
	if (tail || chord || !tokens.length) tokens.push({ chord, text: tail })
	if (!measured) return tokens
	return tokens.map((token) => ({ ...token, text: withoutBars(token.text) })).filter((token, k) => k || token.chord || token.text.trim())
}

/** La feuille entière, telle qu'elle se lit : accords au-dessus des paroles. */
export function fullChart(source: string): ChartSection<ChartLine>[] {
	const measured = isMeasured(source)
	const lines = parseChordPro(source).map((line): ChartLine => {
		if (line.kind !== 'line') return line
		if (measured && line.source.includes('|') && !line.source.replace(/\[[^\]]*\]|[|\s]/g, '')) return { kind: 'bars', bars: lineBars(line.source) ?? [] }
		const tokens = chartTokens(line.source, measured)
		return { kind: 'words', tokens, chorded: tokens.some((token) => token.chord) }
	})
	return chartSections(measured ? collapseEmpty(lines) : lines)
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Un accord tel qu'écrit dans une feuille, décalé d'autant de demi-tons ; ce qui n'en est pas un ne change pas. */
export function transposeChord(chord: string, semitones: number): string {
	if (!semitones || chord === 'N.C.' || chord === 'NC') return chord
	const names = chord.includes('b') && !chord.includes('#') ? FLATS : SHARPS
	return chord.replace(/(^|\/)([A-G])([#b]?)/g, (_, prefix: string, root: string, accidental: string) =>
		`${prefix}${names[(PITCH[root] + (accidental === '#' ? 1 : accidental ? -1 : 0) + semitones + 120) % 12]}`)
}
