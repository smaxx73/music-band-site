import { createHash, randomBytes } from 'crypto'
import { dev } from '$app/environment'
import { LEGAL } from '$lib/legal'
import sql from './db'

// Liens envoyés par e-mail : confirmer une adresse (`verify`, account-email.ts) ou choisir un
// nouveau mot de passe (`reset`, password-reset.ts). Un seul en cours par compte et par usage,
// gardé par empreinte : la base ne permet pas de reconstituer un lien. Une invitation a la même
// forme, mais sa propre table (invitations.ts) : elle ne vise pas encore de compte.

export const newEmailToken = () => randomBytes(32).toString('base64url')

export const hashEmailToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** De quoi écarter une adresse inventée sans interroger la base. */
export const isEmailToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token)

/** Domaine des liens envoyés. Jamais celui de la requête en prod : son en-tête vient de l'extérieur. */
export const linkOrigin = (url: URL) => (dev ? url.origin : LEGAL.siteUrl)

/** Un nouveau lien ; le précédent du même usage ne vaut plus. */
export async function createEmailToken(
	userId: number,
	purpose: 'verify' | 'reset',
	email: string,
	minutes: number
): Promise<string> {
	const token = newEmailToken()
	await sql`
		INSERT INTO email_tokens (token_hash, user_id, purpose, email, expires_at)
		VALUES (${hashEmailToken(token)}, ${userId}, ${purpose}, ${email}, now() + make_interval(mins => ${minutes}))
		ON CONFLICT (user_id, purpose) DO UPDATE
			SET token_hash = EXCLUDED.token_hash, email = EXCLUDED.email,
			    expires_at = EXCLUDED.expires_at, created_at = now()
	`
	return token
}

/** Pour un lien qui n'a pas pu partir. */
export async function discardEmailToken(token: string): Promise<void> {
	await sql`DELETE FROM email_tokens WHERE token_hash = ${hashEmailToken(token)}`
}
