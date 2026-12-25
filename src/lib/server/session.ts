import type { Cookies } from '@sveltejs/kit'
import { createSessionToken, SESSION_MAX_AGE_S } from '$lib/server/auth'
import { authSecret } from '$lib/server/config'

/**
 * Pose le cookie de session. Seul point d'écriture de `band_session` : il est lié au mot de
 * passe du compte (voir `createSessionToken`), donc à reposer quand celui-ci change.
 */
export function setSessionCookie(cookies: Cookies, userId: number, passwordHash: string): void {
	cookies.set('band_session', createSessionToken(userId, passwordHash, authSecret()), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: SESSION_MAX_AGE_S
	})
}
