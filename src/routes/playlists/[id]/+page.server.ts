import type { PageServerLoad } from './$types'
import { error, redirect } from '@sveltejs/kit'
import type { SheetContent } from '$lib/types'
import { sheetContent } from '$lib/server/score-documents'
import sql from '$lib/server/db'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, params, cookies, url, isDataRequest }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) error(403, 'Aucun groupe actif')

	const id = parseInt(params.id)
	if (isNaN(id)) error(400, 'ID invalide')

	const [playlist] = await sql`
		SELECT p.*, COALESCE(u.display_name, p.created_by) AS created_by
		FROM playlists p
		LEFT JOIN users u ON u.id = p.created_by_user_id
		WHERE p.id = ${id} AND p.group_id = ${locals.user.current_group_id}
	`
	if (!playlist) {
		// Un lien reçu peut viser un autre groupe de l'utilisateur : y basculer plutôt
		// que d'opposer un « introuvable » qui ne dit pas quoi faire.
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'playlist', id)
		error(404, 'Playlist introuvable')
	}

	const [items, availableRecordings, songTexts] = await Promise.all([sql`
		SELECT
			pi.id, pi.position, pi.note,
			r.id         AS recording_id,
			r.take,
			r.duration_s,
			r.completeness_auto, r.completeness_manual, r.coverage_pct, r.status AS recording_status,
			r.file_path,
			s.id         AS song_id,
			s.title      AS song_title,
			s.status     AS song_status,
			floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version,
			s.composer   AS song_composer,
			ses.id       AS session_id,
			ses.date     AS session_date,
			ses.location AS session_location
		FROM playlist_items pi
		JOIN recordings r   ON r.id   = pi.recording_id
		JOIN songs s        ON s.id   = r.song_id
		LEFT JOIN song_covers sc ON sc.song_id = s.id
		JOIN sessions ses   ON ses.id = r.session_id
		WHERE pi.playlist_id = ${id}
		ORDER BY pi.position ASC
	`, sql`
		SELECT
			r.id AS recording_id, r.take, r.duration_s, r.completeness_auto, r.completeness_manual, r.coverage_pct, r.status AS recording_status, r.file_path,
			s.id AS song_id, s.title AS song_title, s.status AS song_status, s.composer AS song_composer,
			floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version,
			ses.id AS session_id, ses.date AS session_date, ses.location AS session_location,
			EXISTS (
				SELECT 1 FROM playlist_items pi
				WHERE pi.playlist_id = ${id} AND pi.recording_id = r.id
			) AS in_playlist
		FROM recordings r
		JOIN songs s ON s.id = r.song_id
		LEFT JOIN song_covers sc ON sc.song_id = s.id
		JOIN sessions ses ON ses.id = r.session_id
		WHERE ses.group_id = ${locals.user.current_group_id} AND r.file_path IS NOT NULL
		ORDER BY ses.date DESC, s.title ASC, r.take ASC
	`, sql<{ song_id: number; sheet: SheetContent | null; notes: string | null }[]>`
		-- Tout le groupe, pas la seule playlist : une prise ajoutée sur place apporte la feuille de son morceau.
		SELECT s.id AS song_id, ${sheetContent(sql`s.id`)} AS sheet, NULLIF(btrim(s.music_notes), '') AS notes
		FROM songs s
		WHERE s.group_id = ${locals.user.current_group_id}
		  AND (NULLIF(btrim(s.music_notes), '') IS NOT NULL OR EXISTS (SELECT 1 FROM score_documents d WHERE d.song_id = s.id))
	`])

	// Pas de pics ici : chaque ligne demande les siens au navigateur, une fois à l'écran.
	return { playlist, items, availableRecordings, songTexts }
}
