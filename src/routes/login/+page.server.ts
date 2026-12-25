import type { Actions, PageServerLoad } from './$types'
import { fail, redirect } from '@sveltejs/kit'
import { AttemptLimiter, formatWait } from '$lib/server/attempt-limiter'
import { verifyPasswordOrDummy } from '$lib/server/auth'
import sql from '$lib/server/db'
import { setSessionCookie } from '$lib/server/session'
import { safeRedirectTarget } from '$lib/redirect'

const WINDOW_MS = 15 * 60 * 1000
// Par adresse ET pseudo : quelqu'un qui s'acharne sur un compte n'en ferme pas la porte à son
// propriétaire, qui se connecte d'ailleurs.
const perAccount = new AttemptLimiter(10, WINDOW_MS)
// Par adresse seule, plus large : tout un groupe peut partager celle du local.
const perAddress = new AttemptLimiter(50, WINDOW_MS)

function clientAddress(getClientAddress: () => string): string {
	try {
		return getClientAddress()
	} catch {
		// En-tête du proxy absent : requête faite sans passer par Caddy.
		return 'inconnue'
	}
}

export const load: PageServerLoad = ({ locals, url }) => {
	// Déjà connecté : la destination du lien vaut toujours, on n'a fait que passer ici.
	if (locals.user) redirect(302, safeRedirectTarget(url.searchParams.get('redirectTo')) ?? '/')
}

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const data = await request.formData()
		const nickname = (data.get('nickname') as string | null)?.trim()
		const password = data.get('password') as string | null

		if (!nickname || !password) {
			return fail(400, { error: 'Champs manquants.' })
		}

		const address = clientAddress(getClientAddress)
		const account = `${address} ${nickname.slice(0, 50).toLowerCase()}`
		const wait = Math.max(perAccount.waitMs(account), perAddress.waitMs(address))
		if (wait > 0) {
			return fail(429, { error: `Trop d'essais. Réessaie dans ${formatWait(wait)}.` })
		}
		perAccount.take(account)
		perAddress.take(address)

		const [user] = await sql<{ id: number; password_hash: string }[]>`
			SELECT id, password_hash FROM users WHERE nickname = ${nickname} AND active = true
		`

		const valid = await verifyPasswordOrDummy(password, user?.password_hash)
		if (!user || !valid) {
			return fail(401, { error: 'Identifiants incorrects.' })
		}

		perAccount.clear(account)
		perAddress.release(address)
		setSessionCookie(cookies, user.id, user.password_hash)

		// Le formulaire poste sur l'URL courante : `?redirectTo=` a traversé la saisie.
		redirect(302, safeRedirectTarget(url.searchParams.get('redirectTo')) ?? '/')
	}
}
