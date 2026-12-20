import test from 'node:test'
import assert from 'node:assert/strict'
import { activityActions } from '../src/lib/next-activity.ts'
import { groupAttendance } from '../src/lib/attendance.ts'

const base = {
	event_id: 8, session_id: null, date: '2026-12-22', type: 'repetition',
	today: false, audio_count: 0, program_count: 0
}
const actions = (a) => activityActions({ ...base, ...a }).map((x) => [x.label, x.href])

test('avant : préparer, puis lire ce qui a été préparé', () => {
	assert.deepEqual(actions({}), [['Préparer la session', '/agenda?date=2026-12-22&modifier=8']])
	assert.deepEqual(actions({ session_id: 5 }), [['Préparer la session', '/sessions/5#preparer']])
	assert.deepEqual(actions({ session_id: 5, program_count: 3 }), [['Voir le programme', '/sessions/5#programme']])
	assert.deepEqual(actions({ program_count: 3 }), [['Voir le programme', '/agenda?date=2026-12-22']])
})

test('un concert parle de setlist', () => {
	assert.equal(actions({ type: 'concert' })[0][0], 'Préparer la setlist')
	assert.equal(actions({ type: 'concert', program_count: 1 })[0][0], 'Consulter la setlist')
})

test('le jour même : enregistrer, puis réécouter dès qu’il y a du son', () => {
	const labels = (a) => actions({ today: true, ...a }).map(([label]) => label)
	assert.deepEqual(labels({}), ['Enregistrer'])
	assert.deepEqual(labels({ program_count: 2 }), ['Enregistrer', 'Voir le programme'])
	assert.deepEqual(labels({ session_id: 5, audio_count: 1, program_count: 2 }), ['Réécouter les prises', 'Enregistrer'])
	assert.equal(actions({ today: true })[0][1], '/record?event_id=8')
})

test('une indisponibilité vaut absence, sauf réponse donnée', () => {
	const m = (user_id, response, unavailable = false) => ({ user_id, response, unavailable })
	const g = groupAttendance([m(1, 'present', true), m(2, null, true), m(3, null), m(4, 'absent', true), m(5, 'maybe')])
	const ids = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((x) => x.user_id)]))
	assert.deepEqual(ids, { present: [1], maybe: [5], absent: [2, 4], pending: [3] })
})

test('pris par un autre groupe ce jour-là vaut absence, sauf réponse donnée', () => {
	const m = (user_id, response, busy) => ({ user_id, response, unavailable: false, busy })
	const g = groupAttendance([m(1, 'present', true), m(2, null, true), m(3, null, false)])
	const ids = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((x) => x.user_id)]))
	assert.deepEqual(ids, { present: [1], maybe: [], absent: [2], pending: [3] })
})
