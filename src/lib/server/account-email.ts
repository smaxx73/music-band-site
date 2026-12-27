import { createHash, randomBytes } from 'crypto'
import { dev } from '$app/environment'
import { parseEmailAddress } from '$lib/email-address'
import { LEGAL } from '$lib/legal'
import { AttemptLimiter, formatWait } from './attempt-limiter'
import sql from './db'
import { addressChangedEmail, addressTakenEmail, verifyAddressEmail } from './email-templates'
import { canSendMail, mailErrorLabel, sendMail, sendMailQuietly } from './mailer'

// Adresse e-mail d'un compte. `users.email` ne porte qu'une adresse vérifiée : saisie, elle
// attend dans `email_tokens` que son lien soit ouvert, par le compte qui l'a demandé.

const VERIFY_HOURS = 24
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

// Chaque envoi part vers une adresse que rien ne prouve encore : pas de quoi en harceler une.
const sends = new AttemptLimiter(5, 60 * 60 * 1000)

export type EmailResult = { ok: true } | { ok: false; status: number; error: string }
const fail = (status: number, error: string): EmailResult => ({ ok: false, status, error })

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Domaine des liens envoyés. Jamais celui de la requête en prod : son en-tête vient de l'extérieur. */
const linkOrigin = (url: URL) => (dev ? url.origin : LEGAL.siteUrl)

type Account = { id: number; nickname: string; email: string | null }

export type PendingEmail = { email: string; expires_at: Date }

/** L'adresse saisie qui attend sa confirmation, s'il y en a une. */
export async function pendingEmail(userId: number): Promise<PendingEmail | null> {
	const [row] = await sql<PendingEmail[]>`
		SELECT email, expires_at FROM email_tokens
		WHERE user_id = ${userId} AND purpose = 'verify' AND expires_at > now()
	`
	return row ?? null
}

/**
 * Envoie le lien de confirmation. L'appelant a déjà vérifié le mot de passe. Une adresse reliée
 * à un autre compte donne la même réponse, et c'est elle qu'on prévient : l'écran ne doit pas
 * servir à savoir qui a un compte.
 */
export async function requestEmail(user: Account, raw: unknown, url: URL): Promise<EmailResult> {
	const email = parseEmailAddress(raw)
	if (!email) return fail(400, "Cette adresse e-mail n'est pas valide.")
	if (email.toLowerCase() === user.email?.toLowerCase()) return fail(400, "C'est déjà l'adresse de ton compte.")
	if (!canSendMail()) return fail(503, "L'envoi d'e-mails n'est pas encore configuré.")

	const key = String(user.id)
	const wait = sends.waitMs(key)
	if (wait > 0) return fail(429, `Trop d'envois. Réessaie dans ${formatWait(wait)}.`)
	sends.take(key)

	const token = randomBytes(32).toString('base64url')
	const tokenHash = hashToken(token)
	await sql`
		INSERT INTO email_tokens (token_hash, user_id, purpose, email, expires_at)
		VALUES (${tokenHash}, ${user.id}, 'verify', ${email}, now() + make_interval(hours => ${VERIFY_HOURS}))
		ON CONFLICT (user_id, purpose) DO UPDATE
			SET token_hash = EXCLUDED.token_hash, email = EXCLUDED.email,
			    expires_at = EXCLUDED.expires_at, created_at = now()
	`
	const [owner] = await sql<{ nickname: string }[]>`
		SELECT nickname FROM users WHERE lower(email) = lower(${email}) AND id <> ${user.id}
	`
	try {
		await sendMail(
			email,
			owner
				? addressTakenEmail(owner.nickname)
				: verifyAddressEmail(user.nickname, `${linkOrigin(url)}/verifier-email/${token}`)
		)
	} catch (err) {
		console.error('[mail]', mailErrorLabel(err))
		await sql`DELETE FROM email_tokens WHERE token_hash = ${tokenHash}`
		return fail(502, "L'e-mail n'a pas pu partir. Vérifie l'adresse, puis réessaie dans quelques minutes.")
	}
	return { ok: true }
}

/** Un nouveau lien vers l'adresse en attente ; le précédent ne vaut plus. */
export async function resendEmail(user: Account, url: URL): Promise<EmailResult> {
	const pending = await pendingEmail(user.id)
	if (!pending) return fail(404, 'Aucune adresse en attente. Saisis-la de nouveau.')
	return requestEmail(user, pending.email, url)
}

export async function cancelPendingEmail(userId: number): Promise<void> {
	await sql`DELETE FROM email_tokens WHERE user_id = ${userId} AND purpose = 'verify'`
}

/**
 * L'adresse que ce lien confirmerait pour ce compte. Un lien demandé depuis un autre compte n'en
 * dit pas l'adresse : on a pu le recevoir par erreur.
 */
export async function readVerification(
	token: string,
	userId: number
): Promise<{ state: 'valid'; email: string } | { state: 'other' | 'invalid' }> {
	if (!TOKEN_PATTERN.test(token)) return { state: 'invalid' }
	const [row] = await sql<{ user_id: number; email: string }[]>`
		SELECT user_id, email FROM email_tokens
		WHERE token_hash = ${hashToken(token)} AND purpose = 'verify' AND expires_at > now()
	`
	if (!row) return { state: 'invalid' }
	return row.user_id === userId ? { state: 'valid', email: row.email } : { state: 'other' }
}

/** Le lien sert une fois, et seulement au compte connecté qui l'a demandé. */
export async function confirmEmail(token: string, userId: number): Promise<EmailResult> {
	let change: { nickname: string; previous: string | null; email: string } | null
	try {
		change = await sql.begin(async (tx) => {
			const [link] = await tx<{ email: string }[]>`
				DELETE FROM email_tokens
				WHERE token_hash = ${hashToken(token)} AND user_id = ${userId} AND purpose = 'verify' AND expires_at > now()
				RETURNING email
			`
			if (!link) return null
			const [account] = await tx<{ nickname: string; email: string | null }[]>`
				SELECT nickname, email FROM users WHERE id = ${userId} FOR UPDATE
			`
			await tx`UPDATE users SET email = ${link.email} WHERE id = ${userId}`
			// Un lien parti vers l'ancienne adresse ne doit plus rien ouvrir.
			await tx`DELETE FROM email_tokens WHERE user_id = ${userId}`
			return { nickname: account.nickname, previous: account.email, email: link.email }
		})
	} catch (err) {
		if ((err as { code?: string }).code === '23505') return fail(409, 'Cette adresse est déjà reliée à un autre compte.')
		throw err
	}
	if (!change) return fail(404, "Ce lien n'est plus valable.")
	notifyPrevious(change.nickname, change.previous, change.email)
	return { ok: true }
}

/** L'appelant a déjà vérifié le mot de passe. */
export async function removeEmail(user: Account): Promise<void> {
	await sql.begin(async (tx) => {
		await tx`UPDATE users SET email = NULL WHERE id = ${user.id}`
		await tx`DELETE FROM email_tokens WHERE user_id = ${user.id}`
	})
	notifyPrevious(user.nickname, user.email, null)
}

function notifyPrevious(nickname: string, previous: string | null, next: string | null) {
	if (!previous || previous.toLowerCase() === next?.toLowerCase() || !canSendMail()) return
	sendMailQuietly(previous, addressChangedEmail(nickname, LEGAL.publisher.email))
}
