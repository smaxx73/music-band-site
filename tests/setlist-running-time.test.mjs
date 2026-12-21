import test from 'node:test'
import assert from 'node:assert/strict'
import { runningTimes } from '../src/lib/setlist-running-time.ts'

const songs = (...durations) => durations.map((d) => ({ reference_duration_s: d }))

test('cumule les durées dans l’ordre du programme', () => {
	assert.deepEqual(runningTimes(songs(180, 240, 60)), [
		{ end_s: 180, approximate: false }, { end_s: 420, approximate: false }, { end_s: 480, approximate: false }
	])
})

test('une durée inconnue rend approximatif tout ce qui suit, jamais ce qui précède', () => {
	assert.deepEqual(runningTimes(songs(180, null, 60)), [
		{ end_s: 180, approximate: false }, { end_s: 180, approximate: true }, { end_s: 240, approximate: true }
	])
})

test('un programme vide n’a pas de cumul', () => assert.deepEqual(runningTimes([]), []))
