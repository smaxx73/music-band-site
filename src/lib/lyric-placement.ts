/**
 * Des paroles déjà écrites, réparties sur les mesures d'une grille : le point de départ d'une feuille en mesures.
 *
 * Aucune analyse n'entend les mots. On cherche la répartition la plus plausible : des lignes de même longueur, des
 * strophes qui commencent avec une section, et, si le texte porte des accords, ceux de la grille. Un membre relit.
 */
import { chordOnly, lineChords, parseChordPro } from './chordpro.ts'
import { gridToChordPro } from './measured-sheet.ts'
import { partSpans, type GridV1 } from './recording-grid.ts'
import { beatsOf, heard } from './song-grid.ts'

type Kind = 'verse' | 'chorus' | 'bridge' | 'played' | null
export type SungLine = {
	/** Telle qu'écrite, accords compris. */
	source: string
	/** Rang de sa section dans le texte, et de sa strophe. */
	section: number
	stanza: number
	/** Une ligne d'accords seuls la précède : on y joue avant de chanter. */
	after: boolean
}
export type Lyrics = {
	lines: SungLine[]
	/** Les titres écrits dans le texte ; `null` : strophes sans titre. */
	sections: { name: string | null; kind: Kind }[]
	/** Ni chanté ni joué ligne à ligne : titre, date, tablature. Gardé en remarque. */
	remarks: string[]
}

const HEADING = /^\s*[[({]?\s*((?:pré-?|pre-?)?(?:couplet|refrain|pont|intro(?:duction)?|outro|fin|final|solo|instru(?:mental)?|interlude|verse|chorus|bridge|coda))\b\s*([\divx]{0,4})\s*[\])}]?\s*:?\s*$/i
const TAB = /^[\s|xX\d-]*-{2,}[\s|xX\d-]*$/

export function kindOf(label: string): Kind {
	if (/^(couplet|verse|partie)/i.test(label)) return 'verse'
	if (/^(refrain|chorus)/i.test(label)) return 'chorus'
	if (/^(pont|bridge)/i.test(label)) return 'bridge'
	return /^(intro|outro|fin|final|solo|instru|interlude|coda)/i.test(label) ? 'played' : null
}

/** Lit un texte tel que les membres l'écrivent : ChordPro, « Refrain : » en toutes lettres, ou strophes sans titre. */
export function readLyrics(source: string): Lyrics {
	const read: Lyrics = { lines: [], sections: [], remarks: [] }
	let stanza = 0, after = false, section = -1
	const open = (name: string | null) => { section = read.sections.push({ name, kind: name ? kindOf(name) : null }) - 1; stanza++; after = false }
	parseChordPro(source).forEach((line) => {
		if (line.kind === 'empty') { stanza++; return }
		const plain = line.kind === 'line' ? line.source.match(HEADING) : null
		if (line.kind === 'section' || plain) {
			const name = line.kind === 'section' ? line.label : `${plain![1]} ${plain![2]}`
			return open(name.trim().replace(/^./, (letter) => letter.toUpperCase()))
		}
		const text = line.source.trim()
		if (TAB.test(text) || (chordOnly(text) && !text.includes('['))) { read.remarks.push(text); after = true; return }
		if (!text.replace(/\[[^\]]*\]/g, '').trim()) { after = true; return }
		if (section < 0) open(null)
		read.lines.push({ source: text, section, stanza, after })
		after = false
	})
	// Avant le premier titre : le nom du morceau, une date. Sans aucun titre, une ligne seule en tête.
	const named = read.sections.some(({ name }) => name)
	const head = named && !read.sections[0].name ? read.lines.filter((line) => line.section === 0)
		: read.lines.length > 1 && read.lines[0].stanza !== read.lines[1].stanza ? [read.lines[0]] : []
	read.remarks.unshift(...head.map((line) => line.source))
	read.lines = read.lines.filter((line) => !head.includes(line))
	return read
}

export type Placed = {
	/** Première mesure de la ligne et la suivante, en rangs dans la grille. */
	from: number
	to: number
	line: SungLine
}

const rootsOf = (symbols: (string | null)[]) => symbols.map((symbol) => heard(symbol).root).filter((root, i, all) => !i || root !== all[i - 1])
const written = (line: SungLine) => rootsOf(lineChords(line.source).flatMap((text) => text.split(/\s+/)).filter((text) => /^[A-G]/.test(text)))
/** Mesures par ligne, d'un bout à l'autre du morceau. */
const PACES = [1, 1.5, 2, 3, 4]
/** Au-delà, une strophe n'occupe plus son passage. */
const SLOWEST = 8

