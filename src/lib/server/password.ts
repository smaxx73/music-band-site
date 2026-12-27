import { LEGAL } from '$lib/legal'
import { AttemptLimiter, formatWait } from './attempt-limiter'
import { hashPassword, verifyPassword } from './auth'
import sql from './db'
import { passwordChangedEmail } from './email-templates'
import { canSendMail, sendMailQuietly } from './mailer'

// Une session laissée ouverte ne doit pas servir à deviner le mot de passe du compte.
const attempts = new AttemptLimiter(10, 15 * 60 * 1000)

/** Redemande son mot de passe au membre connecté, avant un geste qui touche à l'accès au compte. */
export async function checkCurrentPassword(
	userId: number,
	password: string | null
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
	if (!password) return { ok: false, status: 400, error: 'Mot de passe actuel requis.' }
	const key = String(userId)
	const wait = attempts.waitMs(key)
	if (wait > 0) return { ok: false, status: 429, error: `Trop d'essais. Réessaie dans ${formatWait(wait)}.` }
	attempts.take(key)

	const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${userId}`
	if (!row || !(await verifyPassword(password, row.password_hash)))
		return { ok: false, status: 400, error: 'Mot de passe actuel incorrect.' }
	attempts.clear(key)
	return { ok: true }
}

/**
 * Remplace le mot de passe d'un compte et rend son empreinte, ou `null` si le compte n'existe
 * plus. Toutes ses sessions tombent (voir `createSessionToken`), et les liens envoyés par e-mail
 * avec : celui qui connaissait l'ancien mot de passe ne garde aucune porte ouverte. Le compte en
 * est prévenu à son adresse, d'où que vienne le changement.
 *
 * `resetTokenHash` : le lien « mot de passe oublié » qui autorise ce changement. Il est consommé
 * dans la même transaction, et `null` est rendu s'il ne vaut plus.
 */
export async function setPassword(userId: number, password: string, resetTokenHash?: string): Promise<string | null> {
	const hash = await hashPassword(password)
	const user = await sql.begin(async (tx) => {
		if (resetTokenHash) {
			const [link] = await tx`
				DELETE FROM email_tokens
				WHERE token_hash = ${resetTokenHash} AND user_id = ${userId} AND purpose = 'reset' AND expires_at > now()
				RETURNING user_id
			`
			if (!link) return null
		}
		const [row] = await tx<{ nickname: string; email: string | null }[]>`
			UPDATE users SET password_hash = ${hash} WHERE id = ${userId} RETURNING nickname, email
		`
		await tx`DELETE FROM email_tokens WHERE user_id = ${userId}`
		return row ?? null
	})
	if (!user) return null
	if (user.email && canSendMail()) sendMailQuietly(user.email, passwordChangedEmail(user.nickname, LEGAL.publisher.email))
	return hash
}
