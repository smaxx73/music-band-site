import type { PageServerLoad } from './$types'
import { error } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { analysesSummary } from '$lib/server/analyses'
import { isAdmin } from '$lib/types'

export const load: PageServerLoad = async ({ locals }) => {
	if (!isAdmin(locals.user?.role)) error(403, 'Accès réservé aux administrateurs')
	const analyses = await analysesSummary()
	if (!locals.user?.current_group_id) return { recentRecordings: [], analyses }

	const recentRecordings = await sql`
		SELECT
			r.id, r.take, r.status, COALESCE(u.display_name, r.uploaded_by) AS uploaded_by, r.created_at,
			s.title  AS song_title,
			ses.date AS session_date
		FROM recordings r
		JOIN songs    s   ON s.id   = r.song_id
		JOIN sessions ses ON ses.id = r.session_id
		LEFT JOIN users u ON u.id = r.uploaded_by_user_id
		WHERE ses.group_id = ${locals.user.current_group_id}
		ORDER BY r.created_at DESC
		LIMIT 10
	`

	return { recentRecordings, analyses }
}
