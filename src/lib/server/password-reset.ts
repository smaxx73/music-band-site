import { newPasswordError } from '$lib/password'
import { AttemptLimiter, formatWait } from './attempt-limiter'
import sql from './db'
import { createEmailToken, discardEmailToken, hashEmailToken, isEmailToken, linkOrigin } from './email-tokens'
import { resetPasswordEmail } from './email-templates'
import { canSendMail, mailErrorLabel, sendMail } from './mailer'
import { setPassword } from './password'

// « Mot de passe oublié ? » : un lien envoyé à l'adresse vérifiée du compte, qui permet d'en
// choisir un nouveau. Sans adresse vérifiée, seul un admin peut rendre l'accès.

export const RESET_MINUTES = 30
const HOUR_MS = 60 * 60 * 1000

// Par visiteur : se dit à l'écran, puisque ça ne dépend pas du compte demandé.
const perVisitor = new AttemptLimiter(10, HOUR_MS)
// Par compte : une boîte ne se remplit pas à la demande d'un inconnu. Jamais dit au visiteur.
const perAccount = new AttemptLimiter(5, HOUR_MS)

type Failure = { ok: false; status: number; error: string }
const fail = (status: number, error: string): Failure => ({ ok: false, status, error })

type Account = { id: number; nickname: string; email: string }

/**
 * Demande faite sans être connecté. La réponse est la même que le compte existe ou non, et
 * part AVANT la recherche : attendre l'envoi dirait, par sa durée, qui a un compte. Un échec
 * d'envoi ne se lit donc que dans les journaux.
 */
export function requestReset(identifier: unknown, visitor: string, url: URL): { ok: true } | Failure {
	const wanted = typeof identifier === 'string' ? identifier.trim() : ''
	if (!wanted || wanted.length > 254) return fail(400, 'Saisis ton pseudo ou ton adresse e-mail.')
	if (!canSendMail()) return fail(503, "L'envoi d'e-mails n'est pas encore configuré.")

	const wait = perVisitor.waitMs(visitor)
	if (wait > 0) return fail(429, `Trop de demandes. Réessaie dans ${formatWait(wait)}.`)
	perVisitor.take(visitor)

	findAccount(wanted)
		.then((account) => account && sendReset(account, url))
		.catch((err) => console.error('[mail]', mailErrorLabel(err)))
	return { ok: true }
}

/**
 * L'adresse passe avant le pseudo : un membre choisit le sien, et pourrait prendre l'adresse
 * d'un autre. Casse ignorée, un téléphone mettant volontiers une majuscule.
 */
async function findAccount(wanted: string): Promise<Account | null> {
	const [account] = await sql<Account[]>`
		SELECT id, nickname, email FROM users
		WHERE active AND email IS NOT NULL
		  AND (lower(email) = lower(${wanted}) OR lower(nickname) = lower(${wanted}))
		ORDER BY lower(email) = lower(${wanted}) DESC, nickname = ${wanted} DESC, id
		LIMIT 1
	`
	return account ?? null
}

/** Envoyé par un admin : lui a le droit de savoir si le message est parti. */
export async function sendResetTo(userId: number, url: URL): Promise<{ ok: true } | Failure> {
	if (!canSendMail()) return fail(503, "L'envoi d'e-mails n'est pas encore configuré.")
	const [account] = await sql<Account[]>`
		SELECT id, nickname, email FROM users WHERE id = ${userId} AND active AND email IS NOT NULL
	`
	if (!account) return fail(400, "Ce compte est inactif ou n'a pas d'adresse e-mail confirmée.")
	try {
		if (!(await sendReset(account, url)))
			return fail(429, 'Trop de liens envoyés à ce compte. Réessaie dans une heure.')
	} catch (err) {
		console.error('[mail]', mailErrorLabel(err))
		return fail(502, "L'e-mail n'a pas pu partir. Réessaie dans quelques minutes.")
	}
	return { ok: true }
}

/** Faux si le compte a déjà reçu assez de liens. */
async function sendReset(account: Account, url: URL): Promise<boolean> {
	const key = String(account.id)
	if (perAccount.waitMs(key) > 0) return false
	perAccount.take(key)

	const token = await createEmailToken(account.id, 'reset', account.email, RESET_MINUTES)
	try {
		await sendMail(account.email, resetPasswordEmail(account.nickname, `${linkOrigin(url)}/reinitialiser/${token}`, RESET_MINUTES))
	} catch (err) {
		await discardEmailToken(token)
		throw err
	}
	return true
}

/** Le compte que ce lien rouvre, ou `null`. Le lire n'use pas le lien. */
export async function readReset(token: string): Promise<{ id: number; nickname: string } | null> {
	if (!isEmailToken(token)) return null
	const [account] = await sql<{ id: number; nickname: string }[]>`
		SELECT u.id, u.nickname FROM email_tokens t
		JOIN users u ON u.id = t.user_id
		WHERE t.token_hash = ${hashEmailToken(token)} AND t.purpose = 'reset' AND t.expires_at > now() AND u.active
	`
	return account ?? null
}

/** Le lien ne sert qu'une fois ; un mot de passe refusé ne l'use pas. */
export async function resetPassword(
	token: string,
	password: string | null,
	confirmation: string | null
): Promise<{ ok: true; nickname: string } | Failure> {
	const account = await readReset(token)
	if (!account) return fail(404, "Ce lien n'est plus valable.")
	const invalid = newPasswordError(password)
	if (!password || invalid) return fail(400, invalid ?? 'Mot de passe requis.')
	if (password !== confirmation) return fail(400, 'Les deux mots de passe ne correspondent pas.')
	if (!(await setPassword(account.id, password, hashEmailToken(token)))) return fail(404, "Ce lien n'est plus valable.")
	return { ok: true, nickname: account.nickname }
}
