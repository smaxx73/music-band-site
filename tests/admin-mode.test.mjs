import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	fromBase32, matchTotp, newRecoveryCode, newTotpSecret, normalizeRecoveryCode, toBase32, totpCode, totpStep
} from '../src/lib/server/totp.ts'
import {
	ADMIN_MODE_MAX_AGE_S, createAdminModeToken, createSessionToken, readAdminModeToken, readSessionToken
} from '../src/lib/server/auth.ts'

const SECRET = 'secret-de-test-assez-long-pour-les-sessions'
const NOW = Date.UTC(2026, 11, 27)
const BINDING = { userId: 7, sessionToken: 'session-a', factor: 'cle-scellee' }

test('les codes sont ceux de la RFC 6238 (SHA-1, six derniers chiffres)', () => {
	const secret = toBase32(Buffer.from('12345678901234567890'))
	assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
	for (const [seconds, code] of [
		[59, '287082'], [1111111109, '081804'], [1111111111, '050471'],
		[1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']
	]) assert.equal(totpCode(secret, totpStep(seconds * 1000)), code)
})

test('la clé fait l\'aller-retour en base32', () => {
	const secret = newTotpSecret()
	assert.match(secret, /^[A-Z2-7]{32}$/)
	assert.equal(toBase32(fromBase32(secret)), secret)
})

test('une période de part et d\'autre est admise, pas deux', () => {
	const secret = newTotpSecret()
	const step = totpStep(NOW)
	for (const near of [step - 1, step, step + 1]) assert.equal(matchTotp(secret, totpCode(secret, near), NOW), near)
	for (const far of [step - 2, step + 2]) assert.equal(matchTotp(secret, totpCode(secret, far), NOW), null)
	for (const bad of ['', '12345', '1234567', 'abcdef']) assert.equal(matchTotp(secret, bad, NOW), null)
})

test('un code de secours se relit sans casse, espace ni tiret', () => {
	const code = newRecoveryCode()
	assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
	const plain = code.replaceAll('-', '')
	assert.equal(normalizeRecoveryCode(` ${code.toLowerCase().replaceAll('-', ' ')} `), plain)
	assert.equal(normalizeRecoveryCode('123456'), null)
	assert.equal(normalizeRecoveryCode(plain.slice(1)), null)
})

test('le mode admin s\'éteint au bout de 30 minutes', () => {
	const token = createAdminModeToken(BINDING, SECRET, NOW)
	assert.equal(readAdminModeToken(token, BINDING, SECRET, NOW), NOW + ADMIN_MODE_MAX_AGE_S * 1000)
	assert.equal(readAdminModeToken(token, BINDING, SECRET, NOW + ADMIN_MODE_MAX_AGE_S * 1000), null)
})

test('il ne vaut que pour son compte, sa session et sa clé', () => {
	const token = createAdminModeToken(BINDING, SECRET, NOW)
	assert.equal(readAdminModeToken(token, { ...BINDING, userId: 8 }, SECRET, NOW), null)
	assert.equal(readAdminModeToken(token, { ...BINDING, sessionToken: 'session-b' }, SECRET, NOW), null)
	assert.equal(readAdminModeToken(token, { ...BINDING, factor: 'autre' }, SECRET, NOW), null)
	assert.equal(readAdminModeToken(token, BINDING, `${SECRET}x`, NOW), null)
})

test('un cookie de session ne passe pas pour un mode admin, ni l\'inverse', () => {
	assert.equal(readAdminModeToken(createSessionToken(7, 'h', SECRET, NOW), BINDING, SECRET, NOW), null)
	assert.equal(readSessionToken(createAdminModeToken(BINDING, SECRET, NOW), SECRET, NOW), null)
})
