import { classifyPending } from '$lib/server/music'
import type { Handle, ServerInit } from '@sveltejs/kit'
import { building, dev } from '$app/environment'
import { verifyCookie } from '$lib/server/auth'
import sql from '$lib/server/db'
import { authSecret } from '$lib/server/config'
import { setActiveGroupCookie } from '$lib/server/group-scope'
import { measurePendingRecordings } from '$lib/server/audio-enhance'
import { AVATAR_VERSION_SQL } from '$lib/server/avatars'

/** Laisse le serveur démarrer et servir ses premières pages avant de mesurer. */
const BACKFILL_DELAY_MS = 60_000

export const init: ServerInit = () => {
	// Pas en dev : chaque rechargement du serveur relancerait le rattrapage.
	if (!building && !dev) setInterval(classifyPending, 30_000).unref()
	if (building || dev) return
	setTimeout(() => {
		measurePendingRecordings().catch((err) => console.error('[enhance] mesure d’avance', err))
	}, BACKFILL_DELAY_MS).unref()
}

export const handle: Handle = async ({ event, resolve }) => {
	// Valider la configuration dès la première requête, même sans cookie de session.
	const secret = authSecret()
	const signed = event.cookies.get('band_session')
	if (signed) {
		const session = verifyCookie(signed, secret)
		const userId = session?.match(/^user:(\d+)$/)?.[1]
		if (userId || session) {
			const [user] = await sql<{
				id: number
				nickname: string
				first_name: string | null
				last_name: string | null
				display_name_format: 'nickname' | 'first_name' | 'first_name_last_initial' | 'first_name_last_name'
				display_name: string
				role: 'user' | 'admin' | 'superadmin'
				avatar_version: number | null
			}[]>`
				SELECT u.id, u.nickname, u.first_name, u.last_name, u.display_name_format, u.display_name, u.role,
				       ${AVATAR_VERSION_SQL} AS avatar_version
				FROM users u
				LEFT JOIN user_avatars ua ON ua.user_id = u.id
				WHERE ${userId ? sql`u.id = ${Number(userId)}` : sql`u.nickname = ${session}`} AND u.active = true
			`
			if (user) {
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

				event.locals.user = { ...user, current_group_id, groups }
			} else {
				event.locals.user = null
			}
		} else {
			event.locals.user = null
		}
	} else {
		event.locals.user = null
	}
	return resolve(event)
}
