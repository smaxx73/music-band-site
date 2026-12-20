import test from 'node:test'
import assert from 'node:assert/strict'
import { addPresent, parseParticipants } from '../src/lib/participants.ts'

const group = [1, 2, 3].map(user_id => ({ user_id, name: 'Camille', nickname: 'c' + user_id }))
const guest = { user_id: null, name: 'Camille', attended: true }

test('les homonymes et un invité du même nom gardent des identités distinctes', () => {
	const rows = addPresent([guest], group)
	assert.deepEqual(rows.map(p => p.user_id), [null, 1, 2, 3])
	assert.deepEqual(parseParticipants(rows), rows)
	assert.deepEqual(addPresent(rows, group), rows)
})

test('reprendre les réponses positives complète les inconnus sans remplacer un absent', () => {
	const rows = [{ user_id: 1, name: 'Camille', attended: false },
		{ user_id: 2, name: 'Camille', attended: null }, guest]
	assert.deepEqual(addPresent(rows, group).map(p => p.attended), [false, true, true, true])
	assert.equal(rows[1].attended, null)
})

test('une omission, une absence et une liste vide sont distinctes', () => {
	assert.equal(parseParticipants(undefined), null)
	assert.deepEqual(parseParticipants([]), [])
	assert.equal(parseParticipants([{ user_id: 4, attended: false }])[0].attended, false)
})

test('refuser les doublons de compte et les saisies invalides', () => {
	const row = { user_id: 1, attended: true }
	for (const bad of [[row, row], [null], [{ ...row, user_id: -1 }], [{ ...row, attended: 'false' }],
		[{ ...guest, name: '  ' }], [{ ...guest, name: 'x'.repeat(201) }]]) {
		assert.equal(parseParticipants(bad), null)
	}
})
