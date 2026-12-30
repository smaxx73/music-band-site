import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { shiftDownbeat } from '../src/lib/recording-grid.ts'
import { agrees, compareGrids, heard, showSongGrid, songGridFrom } from '../src/lib/song-grid.ts'

const four = { numerator: 4, denominator: 4 }
/** Une prise à partir de ses mesures : « Bm » ou « Bm G » (un accord par moitié). */
function take(bars, parts = [], beat = 500) {
	return {
		schema_version: 1, duration_ms: bars.length * 4 * beat, key: { symbol: null, review: 'approved' },
		bars: bars.map((text, i) => {
			const chords = text.split(' ')
			return {
				id: `b${i + 1}`, start_ms: i * 4 * beat, end_ms: (i + 1) * 4 * beat, meter: four, timing: 'confirmed',
				chords: chords.map((symbol, k) => ({ offset_ms: (k * 4 * beat) / chords.length, symbol, review: 'approved' }))
			}
		}),
		parts: parts.map(([first, label], i) => ({ id: `p${i + 1}`, first_bar_id: `b${first + 1}`, label, review: 'approved' }))
	}
}
const VERSE = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'D', 'A']
const CHORUS = ['Em', 'F#m', 'G', 'A', 'Em', 'F#m', 'G G', 'F#']
const SONG = [...VERSE, ...CHORUS, ...VERSE, ...CHORUS]
const PARTS = [[0, 'Couplet'], [8, 'Refrain'], [16, 'Couplet'], [24, 'Refrain']]
const reference = songGridFrom(take(SONG, PARTS))
const kinds = (result, kind) => [...result.bars].filter(([, diff]) => diff.kind === kind).map(([id]) => id)

test('la même grille, à un autre tempo, ne diffère en rien', () => {
	const result = compareGrids(take(SONG, PARTS, 430), reference)
	assert.equal(result.match, 1)
	assert.equal(result.shift, 0)
	assert.equal(result.downbeat, null)
	assert.deepEqual(result.missing, [])
	assert.deepEqual(result.unplayed, { before: 0, after: 0 })
	assert.deepEqual(result.parts.map((part) => part.start_ms), [0, 8, 16, 24].map((bar) => bar * 4 * 430))
})

test('un accord différent se voit sur sa mesure, avec celui de la référence', () => {
	const bars = [...SONG]
	bars[10] = 'C'
	const result = compareGrids(take(bars), reference)
	assert.deepEqual(kinds(result, 'changed'), ['b11'])
	assert.deepEqual(result.bars.get('b11').expected, ['G'])
})

test('une tierce qui ne s’entend pas, une septième ou une basse ne font pas un écart', () => {
	const bars = SONG.map((text) => text === 'Bm' ? 'B5' : text === 'A' ? 'A7' : text === 'D' ? 'D/F#' : text)
	assert.equal(compareGrids(take(bars), reference).match, 1)
})

test('majeur au lieu de mineur en est un', () => {
	const bars = [...SONG]
	bars[8] = 'E'
	assert.deepEqual(kinds(compareGrids(take(bars), reference), 'changed'), ['b9'])
})

test('un accord posé un temps trop tôt reste le bon', () => {
	const grid = take(SONG)
	grid.bars[3].chords.push({ offset_ms: 1500, symbol: 'Bm', review: 'suggested' })
	assert.equal(compareGrids(grid, reference).match, 1)
})

test('deux mesures de plus ne décalent pas la suite', () => {
	const result = compareGrids(take([...SONG.slice(0, 16), 'C', 'C', ...SONG.slice(16)]), reference)
	assert.deepEqual(kinds(result, 'extra'), ['b17', 'b18'])
	assert.deepEqual(kinds(result, 'changed'), [])
})

test('deux mesures sautées se disent là où elles manquent', () => {
	const result = compareGrids(take([...SONG.slice(0, 12), ...SONG.slice(14)]), reference)
	assert.equal(result.missing.reduce((sum, gap) => sum + gap.bars.length, 0), 2)
	assert.deepEqual(result.missing[0], { before: 'b13', bars: [['Em'], ['F#m']] })
	assert.deepEqual(kinds(result, 'changed'), [])
})

test('une prise partielle n’est pas une prise fausse', () => {
	const result = compareGrids(take(SONG.slice(8, 24)), reference)
	assert.equal(result.match, 1)
	assert.equal(result.unplayed.before + result.unplayed.after, 16)
	assert.deepEqual(result.missing, [])
})

