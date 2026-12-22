import test from 'node:test'
import assert from 'node:assert/strict'
import { eventEndTime, formatDurationMin, usualTimes } from '../src/lib/event-time.ts'

const date = (type, start_time, duration_min) => ({ type, start_time, duration_min })

test('les horaires les plus fréquents, type par type', () => {
	assert.deepEqual(
		usualTimes([
			date('repetition', '18:00:00', 60),
			date('repetition', '19:30:00', 150),
			date('concert', '22:30:00', 120),
			date('repetition', '19:30:00', 150)
		]),
		{ repetition: { start: '19:30', end: '22:00' }, concert: { start: '22:30', end: '00:30' } }
	)
})

test('à égalité, les plus récents', () => {
	assert.deepEqual(usualTimes([date('studio', '10:00', 120), date('studio', '14:00', 120)]).studio, { start: '10:00', end: '12:00' })
})

test('une date sans heure ou sans fin ne compte pas', () => {
	assert.deepEqual(usualTimes([date('repetition', '19:30', null), date('repetition', null, null)]), {})
})

test('durées en toutes lettres, fin après minuit', () => {
	assert.deepEqual([90, 120, 150, 180].map(formatDurationMin), ['1 h 30', '2 h', '2 h 30', '3 h'])
	assert.equal(eventEndTime('22:30', 150), '01:00')
})
