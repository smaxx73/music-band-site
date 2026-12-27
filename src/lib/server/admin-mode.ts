import { createHmac } from 'crypto'
import type { Cookies } from '@sveltejs/kit'
import sql from './db'
import { AttemptLimiter, formatWait } from './attempt-limiter'
import { ADMIN_MODE_MAX_AGE_S, createAdminModeToken, readAdminModeToken, verifyPassword } from './auth'
import { authSecret } from './config'
import { qrCode, type QrCode } from './qr'
import { sealer } from './seal'
import { matchTotp, newRecoveryCode, newTotpSecret, normalizeRecoveryCode, totpUri } from './totp'

// Mode admin : un admin global est un membre comme un autre tant qu'il ne l'a pas activé par
// un code à 6 chiffres. `hooks.server.ts` pose le rôle effectif dans `locals.user.role`, que
// lisent toutes les décisions de droit ; le rôle du compte est dans `granted_role`.

const COOKIE = 'band_admin'
const RECOVERY_CODES = 10
/** Le temps de relier son application, mot de passe déjà vérifié. */
const ENROLMENT_MS = 15 * 60 * 1000

const factorSeal = sealer('bandstash:admin-second-factor')
const enrolmentSeal = sealer('bandstash:admin-enrolment')

// Six chiffres se devinent : peu d'essais, et par compte, d'où qu'ils viennent.
const codeAttempts = new AttemptLimiter(5, 30 * 60 * 1000)
const passwordAttempts = new AttemptLimiter(5, 30 * 60 * 1000)

/** De quoi relier une application : la clé, à scanner, à ouvrir ou à recopier. */
type Enrolment = { secret: string; uri: string; qr: QrCode; enrolment: string }

function enrolmentView(secret: string, nickname: string, enrolment: string): Enrolment {
	const uri = totpUri(secret, nickname)
	return { secret, uri, qr: qrCode(uri), enrolment }
}

export type AdminModeResult<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string }

const fail = (status: number, error: string) => ({ ok: false as const, status, error })
const tooMany = (waitMs: number) => fail(429, `Trop d'essais. Réessaie dans ${formatWait(waitMs)}.`)

/** Clé des codes de secours : la base seule ne permet pas de les retrouver par essais. */
function hashRecoveryCode(code: string): string {
	return createHmac('sha256', authSecret()).update(`admin-recovery:${code}`).digest('hex')
}

type Factor = { secret_sealed: string; recovery_left: number }

async function readFactor(userId: number): Promise<Factor | null> {
	const [row] = await sql<Factor[]>`
		SELECT secret_sealed, cardinality(recovery_hashes) AS recovery_left
		FROM admin_second_factors WHERE user_id = ${userId}
	`
	return row ?? null
}

/** Fin du mode admin (ms) si cette session l'a activé, sinon `null`. Sans cookie, aucune requête. */
export async function adminModeUntil(cookies: Cookies, userId: number): Promise<number | null> {
	const token = cookies.get(COOKIE)
	const sessionToken = cookies.get('band_session')
	if (!token || !sessionToken) return null
	const factor = await readFactor(userId)
	if (!factor) return null
	return readAdminModeToken(token, { userId, sessionToken, factor: factor.secret_sealed }, authSecret())
}

function enterAdminMode(cookies: Cookies, userId: number, factor: string): void {
	const token = createAdminModeToken({ userId, sessionToken: cookies.get('band_session') ?? '', factor }, authSecret())
	cookies.set(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: ADMIN_MODE_MAX_AGE_S })
}

export function leaveAdminMode(cookies: Cookies): void {
	cookies.delete(COOKIE, { path: '/' })
}

/** `null` : aucune application reliée. */
export async function secondFactorStatus(userId: number): Promise<{ recoveryLeft: number } | null> {
	const factor = await readFactor(userId)
	return factor && { recoveryLeft: factor.recovery_left }
}

/**
 * Première étape pour relier une application : le mot de passe du compte, puis une clé neuve.
 * Rien n'est écrit : la clé fait l'aller-retour scellée, et n'existe qu'une fois confirmée.
 */