test('une prise coupée au milieu d’une mesure de la référence se compare quand même', () => {
	const cut = take(SONG.slice(0, 31))
	const { end_ms } = cut.bars.at(-1)
	cut.bars.push({ ...cut.bars.at(-1), id: 'b32', start_ms: end_ms, end_ms: end_ms + 500, meter: { numerator: 1, denominator: 4 },
		chords: [{ pulse: 0, symbol: 'F#' }] })
	const result = compareGrids(cut, reference)
	assert.deepEqual(result.unplayed, { before: 0, after: 1 })
	assert.deepEqual(result.missing, [])
})

test('un capo plus haut : même grille, dite dans le ton de la prise', () => {
	const up = { Bm: 'C#m', G: 'A', D: 'E', A: 'B', Em: 'F#m', 'F#m': 'G#m', 'F#': 'G#' }
	const bars = SONG.map((text) => text.split(' ').map((chord) => up[chord]).join(' '))
	bars[2] = 'F'
	const result = compareGrids(take(bars), reference)
	assert.equal(result.shift, 2)
	assert.deepEqual(kinds(result, 'changed'), ['b3'])
	assert.deepEqual(result.bars.get('b3').expected, ['E'])
})

test('un premier temps décalé se dit, sans rendre fausses les mesures', () => {
	const grid = take(SONG)
	// Le décalage s'arrête à la première mesure placée à la main : ici, aucune ne l'est.
	grid.bars.forEach((bar) => { bar.timing = 'estimated' })
	const result = compareGrids(shiftDownbeat(grid, 'b1', 2), reference)
	assert.equal(result.downbeat?.beats, 2)
	assert.ok(result.match > .9, `${result.match}`)
})

test('les sections se reportent aux instants de la prise, intro plus longue comprise', () => {
	const result = compareGrids(take(['Bm', 'Bm', 'Bm', 'Bm', ...SONG]), reference)
	assert.deepEqual(result.parts.slice(1).map((part) => part.label), ['Refrain', 'Couplet', 'Refrain'])
	assert.deepEqual(result.parts.slice(1).map((part) => part.start_ms / 2000), [12, 20, 28])
})

test('une intro sans pulsation dans la référence n’est pas « en plus » quand la prise la bat', () => {
	const grid = take(['F#m', 'F#m', ...SONG], [[0, 'Intro'], ...PARTS.map(([first, label]) => [first + 2, label])])
	const free = take(['F#m', 'F#m', ...SONG], [[0, 'Intro'], ...PARTS.map(([first, label]) => [first + 2, label])])
	free.bars[0].meter = free.bars[1].meter = null
	const result = compareGrids(grid, songGridFrom(free))
	assert.equal(result.match, 1)
	assert.deepEqual(kinds(result, 'extra'), [])
	assert.deepEqual([result.parts[0], result.parts[1]], [{ start_ms: 0, label: 'Intro' }, { start_ms: 4000, label: 'Couplet' }])
})

test('rien à comparer sans mesures battues', () => {
	const free = take(SONG)
	free.bars.forEach((bar) => { bar.meter = null })
	assert.equal(compareGrids(free, reference), null)
})

test('la référence s’affiche comme une grille, et redonne la même référence', () => {
	const shown = showSongGrid(reference)
	assert.deepEqual(songGridFrom(shown), reference)
	const real = songGridFrom(JSON.parse(readFileSync(new URL('./fixtures/grid-prise-5.json', import.meta.url))))
	assert.deepEqual(songGridFrom(showSongGrid(real)), real)
})

test('un accord diminué n’est pas un accord mineur, quelle que soit son écriture', () => {
	const same = (a, b) => agrees(heard(a), heard(b))
	for (const symbol of ['B°', 'Bdim', 'Bdim7', 'B°7', 'Bø', 'Bm7b5', 'Bm7(b5)']) {
		assert.ok(same(symbol, 'B°'), symbol)
		assert.ok(!same(symbol, 'Bm'), symbol)
		assert.ok(same(symbol, 'B5'), symbol)
	}
	for (const symbol of ['Bm', 'Bm7', 'Bm9', 'B-7']) assert.ok(same(symbol, 'Bm'), symbol)
	const result = compareGrids(take(SONG.map((bar, i) => (i === 4 ? 'B°' : bar)), PARTS), reference)
	assert.deepEqual(kinds(result, 'changed'), ['b5'])
})
