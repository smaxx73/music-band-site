import test from 'node:test'
import assert from 'node:assert/strict'
import { addTallies, nextNight, parseGroupLaunch, parseLaunch, parsePriority, remainingSeconds, roughDuration, tally } from '../src/lib/analyses.ts'

const statuses = (grid, stems = 'todo') => ({ chords: 'done', tempo: 'done', completeness: 'done', grid, stems })
const form = (over = {}) => {
	const data = new FormData()
	for (const [name, value] of Object.entries({ kind: ['grid'], level: 'songs', ids: '3,8,3', redo: '0', priority: '0', run_at: '', ...over }))
		for (const each of [value].flat()) data.append(name, each)
	return data
}

test('ce qui manque : pas fait, d’un ancien calcul, en échec ou en route', () => {
	const rows = tally(['done', 'old', 'todo', 'failed', 'busy', 'none'].map((grid) => statuses(grid)))
	assert.deepEqual(rows.grid, { done: 1, missing: 4, old: 1 })
	assert.deepEqual(rows.chords, { done: 6, missing: 0, old: 0 })
	assert.deepEqual(addTallies([rows, rows], 'grid'), { done: 2, missing: 8, old: 2 })
})

test('un lancement se lit, sans doublon', () => {
	const now = new Date('2026-12-31T15:00:00Z')
	const { launch } = parseLaunch(form({ kind: ['stems', 'grid', 'autre'], redo: '1', priority: '2', run_at: '2027-01-01T01:00:00.000Z' }), now)
	assert.deepEqual({ ...launch, runAt: launch.runAt.toISOString() }, {
		kinds: ['grid', 'stems'], scope: { level: 'songs', ids: [3, 8] }, redo: true, priority: 2, runAt: '2027-01-01T01:00:00.000Z'
	})
	assert.equal(parseLaunch(form(), now).launch.runAt, null)
})

test('un lancement illisible est refusé', () => {
	const now = new Date('2026-12-31T15:00:00Z')
	for (const wrong of [{ kind: [] }, { level: 'users' }, { ids: '' }, { ids: '1,x' }, { ids: '-4' }, { priority: '3' }, { priority: '' },
		{ run_at: '2026-12-31T14:00:00Z' }, { run_at: 'demain' }, { run_at: '2030-01-01T00:00:00Z' }]) assert.ok('error' in parseLaunch(form(wrong), now), JSON.stringify(wrong))
	assert.equal(parsePriority('1'), 1)
	assert.equal(parsePriority(''), null)
})

test('l’admin d’un groupe lance ce qui manque, en priorité basse, maintenant ou cette nuit', () => {
	const now = new Date('2026-12-31T15:00:00Z')
	const { launch } = parseGroupLaunch(form({ kind: ['grid', 'stems'], redo: '1', priority: '2', run_at: '2027-01-01T01:00:00Z' }), now)
	assert.deepEqual([launch.kinds, launch.redo, launch.priority], [['grid', 'stems'], false, 0])
	for (const wrong of [{ kind: 'chords' }, { kind: ['grid', 'tempo'] }, { level: 'groups' }, { run_at: '2027-01-03T01:00:00Z' }])
		assert.ok('error' in parseGroupLaunch(form(wrong), now), JSON.stringify(wrong))
})

test('la nuit prochaine, avant ou après 2 h', () => {
	assert.deepEqual(nextNight(new Date(2026, 11, 31, 15)), new Date(2027, 0, 1, 2))
	assert.deepEqual(nextNight(new Date(2027, 0, 1, 1)), new Date(2027, 0, 1, 2))
})

test('le temps restant suit le rythme tenu, et se dit en gros', () => {
	assert.equal(remainingSeconds({ total: 340, done: 2, spent_s: 16 }), null)
	assert.equal(remainingSeconds({ total: 340, done: 40, spent_s: 320 }), 2400)
	assert.equal(remainingSeconds({ total: 340, done: 340, spent_s: 2720 }), null)
	assert.deepEqual([20, 200, 2400, 3580, 3900].map(roughDuration), ['environ une minute', 'environ 4 min', 'environ 40 min', 'environ 1 h', 'environ 1 h 05'])
})
