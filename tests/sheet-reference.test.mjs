import assert from 'node:assert/strict'
import test from 'node:test'
import { setBars } from '../src/lib/chord-correction.ts'
import { lineText, readMeasuredSheet, sheetGrid } from '../src/lib/measured-sheet.ts'
import { sheetGaps } from '../src/lib/sheet-reference.ts'
import { songGridFrom, transpose } from '../src/lib/song-grid.ts'

const read = (source) => readMeasuredSheet([{ label: '', source }])
const songOf = (source) => { const sheet = read(source); return songGridFrom(sheetGrid(sheet, (symbol) => (symbol ? sheet.shapes.names[symbol] ?? symbol : symbol))) }
const names = (sheet) => sheet.beats.map((symbol) => sheet.shapes.names[symbol] ?? symbol).join(' ')
const words = (sheet) => sheet.sections.map((section) => section.lines.map(lineText).join(' ')).join(' / ').replace(/\s+/g, ' ')

const VERSE = '{comment: Couplet 1}\n|[Bm]Le matin se | |[D]lève sur la |[G]ville\n|[Em]Et je m’en |[D]vais |[G]par la |[A]route'
const CHORUS = '{start_of_chorus: Refrain}\n|[C]On chan|te |[G]plus |[D]fort\n{end_of_chorus}'
const SONG = `${VERSE}\n${CHORUS}\n{comment: Couplet 2}\n|[Bm]Le soir | |[D]tombe |[G]là\n|[Em] |[D] |[G] |[A]\n{chorus}`

test('une feuille qui suit la référence n’a rien à reprendre', () => {
	assert.deepEqual(sheetGaps(read(SONG), songOf(SONG)).places, [])
	// Une septième de plus dans la feuille, une position dessinée : ce n’est pas un écart.
	assert.deepEqual(sheetGaps(read(SONG.replace('[Em]Et', '[Em7]Et')), songOf(SONG)).places, [])
})

test('un accord différent se reprend seul, sans toucher aux paroles', () => {
	const source = SONG.replace('|[G]par la', '|[C]par la')
	const sheet = read(source)
	const { places } = sheetGaps(sheet, songOf(SONG))
	assert.equal(places.length, 1)
	const { section, first, last, reference, passages } = places[0]
	assert.deepEqual([section, first, last, reference, passages, places[0].sheet], ['Couplet 1', 7, 7, [['G']], 1, [['C']]])
	assert.deepEqual(setBars([source], sheet, places[0].wanted), [SONG])
})

test('la mesure tenue ensuite garde son accord', () => {
	// La référence change la première mesure ; la seconde, vide, tenait le Bm.
	const song = songOf(SONG.replace('|[Bm]Le matin se |', '|[F]Le matin se |[Bm]'))
	const sheet = read(SONG)
	const { places } = sheetGaps(sheet, song)
	const [next] = setBars([SONG], sheet, places[0].wanted)
	assert.match(next, /\|\[F\]Le matin se \|\[Bm\] \|\[D\]lève/)
	assert.deepEqual(sheetGaps(read(next), song).places, [])
})

test('un refrain écrit une fois change à tous ses passages, ou pas du tout', () => {
	const source = SONG.replace('|[G]plus', '|[Em]plus')
	const sheet = read(source)
	const { places } = sheetGaps(sheet, songOf(SONG))
	assert.deepEqual(places.map(({ first, passages }) => [first, passages]), [[11, 2]])
	assert.deepEqual(setBars([source], sheet, places[0].wanted), [SONG])
	// La référence ne joue pas le second refrain comme le premier.
	const uneven = songOf(SONG.replace('{chorus}', CHORUS.replace('[G]plus', '[Am]plus')))
	const [place] = sheetGaps(read(SONG), uneven).places
	assert.equal(place.uneven, true)
	assert.equal(place.wanted, undefined)
})

