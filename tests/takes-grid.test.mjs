import assert from 'node:assert/strict'
import test from 'node:test'
import { songGridFrom } from '../src/lib/song-grid.ts'
import { followReference, gatherTakes, playBar, questionsOf, spread } from '../src/lib/takes-grid.ts'

const four = { numerator: 4, denominator: 4 }
/** Une prise à partir de ses mesures : « Bm », ou « Bm G » pour un accord par moitié. */
function take(id, text, { beat = 500, saved = false, lead = 0, timing = 'estimated' } = {}) {
	const bars = text.split('|').map((bar) => bar.trim().split(' '))
	return {
		id, saved, grid: {
			schema_version: 1, duration_ms: lead + bars.length * 4 * beat, key: { symbol: null, review: 'suggested' }, parts: [],
			bars: bars.map((chords, i) => ({
				id: `b${i + 1}`, start_ms: lead + i * 4 * beat, end_ms: lead + (i + 1) * 4 * beat, meter: four, timing,
				chords: chords.map((symbol, k) => ({ offset_ms: (k * 4 * beat) / chords.length, symbol: symbol === '?' ? null : symbol, review: 'suggested' }))
			}))
		}
	}
}
const chordsOf = (grid) => grid.bars.map((bar) => bar.chords.map((chord) => chord.symbol).join(' ')).join(' | ')
const VERSE = 'Bm | D | G | Gm | Em | D | C | Em'
const CHORUS = 'G | D | C | D | G | F# | Em | Em'
const SONG = `${VERSE} | ${CHORUS} | ${VERSE} | ${CHORUS}`

test('chaque mesure prend l’accord le plus joué, une erreur isolée ne se demande pas', async () => {
	const common = await gatherTakes([
		take(1, SONG), take(2, SONG.replace('C | Em', 'Am | Em')), take(3, SONG), take(4, SONG.replace('Bm | D', 'Bm | F#m')), take(5, SONG)
	])
	assert.equal(chordsOf(common.grid), SONG)
	assert.deepEqual(common.counted, [1, 2, 3, 4, 5])
	assert.deepEqual(questionsOf(common), [])
})

test('une façon de jouer reprise par plusieurs prises se demande une fois, pour tous ses retours', async () => {
	const old = SONG.replaceAll('Gm', 'A#')
	const common = await gatherTakes([take(1, old, { lead: 1000 }), take(2, old), take(3, SONG), take(4, SONG), take(5, SONG)])
	const questions = questionsOf(common)
	assert.equal(questions.length, 1)
	assert.deepEqual(questions[0].bars, ['b4', 'b20'])
	assert.deepEqual(questions[0].versions.map((version) => [version.beats[0], version.takes.map((t) => t.id)]), [['Gm', [3, 4, 5]], ['A#', [1, 2]]])
	// L'instant de chaque prise est le sien.
	assert.deepEqual(questions[0].versions[1].takes.map((t) => t.at_ms), [7000, 6000])
})

test('majeur ou mineur se décide avec les prises qui entendent la tierce', async () => {
	const deaf = SONG.replaceAll('Gm', 'G5')
	const common = await gatherTakes([take(1, deaf), take(2, deaf), take(3, SONG), take(4, deaf), take(5, SONG)])
	assert.equal(chordsOf(common.grid), SONG)
	assert.deepEqual(questionsOf(common), [])
})

test('un accord changé un temps plus tôt n’est pas une autre façon de jouer', async () => {
	const early = take(1, SONG)
	// La mesure 1 finit déjà sur le ré de la suivante.
	early.grid.bars[0].chords.push({ offset_ms: 1500, symbol: 'D', review: 'suggested' })
	const other = structuredClone(early)
	other.id = 2
	const common = await gatherTakes([early, other, take(3, SONG), take(4, SONG)])
	assert.equal(chordsOf(common.grid), SONG)
	assert.deepEqual(questionsOf(common), [])
})

test('prises partielles, jouées plus haut ou comptées à moitié : recalées ; un autre morceau : laissé de côté', async () => {
	const up = { Bm: 'C#m', D: 'E', G: 'A', Gm: 'Am', Em: 'F#m', C: 'D', 'F#': 'G#' }
	const higher = SONG.split(' | ').map((chord) => up[chord]).join(' | ')
	// Deux mesures par barre : la même musique, comptée à la moitié du tempo.
	const half = SONG.split(' | ').reduce((bars, chord, i) => (i % 2 ? [...bars.slice(0, -1), `${bars.at(-1)} ${chord}`] : [...bars, chord]), []).join(' | ')
	const common = await gatherTakes([
		take(1, SONG), take(2, higher), take(3, half, { beat: 1000 }), take(4, `${CHORUS} | ${VERSE}`), take(5, SONG),
		take(6, Array(32).fill('A# | F | G# | D#').join(' | ')), take(7, 'Bm | D')
	])
	assert.equal(chordsOf(common.grid), SONG)
	assert.deepEqual(common.counted, [1, 2, 3, 4, 5])
	assert.deepEqual(common.left_out, [6, 7])
})

test('la prise de départ : celle qu’on demande, sinon une grille gardée par un membre', async () => {
	const takes = [take(1, SONG), take(2, SONG), take(3, SONG, { saved: true, timing: 'confirmed' }), take(4, SONG)]
	assert.equal((await gatherTakes(takes)).base, 3)
	assert.equal((await gatherTakes(takes, 4)).base, 4)
	assert.equal(await gatherTakes(takes, 99), null)
	assert.equal(await gatherTakes(takes.slice(0, 1)), null)
})

test('une mesure se tranche, et la référence déjà validée l’emporte sur le nombre', async () => {
	const common = await gatherTakes([take(1, SONG), take(2, SONG), take(3, SONG)])
	let decided = playBar(common.grid, 'b4', spread(['A#'], 4))
	decided = playBar(decided, 'b6', ['D', 'D', 'D', 'D/F#'])
	assert.equal(chordsOf(decided).split(' | ')[5], 'D D/F#')
	decided = { ...decided, parts: [{ id: 'p1', first_bar_id: 'b1', label: 'Couplet', review: 'approved' }, { id: 'p2', first_bar_id: 'b9', label: 'Refrain', review: 'approved' }] }

	const followed = followReference(common.grid, songGridFrom(decided))
	assert.equal(chordsOf(followed.grid), chordsOf(decided))
	assert.equal(followed.settled.length, 32)
	assert.deepEqual(followed.grid.bars.map((bar) => bar.chords.map((chord) => chord.offset_ms)), decided.bars.map((bar) => bar.chords.map((chord) => chord.offset_ms)))
	const parts = ({ grid }) => grid.parts.map((part) => [part.first_bar_id, part.label, part.review])
	assert.deepEqual(parts(followed), [['b1', 'Couplet', 'approved'], ['b9', 'Refrain', 'approved']])

	// Une autre prise de départ, deux mesures d'intro en plus : les sections suivent, à confirmer.
	const longer = await gatherTakes([1, 2, 3].map((id) => take(id, `E | E | ${SONG}`)))
	assert.deepEqual(parts(followReference(longer.grid, songGridFrom(decided))), [['b3', 'Couplet', 'suggested'], ['b11', 'Refrain', 'suggested']])
})

test('des accords écrits à la suite se partagent la mesure', () => {
	assert.deepEqual(spread(['G'], 4), ['G', 'G', 'G', 'G'])
	assert.deepEqual(spread(['G', 'Gm'], 4), ['G', 'G', 'Gm', 'Gm'])
	assert.deepEqual(spread(['G', 'D', 'C'], 4), ['G', 'G', 'D', 'C'])
})
