import type { Actions, PageServerLoad } from './$types'
import { error, fail, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { loginRedirect } from '$lib/redirect'
import { deleteSong, importCatalogCover, parseSongForm, updateSong } from '$lib/server/songs'
import { hasMeasuredSheet } from '$lib/server/practice'
import { songReference } from '$lib/server/song-grids'
import { canDeleteGroupContent } from '$lib/types'
import { listSongAttachments } from '$lib/server/song-attachments'

export const load: PageServerLoad = async ({ locals, params, cookies, url, isDataRequest }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) error(403, 'Aucun groupe actif')

	const id = parseInt(params.id)
	if (isNaN(id)) error(400, 'ID invalide')

	const [song] = await sql`
		SELECT s.*, floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
		FROM songs s
		LEFT JOIN song_covers sc ON sc.song_id = s.id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
	`
	if (!song) {
		// Un lien reçu peut viser un autre groupe de l'utilisateur : y basculer plutôt
		// que d'opposer un « introuvable » qui ne dit pas quoi faire.
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'song', id)
		error(404, 'Morceau introuvable')
	}

	const recordings = await sql`
		SELECT
			r.id, r.take, r.completeness_auto, r.completeness_manual, r.coverage_pct, r.tempo_analysis, r.status, r.notes, r.duration_s, COALESCE(MAX(u.display_name), r.uploaded_by) AS uploaded_by, r.created_at,
			r.file_path, r.source_file_name, r.youtube_video_id, r.youtube_title,
			ses.id       AS session_id,
			ses.date     AS session_date,
			ses.location AS session_location,
			ses.type     AS session_type,
			ses.title    AS session_title,
			COUNT(c.id)::int AS comment_count,
			(SELECT COUNT(*)::int FROM share_links sl WHERE sl.recording_id = r.id AND sl.expires_at > now()) AS share_count,
			-- Le déposant écoute pour vérifier : « écoutée par » ne compte que les autres.
			(SELECT COUNT(DISTINCT l.user_id)::int FROM recording_listens l
			 WHERE l.recording_id = r.id) AS listener_count
		FROM recordings r
		JOIN sessions ses ON ses.id = r.session_id
		LEFT JOIN users u ON u.id = r.uploaded_by_user_id
		LEFT JOIN comments c ON c.recording_id = r.id
		WHERE r.song_id = ${id} AND ses.group_id = ${locals.user.current_group_id}
		GROUP BY r.id, ses.id, ses.date, ses.location, ses.type, ses.title
		ORDER BY ses.date DESC, r.take ASC
	`

	// Seulement de quoi annoncer la feuille sous l'en-tête (existence, dernière modification) :
	// son contenu se charge sur sa propre page, pas ici.
	const [sheet] = await sql`
		SELECT d.updated_at, u.display_name AS updated_by, ${hasMeasuredSheet(sql`${id}::int`)} AS measured
		FROM score_documents d LEFT JOIN users u ON u.id = d.updated_by_user_id
		WHERE d.song_id = ${id}
	`

	const [attachments, reference] = await Promise.all([listSongAttachments(id), songReference(id)])

	return {
		song, recordings, attachments, reference,
		can_remove_reference: !!reference && canDeleteGroupContent(locals.user, locals.user.current_group_id, reference.validated_by_user_id),
		sheet: sheet ? { updated_at: sheet.updated_at as Date, updated_by: sheet.updated_by as string | null, measured: sheet.measured as boolean } : null
	}
}

// Même fiche, mêmes règles que le tableau de /songs : tout membre du groupe actif.
export const actions: Actions = {
	update: async ({ request, locals, params }) => {
		if (!locals.user) error(401, 'Non autorisé')
		if (!locals.user.current_group_id) return fail(400, { error: 'Aucun groupe actif.' })
		const id = parseInt(params.id)
		if (isNaN(id)) return fail(400, { error: 'ID invalide.' })

		const data = await request.formData()
		const parsed = parseSongForm(data)
		if (!parsed.ok) return fail(400, { error: parsed.error })
		const result = await updateSong(locals.user.current_group_id, id, parsed.fields)
		if (!result.ok) return fail(result.status, { error: result.error })

		return { cover_error: await importCatalogCover(locals.user.current_group_id, locals.user.id, id, data) }
	},

	delete: async ({ locals, params }) => {
		if (!locals.user) error(401, 'Non autorisé')
		if (!locals.user.current_group_id) return fail(400, { error: 'Aucun groupe actif.' })
		const id = parseInt(params.id)
		if (isNaN(id)) return fail(400, { error: 'ID invalide.' })

		const result = await deleteSong(locals.user.current_group_id, id)
		if (!result.ok) return fail(result.status, { error: result.error })
		redirect(303, '/songs')
	}
}
