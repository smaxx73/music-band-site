/**
 * Nommer un accord d'après ses notes : ce qu'on dessine sur le manche dit son chiffrage. Les mêmes notes
 * portent souvent deux noms (`C6`, `Am7/C`) : la basse et l'accord le plus simple passent devant.
 */
import { CHORD_KEYS } from './chord-shapes.ts'
import { qualityOf } from './guitar-positions.ts'
import { FLATS, pitchOf, SHARPS } from './song-grid.ts'

const QUALITIES = Object.entries(CHORD_KEYS)
	.map(([quality, keys]) => ({ quality, notes: new Set(keys.map((key) => key % 12)) }))
	// Le plus simple d'abord : peu de notes, puis l'écriture la plus courte.
	.sort((a, b) => a.notes.size - b.notes.size || a.quality.length - b.quality.length)
/** Une quinte juste s'omet sans changer l'accord ; pas celle d'un sus4 ni d'une sixte, qui en deviendraient un autre. */
const WITHOUT_FIFTH = new Set(['', 'm', '7', 'm7', 'maj7', '9', 'm9', 'maj9', 'm(maj7)', '7b9', '7#9', 'm11', '13'])
const MAX_NAMES = 3

/** Comment écrire chaque note : comme la feuille le fait déjà, sinon dans ses dièses ou ses bémols. */
export function spelling(symbols: Iterable<string | null>): (pitch: number) => string {
	const used = new Map<number, string>()
	let flats = false
	for (const symbol of symbols) for (const side of symbol && symbol !== 'N' ? symbol.split('/') : []) {
		const note = side.match(/^[A-G][#b]?/)![0]
		used.set(pitchOf(note), note)
		flats ||= note[1] === 'b'
	}
	return (pitch) => used.get(pitch) ?? (flats ? FLATS : SHARPS)[pitch]
}

/** Les noms possibles de ces notes MIDI, le plus probable d'abord ; vide si elles ne forment aucun accord connu. */
export function chordNames(midi: number[], spell: (pitch: number) => string): string[] {
	if (!midi.length) return []
	const bass = Math.min(...midi) % 12
	const heard = new Set(midi.map((note) => note % 12))
	const found: { name: string; cost: number }[] = []
	const look = (notes: Set<number>, whole: boolean) => {
		for (const root of notes) QUALITIES.forEach(({ quality, notes: wanted }, rank) => {
			const has = (key: number) => notes.has((root + key) % 12)
			const missing = [...wanted].filter((key) => !has(key))
			if (notes.size !== wanted.size - missing.length) return
			const bare = whole && missing.length === 1 && missing[0] === 7 && WITHOUT_FIFTH.has(quality)
			if (missing.length && !bare) return
			const under = root === bass ? '' : `/${spell(bass)}`
			found.push({ name: spell(root) + quality + under, cost: rank / 100 + (bare ? 2 : 0) + (under ? 1 : 0) })
		})
	}
	look(heard, true)
	// Sans sa basse, un accord plus simple : `G/A` se lit mieux que `Gadd9/A`.
	if (heard.size > 3) look(new Set([...heard].filter((note) => note !== bass)), false)
	const names = found.sort((a, b) => a.cost - b.cost).map(({ name }) => name)
	return [...new Set(names)].slice(0, MAX_NAMES)
}

/** Deux écritures du même accord : `A#m7` et `Bbmin7`. */
export function sameChord(a: string, b: string): boolean {
	const [one, two] = [a, b].map((symbol) => {
		const [chord, bass] = symbol.split('/')
		return `${pitchOf(chord)} ${qualityOf(chord)} ${bass ? pitchOf(bass) : ''}`
	})
	return one === two
}
