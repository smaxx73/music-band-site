import test from 'node:test'
import assert from 'node:assert/strict'
import {
	CHUNK_S, FADE_S, FRAME_BYTES, STEM_RATE, STEMS, absentLabel, chunkAt, chunkCount, chunkRange, defaultMix, gainsOf, isStem, isUntouched, stemLabel, stemsDuration
} from '../src/lib/stems.ts'

const bytes = 1000 * FRAME_BYTES // 24 s
const with_ = (changes) => Object.fromEntries(STEMS.map((stem) => [stem, { ...defaultMix()[stem], ...changes[stem] }]))

test('rien de changé : la prise elle-même', () => {
	assert.equal(isUntouched(defaultMix()), true)
	assert.equal(isUntouched(with_({ bass: { level: 0.5 } })), false)
	assert.equal(isUntouched(with_({ bass: { muted: true } })), false)
	// Toutes isolées, c'est encore tout le monde.
	assert.equal(isUntouched(with_(Object.fromEntries(STEMS.map((stem) => [stem, { solo: true }])))), true)
})

test('couper, isoler', () => {
	assert.deepEqual(gainsOf(with_({ vocals: { muted: true }, bass: { level: 1.5 } })), { vocals: 0, drums: 1, bass: 1.5, other: 1 })
	assert.deepEqual(gainsOf(with_({ bass: { solo: true }, drums: { solo: true, level: 0.4 } })), { vocals: 0, drums: 0.4, bass: 1, other: 0 })
	// Coupée l'emporte sur isolée.
	assert.deepEqual(gainsOf(with_({ bass: { solo: true, muted: true } })), { vocals: 0, drums: 0, bass: 0, other: 0 })
})

test('une piste absente suit les autres instruments', () => {
	const absent = ['drums', 'bass']
	assert.deepEqual(gainsOf(with_({ other: { muted: true } }), absent), { vocals: 1, drums: 0, bass: 0, other: 0 })
	assert.deepEqual(gainsOf(with_({ other: { solo: true, level: 1.2 } }), absent), { vocals: 0, drums: 1.2, bass: 1.2, other: 1.2 })
	assert.deepEqual(gainsOf(with_({ vocals: { solo: true } }), absent), { vocals: 1, drums: 0, bass: 0, other: 0 })
	// Les deux pistes qu'on voit, isolées ensemble : c'est la prise entière.
	assert.equal(isUntouched(with_({ vocals: { solo: true }, other: { solo: true } }), absent), true)
	// Sans autres instruments, les restes vont à la première piste qui porte quelque chose.
	assert.deepEqual(gainsOf(with_({ vocals: { level: 0.5 } }), ['bass', 'other']), { vocals: 0.5, drums: 1, bass: 0.5, other: 0.5 })
})

test('ce que l’écran dit des pistes absentes', () => {
	assert.equal(absentLabel([]), '')
	assert.equal(absentLabel(['drums']), 'Pas de batterie dans cette prise.')
	assert.equal(absentLabel(['bass', 'drums']), 'Pas de batterie ni de basse dans cette prise.')
	assert.equal(stemLabel('other', ['drums', 'bass']), 'Instruments')
	assert.equal(stemLabel('other', ['drums']), 'Autres instruments')
})

test('les morceaux couvrent tout le fichier, fondus compris', () => {
	assert.equal(stemsDuration(bytes), 24)
	assert.equal(chunkCount(bytes), 3)
	for (let i = 0; i < 3; i++) {
		const { from, to, startsAt } = chunkRange(i, bytes)
		assert.equal(from % FRAME_BYTES, 0)
		assert.equal((to + 1) % FRAME_BYTES, 0)
		assert.ok(to < bytes)
		// Deux trames pour la mise en route du décodeur, avant le début du fondu.
		if (i) assert.ok(i * CHUNK_S - FADE_S / 2 - startsAt >= (2 * 1152) / STEM_RATE)
		const end = startsAt + ((to + 1 - from) / FRAME_BYTES) * 1152 / STEM_RATE
		if (i < 2) assert.ok(end >= (i + 1) * CHUNK_S + FADE_S / 2)
	}
	assert.equal(chunkRange(2, bytes).to, bytes - 1)
})

test('morceau d’un instant, bornes comprises', () => {
	assert.equal(chunkAt(0, bytes), 0)
	assert.equal(chunkAt(CHUNK_S + 0.01, bytes), 1)
	assert.equal(chunkAt(500, bytes), 2)
	assert.equal(chunkAt(-1, bytes), 0)
})

test('noms de pistes', () => {
	assert.equal(isStem('bass'), true)
	assert.equal(isStem('../1'), false)
})
