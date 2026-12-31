import test from 'node:test'
import assert from 'node:assert/strict'
import { isSweepKind, remainingSeconds, roughDuration } from '../src/lib/analysis-sweeps.ts'

test('le temps restant suit le rythme tenu, une fois quelques prises relues', () => {
	assert.equal(remainingSeconds({ total: 340, done: 2, spent_s: 16 }), null)
	assert.equal(remainingSeconds({ total: 340, done: 40, spent_s: 320 }), 2400)
	assert.equal(remainingSeconds({ total: 340, done: 340, spent_s: 2720 }), null)
})

test('une durée se dit en gros', () => {
	assert.equal(roughDuration(20), 'environ une minute')
	assert.equal(roughDuration(200), 'environ 4 min')
	assert.equal(roughDuration(2400), 'environ 40 min')
	assert.equal(roughDuration(3580), 'environ 1 h')
	assert.equal(roughDuration(3900), 'environ 1 h 05')
})

test('seuls les traitements connus se relisent', () => {
	assert.equal(isSweepKind('chords'), true)
	assert.equal(isSweepKind('stems'), false)
	assert.equal(isSweepKind(null), false)
})
