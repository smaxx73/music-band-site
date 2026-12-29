import test from 'node:test'
import assert from 'node:assert/strict'
import {
	measuredRange, parseSongTempo, songTempoLabel, takeTempoLabel, tempoChoices, tempoGap
} from '../src/lib/tempo.ts'

const parsed = (...a) => {
	const r = parseSongTempo(...a)
	return r.ok ? [r.tempo.tempo_kind, r.tempo.tempo_bpm, r.tempo.tempo_count] : r.error
}
const steady = (bpm, also = []) => ({ kind: 'steady', bpm, low: bpm - 2, high: bpm + 2, also })
const none = { tempo_kind: null, tempo_bpm: null, tempo_count: null }

test('la fiche : les quatre cas, et rien qui ne concerne un autre', () => {
	assert.deepEqual(parsed('', '96', '3'), [null, null, null])
	assert.deepEqual(parsed(null, null, null), [null, null, null])
	assert.deepEqual(parsed('fixed', ' 96 ', '3'), ['fixed', 96, null])
	assert.deepEqual(parsed('multiple', '', '3'), ['multiple', null, 3])
	assert.deepEqual(parsed('multiple', 96, 2), ['multiple', 96, 2])
	assert.deepEqual(parsed('variable', '96', '3'), ['variable', null, null])
})

test('la fiche : ce qui manque ou déborde est refusé', () => {
	for (const args of [['fixed', '', ''], ['fixed', '19', ''], ['fixed', '96.5', ''], ['fixed', '301', ''],
		['multiple', '96', ''], ['multiple', '', '1'], ['multiple', '', '10'], ['multiple', 'vite', '2'], ['autre', '96', '']])
		assert.equal(typeof parsed(...args), 'string', args.join())
})

test('une page ouverte avant cette version envoie un tempo seul', () => {
	assert.deepEqual(parsed(undefined, '96', undefined), ['fixed', 96, null])
	assert.deepEqual(parsed(undefined, '', undefined), [null, null, null])
})

test('libellés', () => {
	assert.equal(songTempoLabel(none), null)
	assert.equal(songTempoLabel({ ...none, tempo_kind: 'fixed', tempo_bpm: 96 }), '96 BPM')
	assert.equal(songTempoLabel({ tempo_kind: 'multiple', tempo_bpm: 96, tempo_count: 3 }), '3 tempi')
	assert.equal(songTempoLabel({ ...none, tempo_kind: 'variable' }), 'Tempo variable')
	assert.equal(takeTempoLabel(null), null)
	assert.equal(takeTempoLabel({ kind: 'unknown' }), null)
	assert.equal(takeTempoLabel(steady(96.4)), '96 BPM')
	assert.equal(takeTempoLabel({ ...steady(97), kind: 'multiple', tempi: [97, 112, 131], sections: [] }), '3 tempi')
})

test('écart à la fiche, seulement entre deux tempos uniques', () => {
	const sheet = { ...none, tempo_kind: 'fixed', tempo_bpm: 96 }
	assert.equal(tempoGap(steady(99.2), sheet), '3 BPM plus vite')
	assert.equal(tempoGap(steady(94), sheet), '2 BPM plus lentement')
	assert.equal(tempoGap(steady(96.3), sheet), 'au tempo de la fiche')
	assert.equal(tempoGap(steady(96), none), null)
	assert.equal(tempoGap({ kind: 'unknown' }, sheet), null)
})

test('tempos proposés : le mesuré, puis la même pulsation comptée autrement', () => {
	assert.deepEqual(tempoChoices(steady(168.2, [84.1])), [168, 84])
	assert.deepEqual(tempoChoices(steady(74, [148, 111])), [74, 148, 111])
	assert.deepEqual(tempoChoices(steady(96)), [96, 48, 192])
	assert.deepEqual(tempoChoices({ kind: 'unknown' }), [])
})

test('ce que mesurent les prises d’un morceau', () => {
	assert.equal(measuredRange([{ tempo_analysis: null }, { tempo_analysis: { kind: 'unknown' } }]), null)
	assert.deepEqual(measuredRange([{ tempo_analysis: steady(97.6) }, { tempo_analysis: steady(101) }, {}]), { count: 2, low: 98, high: 101 })
})
