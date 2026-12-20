import test from 'node:test'
import assert from 'node:assert/strict'
import { activityOfDay } from '../src/lib/date.ts'
import { parseEventTime, formatEventTime } from '../src/lib/event-time.ts'

const captured = new Date(2026, 9, 30, 0, 15)
const concert = { date: '2026-10-30', id: null, event_id: 8, type: 'concert' }

test('une activité planifiée est proposée même sans session audio', () => {
	assert.equal(activityOfDay([concert], captured), concert)
	assert.equal(activityOfDay([{ ...concert, date: '2026-10-29' }], captured), null)
})

test('plusieurs activités le même jour imposent un choix, même à type égal', () => {
	const other = { ...concert, id: 8, event_id: 9 }
	assert.equal(activityOfDay([concert, other], captured), 'ambiguous')
	assert.equal(activityOfDay([other, concert], captured), 'ambiguous')
})

test('un concert peut se terminer après minuit', () => {
	const time = parseEventTime('22:30', '01:00')
	assert.equal(time.duration_min, 150)
	assert.equal(formatEventTime(time.start_time, time.duration_min), '22:30 – 01:00')
})

test('début seul, effacement des horaires et refus de la fin seule', () => {
	assert.equal(formatEventTime('14:30', null), '14:30')
	assert.deepEqual(parseEventTime('', ''), { start_time: null, duration_min: null })
	assert.equal(parseEventTime(null, '20:00'), null)
})
