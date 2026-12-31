import { classifyPending } from '$lib/server/music'
import { error, redirect, type Handle, type ServerInit } from '@sveltejs/kit'
import { building, dev } from '$app/environment'
import { readSessionToken, sessionMatchesPassword } from '$lib/server/auth'
import sql from '$lib/server/db'
import { authSecret } from '$lib/server/config'
import { setActiveGroupCookie } from '$lib/server/group-scope'
import { measurePendingRecordings } from '$lib/server/audio-enhance'
import { AVATAR_VERSION_SQL } from '$lib/server/avatars'
import { adminModeUntil } from '$lib/server/admin-mode'
import { purgeInvitations } from '$lib/server/invitations'
import { resumeAnalyses } from '$lib/server/analyses'
import { markAbsentStems, sweepStemParts } from '$lib/server/recording-stems'
import { adminModeRedirect, loginRedirect } from '$lib/redirect'
import { isAdmin } from '$lib/types'

/** Laisse le serveur démarrer et servir ses premières pages avant de mesurer. */
const BACKFILL_DELAY_MS = 60_000
const DAY_MS = 24 * 60 * 60 * 1000

export const init: ServerInit = () => {
	// Pas en dev : chaque rechargement du serveur relancerait le rattrapage.
	if (!building && !dev) setInterval(classifyPending, 30_000).unref()
	if (building || dev) return
	sweepStemParts().catch((err) => console.error('[stems] effacement', err))
	resumeAnalyses()
	setTimeout(() => {
		measurePendingRecordings().catch((err) => console.error('[enhance] mesure d’avance', err))
	}, BACKFILL_DELAY_MS).unref()
	const purge = () => purgeInvitations().catch((err) => console.error('[invitations] effacement', err))
	setTimeout(() => {
		markAbsentStems().catch((err) => console.error('[stems] pistes absentes', err))
	}, BACKFILL_DELAY_MS).unref()
	setTimeout(purge, BACKFILL_DELAY_MS).unref()
	setInterval(purge, DAY_MS).unref()
}

/**
 * En-têtes de sécurité de toute réponse de l'application. La politique de contenu (CSP) est
 * posée par SvelteKit sur les pages : voir `csp` dans svelte.config.js.
 */
function setSecurityHeaders(headers: Headers, https: boolean) {
	headers.set('X-Content-Type-Options', 'nosniff')
	headers.set('X-Frame-Options', 'DENY')
	headers.set('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()')
	// Une page dont l'adresse porte un jeton pose la sienne, `strict-origin` : jamais l'adresse,
	// l'origine seule. Pas `no-referrer` : il vaut pour tout l'onglet jusqu'au rechargement, et
	// fait envoyer les formulaires sans origine, que SvelteKit refuse (403). YouTube aussi en veut une.
	if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
	if (https) headers.set('Strict-Transport-Security', 'max-age=31536000')
}

export const handle: Handle = async ({ event, resolve }) => {
	// Valider la configuration dès la première requête, même sans cookie de session.
	const secret = authSecret()
	const signed = event.cookies.get('band_session')
	if (signed) {
		const session = readSessionToken(signed, secret)
		if (session) {
			const [account] = await sql<{
				id: number
				nickname: string
				first_name: string | null
				last_name: string | null
				display_name_format: 'nickname' | 'first_name' | 'first_name_last_initial' | 'first_name_last_name'
				display_name: string
				role: 'user' | 'admin' | 'superadmin'
				avatar_version: number | null
				email: string | null
				password_hash: string
			}[]>`
				SELECT u.id, u.nickname, u.first_name, u.last_name, u.display_name_format, u.display_name, u.role,
				       u.email, u.password_hash, ${AVATAR_VERSION_SQL} AS avatar_version
				FROM users u
				LEFT JOIN user_avatars ua ON ua.user_id = u.id
				WHERE u.id = ${session.userId} AND u.active = true
			`
			if (account && sessionMatchesPassword(session, account.password_hash, secret)) {
				// `locals.user` part au navigateur avec les données du layout : jamais le hash.
				const { password_hash: _hash, ...user } = account
				const groups = await sql<{ id: number; name: string; short_name: string | null; role: 'admin' | 'member'; logo_version: number | null }[]>`
					SELECT g.id, g.name, g.short_name, ug.role,
					       floor(EXTRACT(EPOCH FROM gl.updated_at))::float8 AS logo_version
					FROM user_groups ug
					JOIN groups g ON g.id = ug.group_id
					LEFT JOIN group_logos gl ON gl.group_id = g.id
					WHERE ug.user_id = ${user.id}
					ORDER BY g.name
				`

				const groupCookie = event.cookies.get('band_group')
				let current_group_id: number | null = null

				if (groupCookie) {
					const parsed = parseInt(groupCookie)
					if (!isNaN(parsed) && groups.some((g) => g.id === parsed)) {
						current_group_id = parsed
					}
				}

				if (!current_group_id && groups.length > 0) {
					current_group_id = groups[0].id
					// Persister le groupe actif en cookie
					setActiveGroupCookie(event.cookies, current_group_id)
				}

				// Éteint, le mode admin fait de l'admin un membre comme un autre, partout : toute
				// décision de droit lit `role`.
				const admin_until = isAdmin(user.role) ? await adminModeUntil(event.cookies, user.id) : null
				event.locals.user = {
					...user,
					role: admin_until ? user.role : 'user',
					granted_role: user.role,
					admin_until,
					current_group_id,
					groups
				}
			} else {
				event.locals.user = null
			}
		} else {
			event.locals.user = null
		}
	} else {
		event.locals.user = null
	}

	// Ici et pas seulement dans admin/+layout.server.ts : une requête de données peut demander
	// une page sans exécuter ses layouts, et une action de formulaire ne les exécute jamais.
	if (/^\/admin(\/|$)/.test(event.route.id ?? '') && !isAdmin(event.locals.user?.role)) {
		if (!event.locals.user) redirect(302, loginRedirect(event.url))
		if (isAdmin(event.locals.user.granted_role)) redirect(302, adminModeRedirect(event.url))
		error(403, 'Accès réservé aux administrateurs')
	}

	const response = await resolve(event)
	setSecurityHeaders(response.headers, event.url.protocol === 'https:')
	return response
}