/** `null` : trop de lignes pour ces mesures. */
export function placeLyrics(grid: GridV1, lyrics: Lyrics): Placed[] | null {
	// Un passage sans pulsation n'a pas de mesures où écrire.
	const bars = grid.bars.map((bar, rank) => ({ rank, beats: beatsOf(bar), met: !!bar.meter })).filter(({ met }) => met)
	const m = bars.length
	if (!lyrics.lines.length || m < lyrics.lines.length) return null
	const spans = partSpans(grid)
	const partAt = bars.map(({ rank }) => spans.findIndex((part) => rank >= part.first && rank <= part.last))
	const starts = [...partAt.map((part, b) => !b || part !== partAt[b - 1]), true]
	const kinds = partAt.map((part) => (part < 0 ? null : kindOf(spans[part].label)))

	const stanzas = [...new Set(lyrics.lines.map((line) => line.stanza))].map((id) => {
		const lines = lyrics.lines.filter((line) => line.stanza === id)
		return { lines, section: lines[0].section, after: lines[0].after, text: lines.map((line) => line.source.replace(/\[[^\]]*\]/g, '')).join('\n').toLowerCase(), chords: lines.flatMap(written).filter((root, i, all) => !i || root !== all[i - 1]), kind: lyrics.sections[lines[0].section].kind }
	})
	for (const stanza of stanzas) {
		// Redite sans titre, c'est un refrain.
		if (!lyrics.sections[stanza.section].name && stanzas.filter((other) => other.text === stanza.text).length > 1) stanza.kind = 'chorus'
	}
	/** La strophe sœur : le même texte, ou le même rang dans une section du même genre. De préférence une qui porte ses accords. */
	const rank = (stanza: (typeof stanzas)[number]) => stanzas.filter((other) => other.section === stanza.section).indexOf(stanza)
	const sisters = stanzas.map((stanza) => {
		const alike = stanzas.filter((other) => other.lines.length === stanza.lines.length
			&& (other.text === stanza.text || (!!stanza.kind && other.kind === stanza.kind && other.section !== stanza.section && rank(other) === rank(stanza))))
		return stanza.chords.length ? stanza : alike.find((other) => other.chords.length) ?? alike[0] ?? stanza
	}).map((sister) => stanzas.indexOf(sister))

	// Des strophes sœurs se jouent pareil : une fois la première placée, ses mesures disent où chercher les autres.
	const first = settle(stanzas.map((_, s) => stanzas[sisters[s]].chords))
	const ranges = first && settle(stanzas.map((_, s) => sisters[s] === s ? stanzas[s].chords
		: rootsOf(bars.slice(...first[sisters[s]]).flatMap(({ beats }) => beats))))
	if (!ranges) return null
	const split = (s: number, goals?: number[]) => spreadLines(stanzas[s].lines.map(written), bars.slice(...ranges[s]).map(({ beats }) => beats), goals)
	return ranges.flatMap(([b, e], s) => {
		const { lines, chords } = stanzas[s]
		const [from, to] = ranges[sisters[s]]
		const at = chords.length || sisters[s] === s ? split(s) : split(s, split(sisters[s]).map((bar) => (bar * (e - b)) / (to - from)))
		return lines.map((line, i) => ({ line, from: bars[b + at[i]].rank, to: bars[b + (at[i + 1] ?? e - b) - 1].rank + 1 }))
	})

	/** Les mesures de chaque strophe, d'après les accords qu'on lui attend. */
	function settle(asked: number[][]): [number, number][] | null {
		/** Ce que coûte une strophe sur les mesures `b` à `e`, allure mise à part. */
		const fits = stanzas.map(({ lines, kind, section }, s) => bars.map((_, b) => {
			const costs: number[] = []
			let price = starts[b] ? -.5 : s && stanzas[s - 1].section === section ? 0 : .3
			let row = new Array<number>(asked[s].length + 1).fill(0)
			let heardThere = 0, last = -1
			for (let e = b + 1; e <= Math.min(m, b + lines.length * SLOWEST); e++) {
				if (e - 1 > b && starts[e - 1]) price += .4
				const there = kinds[e - 1]
				price += !there || there === kind ? 0 : there === 'played' ? .09 : kind ? .06 : 0
				for (const root of rootsOf(bars[e - 1].beats)) {
					if (root === last) continue
					last = root
					heardThere++
					row = asked[s].reduce((next, y, j) => [...next, y === root ? row[j] + 1 : Math.max(row[j + 1], next[j])], [0])
				}
				const alike = asked[s].length ? (2 * row[asked[s].length]) / (asked[s].length + heardThere) : 1
				costs[e] = price + (starts[e] ? -.3 : 0) + 3 * Math.min(1, asked[s].length / 4) * (1 - alike)
			}
			return costs
		}))

		let best: { cost: number; ranges: [number, number][] } | null = null
		for (const pace of PACES) {
			const n = stanzas.length
			const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity))
			const from = Array.from({ length: n + 1 }, () => new Int16Array(m + 1).fill(-1))
			cost[0][0] = 0
			for (let s = 0; s <= n; s++) for (let b = 0; b <= m; b++) {
				const here = cost[s][b]
				if (here === Infinity) continue
				if (b < m) {
					// Une mesure sans paroles : ordinaire là où l'on joue, rare entre deux strophes d'une même section.
					const skip = kinds[b] === 'played' ? .03 : s < n && stanzas[s].after ? .04 : s && s < n && stanzas[s].section === stanzas[s - 1].section ? .3 : .15
					if (here + skip < cost[s][b + 1]) { cost[s][b + 1] = here + skip; from[s][b + 1] = -1 }
				}
				if (s === n) continue
				const { length } = stanzas[s].lines
				for (let e = b + length; e <= Math.min(m, b + length * SLOWEST); e++) {
					const price = here + fits[s][b][e] + 1.5 * Math.abs(Math.log2((e - b) / (length * pace)))
					if (price < cost[s + 1][e]) { cost[s + 1][e] = price; from[s + 1][e] = b }
				}
			}
			if (cost[n][m] >= (best?.cost ?? Infinity)) continue
			const ranges: [number, number][] = []
			for (let s = n, e = m; s > 0;) {
				if (from[s][e] < 0) { e--; continue }
				ranges.unshift([from[s][e], e])
				e = from[s--][e]
			}
			best = { cost: cost[n][m], ranges }
		}
		return best?.ranges ?? null
	}
}

