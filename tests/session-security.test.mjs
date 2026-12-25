import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AttemptLimiter, formatWait } from '../src/lib/server/attempt-limiter.ts'
import {
	createSessionToken, hashPassword, readSessionToken, sessionMatchesPassword,
	SESSION_MAX_AGE_S, signCookie, verifyPasswordOrDummy
} from '../src/lib/server/auth.ts'

const SECRET = 'secret-de-test-assez-long-pour-les-sessions'
const NOW = Date.UTC(2026, 11, 26)

test('une session vaut pour le mot de passe avec lequel elle a été ouverte', () => {
	const session = readSessionToken(createSessionToken(7, 'sel:ancien', SECRET, NOW), SECRET, NOW)
	assert.equal(session.userId, 7)
	assert.equal(sessionMatchesPassword(session, 'sel:ancien', SECRET), true)
	assert.equal(sessionMatchesPassword(session, 'sel:nouveau', SECRET), false)
})

test('une session expire au bout de 30 jours, même si le cookie est encore envoyé', () => {
	const token = createSessionToken(7, 'h', SECRET, NOW)
	assert.ok(readSessionToken(token, SECRET, NOW + (SESSION_MAX_AGE_S - 1) * 1000))
	assert.equal(readSessionToken(token, SECRET, NOW + (SESSION_MAX_AGE_S + 1) * 1000), null)
})

test('un jeton modifié, d\'un autre secret ou de l\'ancien format est refusé', () => {
	const token = createSessionToken(7, 'h', SECRET, NOW)
	assert.equal(readSessionToken(token.replace('v2:7:', 'v2:1:'), SECRET, NOW), null)
	assert.equal(readSessionToken(token, `${SECRET}x`, NOW), null)
	assert.equal(readSessionToken(signCookie('user:7', SECRET), SECRET, NOW), null)
	assert.equal(readSessionToken('', SECRET, NOW), null)
})

test('le hash du mot de passe ne se lit pas dans le jeton', async () => {
	const hash = await hashPassword('motdepasse')
	assert.equal(createSessionToken(7, hash, SECRET, NOW).includes(hash.split(':')[1].slice(0, 12)), false)
})

test('un compte inconnu ne se connecte jamais', async () => {
	assert.equal(await verifyPasswordOrDummy('motdepasse', undefined), false)
	assert.equal(await verifyPasswordOrDummy('motdepasse', await hashPassword('motdepasse')), true)
})

test('au-delà de la limite, il faut attendre la fin de la fenêtre', () => {
	const limiter = new AttemptLimiter(3, 60_000)
	for (let i = 0; i < 3; i++) {
		assert.equal(limiter.waitMs('a', 1000), 0)
		limiter.take('a', 1000)
	}
	assert.equal(limiter.waitMs('a', 11_000), 50_000)
	assert.equal(limiter.waitMs('b', 11_000), 0)
	assert.equal(limiter.waitMs('a', 61_000), 0)
})

test('un essai réussi est rendu', () => {
	const limiter = new AttemptLimiter(1, 60_000)
	limiter.take('a', 0)
	limiter.release('a')
	assert.equal(limiter.waitMs('a', 1), 0)
	assert.equal(limiter.size, 0)
})

test('le nombre de clés gardées est borné', () => {
	const limiter = new AttemptLimiter(1, 60_000, 10)
	for (let i = 0; i < 100; i++) limiter.take(`k${i}`, 0)
	assert.equal(limiter.size, 10)
	assert.ok(limiter.waitMs('k99', 1) > 0)
})

test('l\'attente s\'arrondit à la minute au-dessus', () => {
	assert.equal(formatWait(1), '1 minute')
	assert.equal(formatWait(61_000), '2 minutes')
})
