import assert from 'node:assert/strict'
import test from 'node:test'
import { setBars } from '../src/lib/chord-correction.ts'
import { readMeasuredSheet } from '../src/lib/measured-sheet.ts'
import { sheetChoices, sheetTakes } from '../src/lib/sheet-choices.ts'
import { decideBars, decidedBars, sheetGaps, sheetSong } from '../src/lib/sheet-reference.ts'

const four = { numerator: 4, denominator: 4 }
const read = (source) => readMeasuredSheet([{ label: '', source }])
const write = (chords) => chords.split(' | ').map((chord) => `|[${chord}]la`).join(' ')
/** Une prise à partir de ses mesures, un accord chacune. */
const take = (id, text) => ({
	id, saved: false, grid: {
		schema_version: 1, duration_ms: text.split('|').length * 2000, key: { symbol: null, review: 'suggested' }, parts: [],
		bars: text.split(' | ').map((symbol, i) => ({ id: `b${i + 1}`, start_ms: i * 2000, end_ms: (i + 1) * 2000, meter: four, timing: 'estimated', chords: [{ offset_ms: 0, symbol, review: 'suggested' }] }))
	}
})
const VERSE = 'Bm | D | G | Gm | Em | D | C | Em'
const CHORUS = 'G | D | C | D | G | F# | Em | Em'
const PLAYED = `${VERSE} | ${CHORUS} | ${VERSE} | ${CHORUS}`
const SOURCE = `{comment: Couplet 1}\n${write(VERSE)}\n{start_of_chorus: Refrain}\n${write(CHORUS)}\n{end_of_chorus}\n{comment: Couplet 2}\n${write(VERSE)}\n{chorus}`
const places = (choices) => choices.map(({ bars, versions, settled }) => [bars, versions.map(({ beats, takes }) => `${beats[0]} ×${takes.length}`), settled])

test('un endroit joué de deux façons se demande dans la feuille, une fois pour tous ses passages', async () => {
	const other = PLAYED.replaceAll('Gm', 'A')
	const sheet = read(SOURCE)
	const found = await sheetTakes(sheet, [take(1, PLAYED), take(2, PLAYED), take(3, PLAYED), take(4, other), take(5, other)])
	assert.equal(found.counted, 5)
	assert.deepEqual(places(sheetChoices(sheet, found, null)), [[[3, 19], ['Gm ×3', 'A ×2'], false]])
	assert.deepEqual(found.choices[0].versions[1].takes, [{ id: 4, at_ms: 6000 }, { id: 5, at_ms: 6000 }])
})

test('des prises d’accord entre elles, mais pas avec la feuille', async () => {
	// Le refrain n'est écrit qu'une fois : ses deux passages vont ensemble.
	const sheet = read(SOURCE.replace('[F#]', '[B]'))
	const found = await sheetTakes(sheet, [take(1, PLAYED), take(2, PLAYED), take(3, PLAYED)])
	assert.deepEqual(places(sheetChoices(sheet, found, null)), [[[13, 29], ['F# ×3'], false]])
	// Une seule prise peut se tromper : elle ne demande rien.
	assert.deepEqual(sheetChoices(sheet, await sheetTakes(sheet, [take(1, PLAYED)]), null), [])
})

test('choisir écrit la feuille et le décide ; le reste ne l’est pas', async () => {
	const other = PLAYED.replaceAll('Gm', 'A')
	const sheet = read(SOURCE)
	const takes = [take(1, PLAYED), take(2, PLAYED), take(3, other), take(4, other)]
	const [source] = setBars([SOURCE], sheet, new Map([[3, ['A', 'A', 'A', 'A']], [19, ['A', 'A', 'A', 'A']]]))
	const next = read(source)
	const song = decideBars(next, null, new Set([3, 19]))
	assert.deepEqual(song.bars.flatMap((bar, i) => (bar.open ? [] : [[i, bar.beats[0]]])), [[3, 'A'], [19, 'A']])
	assert.deepEqual(places(sheetChoices(next, await sheetTakes(next, takes), song)).map(([bars, , settled]) => [bars, settled]), [[[3, 19], true]])
	// La feuille corrigée ailleurs ne s'écarte de rien ; corrigée là, si, et l'endroit se redemande.
	assert.deepEqual(sheetGaps(read(source.replace('[C]', '[Am]')), song).places, [])
	const back = sheetChoices(sheet, await sheetTakes(sheet, takes), song)
	assert.deepEqual(back.map(({ bars, decided, settled }) => [bars, decided[0], settled]), [[[3, 19], 'A', false]])
})

test('un second choix garde le premier', () => {
	const sheet = read(SOURCE)
	const song = decideBars(sheet, decideBars(sheet, null, new Set([3])), new Set([6]))
	assert.deepEqual(song.bars.flatMap((bar, i) => (bar.open ? [] : [i])), [3, 6])
	assert.deepEqual(decidedBars(sheet, song).flatMap((bar, i) => (bar ? [[i, bar.agreed]] : [])), [[3, true], [6, true]])
})

test('une référence complète ne change qu’à l’endroit choisi', () => {
	const whole = { ...sheetSong(read(SOURCE)), takes: 5 }
	const next = read(SOURCE.replace('[C]', '[Am]'))
	const song = decideBars(next, whole, new Set([6]))
	assert.equal(song.takes, 5)
	assert.deepEqual(song.bars.flatMap((bar, i) => (bar.beats.join() === whole.bars[i].beats.join() ? [] : [[i, bar.beats[0]]])), [[6, 'Am']])
	assert.equal(song.bars.some((bar) => bar.open), false)
	// D'un autre morceau : on ne sait pas où l'écrire.
	assert.equal(decideBars(read(`{comment: Autre}\n${write('F | A# | D# | G# | F | A# | D# | G#')}`), whole, new Set([1])), null)
})

test('un écart avec les accords décidés se demande, et sort de la liste une fois tranché', async () => {
	const sheet = read(SOURCE)
	const takes = await sheetTakes(sheet, [take(1, PLAYED), take(2, PLAYED), take(3, PLAYED)])
	const whole = sheetSong(read(SOURCE.replace('[C]', '[Am]')))
	assert.deepEqual(places(sheetChoices(sheet, takes, whole)), [[[6], ['C ×3', 'Am ×0'], false]])
	assert.deepEqual(sheetChoices(sheet, takes, decideBars(sheet, whole, new Set([6]))), [])
})