/** La première mesure de chaque ligne d'une strophe. `goals` : où les attendre, d'après la strophe sœur. */
function spreadLines(chords: number[][], bars: (string | null)[][], goals?: number[]): number[] {
	const [n, m] = [chords.length, bars.length]
	// Des lignes égales, la dernière tenue un peu plus ; sinon elles se partagent tout le passage.
	const even = [4, 2, 1].find((size) => n * size <= m && m - n * size <= m * .2)
	const goal = (i: number) => goals?.[i] ?? (even ? i * even : (i * m) / n)
	const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity))
	const from = Array.from({ length: n + 1 }, () => new Int16Array(m + 1))
	cost[0][0] = 0
	for (let i = 0; i < n; i++) for (let b = i; b < m; b++) {
		if (cost[i][b] === Infinity) continue
		for (let e = b + 1; e <= m - (n - i - 1); e++) {
			if (i === n - 1 && e < m) continue
			const there = rootsOf(bars.slice(b, e).flat())
			const price = cost[i][b] + .5 * Math.abs(b - goal(i)) + (chords[i].length ? 3 * (1 - shared(chords[i], there)) : 0)
			if (price < cost[i + 1][e]) { cost[i + 1][e] = price; from[i + 1][e] = b }
		}
	}
	const at: number[] = []
	for (let i = n, e = m; i > 0; i--) at.unshift((e = from[i][e]))
	return at
}

/** Part des accords communs à deux suites, dans l'ordre. */
function shared(a: number[], b: number[]): number {
	let row = new Array<number>(b.length + 1).fill(0)
	for (const x of a) row = b.reduce((next, y, j) => [...next, x === y ? row[j] + 1 : Math.max(row[j + 1], next[j])], [0])
	return (2 * row[b.length]) / (a.length + b.length)
}

// --- La feuille ---

/** Ce qu'une source dit d'autre que son texte : titre, capo, schémas. Le reste vient de la grille. */
const KEPT = /^\s*\{\s*(title|t|subtitle|st|artist|composer|lyricist|key|tempo|capo|define(-\w+)?)\b/i

/** Une feuille en mesures d'après une grille et des paroles. `placed` : lignes posées ; 0 si elles n'y tiennent pas. */
export function sheetFromLyrics(grid: GridV1, source: string): { source: string; placed: number; total: number } {
	const lyrics = readLyrics(source)
	const placed = placeLyrics(grid, lyrics) ?? []
	const kept = source.split(/\r?\n/).filter((row) => KEPT.test(row)).map((row) => row.trim())
	const words = new Map(placed.map(({ from, to, line }) => [from, { to, source: line.source.replaceAll('|', '/') }]))
	const remarks = placed.length ? lyrics.remarks.map((text) => `# ${text}`) : []
	return {
		source: [[...kept, ...remarks].join('\n'), gridToChordPro(renamed(grid, placed, lyrics), words)].filter(Boolean).join('\n\n'),
		placed: placed.length, total: lyrics.lines.length
	}
}

/** Les titres du texte l'emportent sur ceux de l'analyse, du premier vers au dernier de chaque section. */
function renamed(grid: GridV1, placed: Placed[], { sections }: Lyrics): GridV1 {
	const sung = sections.flatMap(({ name }, s) => {
		const lines = placed.filter(({ line }) => line.section === s)
		return name && lines.length ? [{ name, from: lines[0].from, to: lines.at(-1)!.to }] : []
	})
	const parts = !sung.length ? partSpans(grid) : [
		...sung.map(({ name, from }) => ({ first: from, label: name })),
		...partSpans(grid).filter(({ first }) => !sung.some(({ from, to }) => first >= from && first < to))
			// Personne n'y chante, d'après le texte.
			.map(({ first, label }) => ({ first, label: kindOf(label) === 'played' ? label : 'Instrumental' }))
	].sort((a, b) => a.first - b.first)
	// Une ligne tient dans une seule section : celle où elle finit.
	for (const part of parts) part.first = placed.find(({ from, to }) => part.first > from && part.first < to)?.from ?? part.first
	const kept = parts.filter(({ first }, i) => first !== parts[i + 1]?.first)
	return { ...grid, parts: kept.map(({ first, label }, i) => ({ id: `p${i + 1}`, first_bar_id: grid.bars[first].id, label, review: 'approved' as const })) }
}
