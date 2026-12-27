import { createHmac, timingSafeEqual, randomBytes, scrypt } from 'crypto'
import { promisify } from 'util'

const scryptAsync = promisify(scrypt)

export async function hashPassword(password: string): Promise<string> {
	const salt = randomBytes(16).toString('hex')
	const hash = (await scryptAsync(password, salt, 64)) as Buffer
	return `${salt}:${hash.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const sep = stored.indexOf(':')
	if (sep === -1) return false
	const salt = stored.slice(0, sep)
	const hash = stored.slice(sep + 1)
	const hashBuffer = Buffer.from(hash, 'hex')
	const derived = (await scryptAsync(password, salt, 64)) as Buffer
	if (hashBuffer.length !== derived.length) return false
	return timingSafeEqual(hashBuffer, derived)
}

export function signCookie(value: string, secret: string): string {
	const sig = createHmac('sha256', secret).update(value).digest('base64url')
	return `${value}.${sig}`
}

export function verifyCookie(signed: string, secret: string): string | null {
	const lastDot = signed.lastIndexOf('.')
	if (lastDot === -1) return null

	const value = signed.slice(0, lastDot)
	const sig = signed.slice(lastDot + 1)

	if (!value) return null

	const expected = createHmac('sha256', secret).update(value).digest('base64url')

	try {
		const a = Buffer.from(sig)
		const b = Buffer.from(expected)
		if (a.length !== b.length) return null
		if (!timingSafeEqual(a, b)) return null
	} catch {
		return null
	}

	return value
}

export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30 // 30 jours

/** Empreinte du mot de passe enregistré : elle change avec lui, et ne le révèle pas. */
function passwordStamp(passwordHash: string, secret: string): string {
	return createHmac('sha256', secret).update(`session-password:${passwordHash}`).digest('base64url')
}

/**
 * Jeton de session : compte, date d'émission, empreinte du mot de passe. Changer le mot de
 * passe annule donc toutes les sessions ouvertes, sans les tenir en base, et un cookie copié
 * cesse de valoir au bout de 30 jours, quoi qu'en dise le navigateur.
 */
export function createSessionToken(userId: number, passwordHash: string, secret: string, now = Date.now()): string {
	return signCookie(`v2:${userId}:${Math.floor(now / 1000)}:${passwordStamp(passwordHash, secret)}`, secret)
}

export type SessionToken = { userId: number; stamp: string }

/** NULL : signature fausse, ancien format, ou jeton expiré. */
export function readSessionToken(token: string, secret: string, now = Date.now()): SessionToken | null {
	const match = verifyCookie(token, secret)?.match(/^v2:(\d+):(\d+):([\w-]+)$/)
	if (!match) return null
	const ageS = now / 1000 - Number(match[2])
	if (ageS > SESSION_MAX_AGE_S) return null
	return { userId: Number(match[1]), stamp: match[3] }
}

/** Le mot de passe du compte est-il encore celui de l'ouverture de la session ? */
export function sessionMatchesPassword(session: SessionToken, passwordHash: string, secret: string): boolean {
	const given = Buffer.from(session.stamp)
	const expected = Buffer.from(passwordStamp(passwordHash, secret))
	return given.length === expected.length && timingSafeEqual(given, expected)
}

/** Durée du mode admin. Fixe, et non prolongée à chaque page : il doit s'éteindre de lui-même. */
export const ADMIN_MODE_MAX_AGE_S = 60 * 30

/**
 * Ce à quoi tient le mode admin : la session qui l'a ouvert et la clé des codes. Un cookie
 * copié seul ne sert donc à rien, et se déconnecter ou refaire sa clé éteint le mode.
 */
export type AdminModeBinding = { userId: number; sessionToken: string; factor: string }

function adminModeStamp({ sessionToken, factor }: AdminModeBinding, secret: string): string {
	return createHmac('sha256', secret).update(`admin-mode:${sessionToken}:${factor}`).digest('base64url')
}

export function createAdminModeToken(binding: AdminModeBinding, secret: string, now = Date.now()): string {
	const expiresAt = Math.floor(now / 1000) + ADMIN_MODE_MAX_AGE_S
	return signCookie(`admin1:${binding.userId}:${expiresAt}:${adminModeStamp(binding, secret)}`, secret)
}

/** Fin du mode admin (ms), ou NULL : jeton faux, expiré, ou d'une autre session. */
export function readAdminModeToken(token: string, binding: AdminModeBinding, secret: string, now = Date.now()): number | null {
	const match = verifyCookie(token, secret)?.match(/^admin1:(\d+):(\d+):([\w-]+)$/)
	if (!match || Number(match[1]) !== binding.userId) return null
	const expiresAt = Number(match[2]) * 1000
	if (expiresAt <= now) return null
	const given = Buffer.from(match[3])
	const expected = Buffer.from(adminModeStamp(binding, secret))
	return given.length === expected.length && timingSafeEqual(given, expected) ? expiresAt : null
}

// Un compte inconnu coûte le même calcul qu'un mauvais mot de passe : sans cela, le temps de
// réponse dirait quels pseudos existent.
const UNKNOWN_ACCOUNT_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`

export function verifyPasswordOrDummy(password: string, stored: string | undefined): Promise<boolean> {
	return verifyPassword(password, stored ?? UNKNOWN_ACCOUNT_HASH)
}