test('des mesures en plus ou en moins se disent, sans se reprendre', () => {
	const long = SONG.replace('{chorus}', '|[F#m] |[B] |[F#m] |[B]\n{chorus}')
	const [missing] = sheetGaps(read(SONG), songOf(long)).places
	assert.deepEqual([missing.kind, missing.count, missing.first, missing.wanted], ['missing', 4, 21, undefined])
	const [extra] = sheetGaps(read(long), songOf(SONG)).places
	assert.deepEqual([extra.kind, extra.first, extra.last, extra.wanted], ['extra', 21, 24, undefined])
	const cut = sheetGaps(read(SONG), songOf(`${SONG}\n{comment: Fin}\n|[F#m] |[B] |[F#m] |[B]`)).places
	assert.deepEqual(cut.map(({ kind, count, first }) => [kind, count, first]), [['missing', 4, null]])
	const early = sheetGaps(read(SONG), songOf(`{comment: Intro}\n|[F#m] |[B] |[F#m] |[B]\n${SONG}`)).places
	assert.deepEqual(early.map(({ kind, count, first }) => [kind, count, first]), [['missing', 4, 0]])
	// Un autre morceau ne se compare pas.
	assert.equal(sheetGaps(read(SONG), songOf('|[F] |[Bb] |[F] |[C] |[F] |[Bb] |[Dm] |[C]')).unlike, true)
})

test('toute une ligne différente reste une suite de mesures à reprendre', () => {
	const source = SONG.replace('|[Em]Et je m’en |[D]vais |[G]par la |[A]route', '|[C]Et je m’en |[F]vais |[Am]par la |[E]route')
	const sheet = read(source)
	const { places } = sheetGaps(sheet, songOf(SONG))
	assert.deepEqual(places.map(({ kind, first, last }) => [kind, first, last]), [['chords', 5, 8]])
	assert.deepEqual(setBars([source], sheet, places[0].wanted), [SONG])
})

test('écrite dans un autre ton, la feuille reste dans le sien', () => {
	const source = SONG.replace('|[G]par la', '|[C]par la')
	const up = songOf(SONG)
	const song = { ...up, bars: up.bars.map((bar) => ({ ...bar, beats: bar.beats.map((symbol) => transpose(symbol, 2, false)) })) }
	const { shift, places } = sheetGaps(read(source), song)
	assert.equal(shift, -2)
	assert.deepEqual(setBars([source], read(source), places[0].wanted), [SONG])
})

test('reprendre partout : la feuille rejoint la référence, les paroles et les autres mesures restent', () => {
	let seed = 7
	const random = (n) => (seed = (seed * 48271) % 2147483647) % n
	const chords = ['Bm', 'D', 'G', 'Em', 'A', 'C']
	let changed = 0
	let shifted = 0
	for (let round = 0; round < 300; round++) {
		const line = () => Array.from({ length: 4 }, (_, k) => {
			const pick = () => `[${chords[random(6)]}]`
			const form = k ? random(4) : 1
			return `|${form === 0 ? 'tout ' : form === 1 ? `${pick()}le monde ` : form === 2 ? `${pick()}chante ${pick()}encore ` : `${pick()}${pick()}la${pick()}la `}`
		}).join('')
		const source = `{comment: Couplet}\n${line()}\n${line()}\n{start_of_chorus}\n${line()}\n{end_of_chorus}\n{comment: Pont}\n${line()}\n{chorus}`
		const sheet = read(source)
		assert.deepEqual(sheet.errors, [])
		// Quelques mesures décidées autrement, les mêmes d’un refrain à l’autre.
		const wanted = new Map()
		for (let k = 0; k < 3; k++) {
			const [a, b] = [chords[random(6)], chords[random(6)]]
			const split = random(4)
			wanted.set(random(16), Array.from({ length: 4 }, (_, beat) => (beat < split ? a : b)))
		}
		const [next] = setBars([source], sheet, wanted)
		const after = read(next)
		assert.deepEqual(after.errors, [], next)
		assert.equal(words(after), words(sheet), `${source}\n=>\n${next}`)
		const cells = sheet.cells.map(({ from }) => from)
		const byCell = new Map([...wanted].map(([bar, beats]) => [cells[bar], beats]))
		const expected = sheet.bars.flatMap((from, i) => byCell.get(cells[i]) ?? sheet.beats.slice(from, sheet.bars[i + 1]))
		assert.equal(names(after), expected.join(' '), `${source}\n=>\n${next}`)
		if (next !== source) changed++
		// Ce que l’écran propose suffit à rejoindre la référence.
		const song = songOf(next)
		let now = source
		for (let turn = 0; turn < 12; turn++) {
			const found = sheetGaps(read(now), song)
			const place = found.places.find((other) => other.wanted)
			if (found.unlike || !place) { if (!found.unlike && found.places.length) shifted++; break }
			;[now] = setBars([now], read(now), place.wanted)
			assert.ok(turn < 11, 'toujours un écart')
		}
	}
	assert.ok(changed > 250)
	// Au hasard, « une mesure de moins, une de plus » explique parfois mieux l’écart que trois accords changés.
	assert.ok(shifted < 15, `${shifted} feuilles sur 300`)
})