export async function startEnrolment(
	user: { id: number; nickname: string },
	password: string
): Promise<AdminModeResult<Enrolment>> {
	const key = String(user.id)
	const wait = passwordAttempts.waitMs(key)
	if (wait > 0) return tooMany(wait)
	passwordAttempts.take(key)

	const [account] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${user.id}`
	if (!account || !(await verifyPassword(password, account.password_hash))) return fail(400, 'Mot de passe incorrect.')
	passwordAttempts.clear(key)

	const secret = newTotpSecret()
	const enrolment = enrolmentSeal.seal(JSON.stringify({ userId: user.id, secret, expiresAt: Date.now() + ENROLMENT_MS }))
	return { ok: true, ...enrolmentView(secret, user.nickname, enrolment) }
}

/** La clé d'une étape 1 encore valable, pour la remontrer après un code refusé. */
export function readEnrolment(user: { id: number; nickname: string }, enrolment: string): Enrolment | null {
	const raw = enrolmentSeal.unseal(enrolment)
	if (!raw) return null
	const { userId, secret, expiresAt } = JSON.parse(raw) as { userId: number; secret: string; expiresAt: number }
	if (userId !== user.id || expiresAt <= Date.now()) return null
	return enrolmentView(secret, user.nickname, enrolment)
}

/**
 * Seconde étape : un premier code prouve que l'application est reliée. Rend les codes de
 * secours, qui ne se reliront plus. Remplacer une application déjà reliée demande le mode
 * admin : sans cela, un mot de passe volé suffirait à contourner le code.
 */
export async function confirmEnrolment(
	cookies: Cookies,
	userId: number,
	secret: string,
	code: string,
	adminMode: boolean
): Promise<AdminModeResult<{ recoveryCodes: string[] }>> {
	const step = matchTotp(secret, code.replace(/\s/g, ''))
	if (step === null) return fail(400, "Ce code n'est pas le bon. Vérifie la clé, et l'heure de ton téléphone.")

	const recoveryCodes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode)
	const row = {
		user_id: userId,
		secret_sealed: factorSeal.seal(secret),
		last_step: step,
		recovery_hashes: recoveryCodes.map((c) => hashRecoveryCode(normalizeRecoveryCode(c)!))
	}
	const written = await sql`
		INSERT INTO admin_second_factors ${sql(row)}
		ON CONFLICT (user_id) ${
			adminMode
				? sql`DO UPDATE SET secret_sealed = EXCLUDED.secret_sealed, last_step = EXCLUDED.last_step,
				      recovery_hashes = EXCLUDED.recovery_hashes, created_at = now()`
				: sql`DO NOTHING`
		}
		RETURNING user_id
	`
	if (!written.length) return fail(409, 'Une application est déjà reliée à ton compte.')

	enterAdminMode(cookies, userId, row.secret_sealed)
	return { ok: true, recoveryCodes }
}

/** Active le mode admin par un code de l'application, ou par un code de secours. */
export async function activateAdminMode(cookies: Cookies, userId: number, input: string): Promise<AdminModeResult> {
	const key = String(userId)
	const wait = codeAttempts.waitMs(key)
	if (wait > 0) return tooMany(wait)
	codeAttempts.take(key)

	const factor = await readFactor(userId)
	if (!factor) return fail(409, "Aucune application n'est reliée à ton compte.")

	const recovery = normalizeRecoveryCode(input)
	let accepted: boolean
	if (recovery) {
		const hash = hashRecoveryCode(recovery)
		// Retiré et vérifié d'un même geste : deux envois à la fois n'en font passer qu'un.
		const used = await sql`
			UPDATE admin_second_factors SET recovery_hashes = array_remove(recovery_hashes, ${hash})
			WHERE user_id = ${userId} AND ${hash} = ANY(recovery_hashes)
			RETURNING user_id
		`
		accepted = used.length > 0
	} else {
		const secret = factorSeal.unseal(factor.secret_sealed)
		if (!secret) return fail(500, 'La clé enregistrée est illisible : AUTH_SECRET a changé. Voir « Mode admin » dans deploy.md.')
		const step = matchTotp(secret, input.replace(/\s/g, ''))
		const used = step === null ? [] : await sql`
			UPDATE admin_second_factors SET last_step = ${step}
			WHERE user_id = ${userId} AND last_step < ${step}
			RETURNING user_id
		`
		accepted = used.length > 0
	}
	if (!accepted) {
		return fail(400, recovery
			? "Code de secours refusé : il est faux, ou il a déjà servi."
			: "Code refusé. Un code ne sert qu'une fois : attends le suivant, puis réessaie.")
	}

	codeAttempts.clear(key)
	enterAdminMode(cookies, userId, factor.secret_sealed)
	return { ok: true }
}
