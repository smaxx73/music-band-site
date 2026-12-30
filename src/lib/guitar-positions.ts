/**
 * Les positions de guitare qu'on apprend en premier : accords ouverts, puis barrés à fondamentale sur la
 * corde de mi ou de la. Une position écrite dans la feuille passe toujours devant.
 */
import type { GuitarShape } from './chord-shapes.ts'
import { pitchOf } from './song-grid.ts'

// De la corde grave à l'aiguë : les cases, puis les doigts.
const OPEN: Record<string, string> = {
	C: 'x32010 x32x1x', D: 'xx0232 xxx132', E: '022100 x231xx', G: '320003 21xxx3', A: 'x02220 xx123x',
	Am: 'x02210 xx231x', Dm: 'xx0231 xxx231', Em: '022000 x23xxx',
	A7: 'x02020 xx2x3x', B7: 'x21202 x213x4', C7: 'x32310 x3241x', D7: 'xx0212 xxx213', E7: '020100 x2x1xx', G7: '320001 32xxx1',
	Am7: 'x02010 xx2x1x', Dm7: 'xx0211 xxx211', Em7: '020000 x2xxxx',
	Amaj7: 'x02120 xx213x', Cmaj7: 'x32000 x32xxx', Dmaj7: 'xx0222 xxx111', Emaj7: '021100 x312xx', Fmaj7: 'xx3210 xx321x', Gmaj7: '320002 31xxx2',
	Asus2: 'x02200 xx12xx', Dsus2: 'xx0230 xxx13x', Asus4: 'x02230 xx123x', Dsus4: 'xx0233 xxx134', Esus4: '022200 x234xx',
	A5: 'x022xx xx12xx', D5: 'xx023x xxx13x', E5: '022xxx x12xxx',
	Cadd9: 'x32030 x21x3x', D6: 'xx0202 xxx2x3', Dm6: 'xx0201 xxx2x1', Adim7: 'x01212 xx1324', Bbdim7: 'x12020 x12x3x',
	'C/E': '032010 x32x1x', 'C/G': '332010 342x1x', 'D/F#': '200232 1xx243', 'D/A': 'x00232 xxx132', 'G/B': 'x20003 x2xxx3', 'G/D': 'xx0003 xxxxx3',
	'A/C#': 'x4222x x3111x', 'A/E': '002220 xx123x', 'E/G#': '422100 4231xx', 'F/C': 'x33211 x34211', 'Am/G': '3x2210 4x231x'
}

/** Ceux qui se déplacent : cases comptées depuis l'index, corde et case de la fondamentale. */
const MOVABLE: Record<string, [string: 'E' | 'A', shape: string, root?: number][]> = {
	'': [['E', '133211 134211'], ['A', 'x13331 x12341']],
	m: [['E', '133111 134111'], ['A', 'x13321 x13421']],
	7: [['E', '131211 131211'], ['A', 'x13131 x13141']],
	m7: [['E', '131111 131111'], ['A', 'x13121 x13121']],
	maj7: [['E', '1x221x 1x342x'], ['A', 'x13231 x13241']],
	5: [['E', '133xxx 134xxx'], ['A', 'x133xx x134xx']],
	sus4: [['E', '133311 123411'], ['A', 'x13341 x12341']],
	sus2: [['A', 'x13311 x13411']],
	'7sus4': [['E', '131311 131411'], ['A', 'x13141 x13141']],
	6: [['A', 'x13333 x13333']],
	m6: [['A', 'x13323 x13324']],
	add9: [['A', 'x43141 x32141', 4]],
	9: [['E', '131213 131214'], ['A', 'x21222 x21333', 2]],
	dim: [['A', 'x1232x x1243x']],
	dim7: [['A', 'x2313x x2314x', 2]],
	m7b5: [['A', 'x1212x x1324x']],
	aug: [['A', 'x1433x x1423x']]
}

const ALIASES: Record<string, string> = { M: '', maj: '', min: 'm', '-': 'm', min7: 'm7', '-7': 'm7', M7: 'maj7', sus: 'sus4', '°': 'dim', '°7': 'dim7', 'ø': 'm7b5', '+': 'aug' }

/** Ce qui suit la fondamentale, dans une seule écriture : `Bmin7` et `B-7` sont des `m7`. */
export function qualityOf(symbol: string): string {
	const quality = symbol.replace(/^[A-G][#b]?/, '')
	return ALIASES[quality] ?? quality
}

const digits = (row: string) => [...row].map((sign) => (sign === 'x' ? null : Number(sign)))
function shapeOf(written: string, base: number): GuitarShape {
	const [frets, fingers] = written.split(' ').map(digits)
	return { base, frets, fingers }
}

/** Les positions classiques d'un accord, la plus courante d'abord ; vide si l'on n'en connaît pas. */
export function classicShapes(symbol: string): GuitarShape[] {
	const [chord, bass] = symbol.split('/')
	const quality = qualityOf(chord)
	const root = pitchOf(chord)
	const open = Object.entries(OPEN).filter(([name]) => {
		const [open, under] = name.split('/')
		return qualityOf(open) === quality && pitchOf(open) === root && (bass ? !!under && pitchOf(under) === pitchOf(bass) : !under)
	})
	const barred = bass ? [] : (MOVABLE[quality] ?? []).map(([string, shape, at = 1]) => {
		const fret = (root - (string === 'E' ? 4 : 9) + 12) % 12
		return shapeOf(shape, ((fret - at + 12) % 12) + 1)
	})
	return [...open.map(([, shape]) => shapeOf(shape, 1)), ...barred.sort((a, b) => a.base - b.base)]
}
