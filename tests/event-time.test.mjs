import test from 'node:test'
import assert from 'node:assert/strict'
import { eventEndTime, formatDurationMin, formatTimeTyping, parseTypedTime, usualTimes } from '../src/lib/event-time.ts'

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

test('le « : » se pose pendant la frappe', () => {
	const typed = (keys) => [...keys].reduce((text, key) => formatTimeTyping(text + key), '')
	assert.deepEqual(['1', '19', '193', '1930', '19305'].map(typed), ['1', '19', '19:3', '19:30', '19:30'])
	assert.deepEqual(['930', '0930', '9h30', '19h30', '1:30', '2430'].map(typed), ['9:30', '09:30', '9:30', '19:30', '1:30', '2:43'])
})

test('une heure tapée se complète, une heure illisible se signale', () => {
	assert.deepEqual(['', '19', '7', '930', '19:3', '19:7', '19h', '19 h 30', '0', '23:59'].map(parseTypedTime), ['', '19:00', '07:00', '09:30', '19:30', '19:07', '19:00', '19:30', '00:00', '23:59'])
	assert.deepEqual(['25:00', '19:75', 'abc'].map(parseTypedTime), [null, null, null])
})
