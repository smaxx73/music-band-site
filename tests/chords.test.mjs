import test from 'node:test'
import assert from 'node:assert/strict'
import { chordIndexAt, chordSpans, hasHeardChords } from '../src/lib/chords.ts'

const heard = [[0, null], [2.5, 'A'], [6, 'F#m'], [9.1, 'D']]

test('l’accord en cours, de son début au début du suivant', () => {
	for (const [time, index] of [[0, 0], [2.4, 0], [2.5, 1], [5.99, 1], [6, 2], [9.1, 3], [500, 3]])
		assert.equal(chordIndexAt(heard, time), index, String(time))
	assert.equal(chordIndexAt([[1, 'A']], .5), -1)
	assert.equal(chordIndexAt([], 3), -1)
})

test('le dernier accord tient jusqu’à la fin de la prise', () => {
	assert.deepEqual(chordSpans(heard, 12).map((s) => s.end), [2.5, 6, 9.1, 12])
	// Une durée arrondie à la seconde peut tomber avant le dernier accord.
	assert.equal(chordSpans(heard, 9).at(-1).end, 9.1)
})

test('rien à montrer sans un seul accord', () => {
	assert.equal(hasHeardChords(null), false)
	assert.equal(hasHeardChords([]), false)
	assert.equal(hasHeardChords([[0, null]]), false)
	assert.equal(hasHeardChords(heard), true)
})
