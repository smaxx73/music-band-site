import type { PageServerLoad } from './$types'
import { error, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { groupParticipants } from '$lib/server/participants'
import { getSessionPhotoInfo } from '$lib/server/session-photos'
import { findGroupPlace } from '$lib/server/places'
import { listAttendance } from '$lib/server/attendance'
import { groupUsualTimes } from '$lib/server/date-form'
import { sessionProgram, programmableSongs, programSetlists } from '$lib/server/event-program'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, params, cookies, url, isDataRequest }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) error(403, 'Aucun groupe actif')

	const id = parseInt(params.id)
	if (isNaN(id)) error(400, 'ID invalide')

	const [session] = await sql`
		SELECT
			s.*,
			COALESCE(u.display_name, s.created_by) AS created_by
		FROM sessions s
		LEFT JOIN users u ON u.id = s.created_by_user_id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
	`
	if (!session) {
		// Un lien reçu peut viser un autre groupe de l'utilisateur : y basculer plutôt
		// que d'opposer un « introuvable » qui ne dit pas quoi faire.
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'session', id)
		error(404, 'Session introuvable')
	}

	// Sessions adjacentes du groupe, pour la navigation précédent/suivant.
	// Le tuple (date, id) départage les sessions d'une même journée. La comparaison
	// reste entièrement en SQL : renvoyer la date via JS la ferait transiter par un
	// timestamp et risquerait un décalage d'un jour selon le fuseau.
	// Requêtes indépendantes les unes des autres : lancées ensemble, une fois la session
	// vérifiée dans le groupe actif.
	const [[prevSession], [nextSession], rows, groupMembers, photo, place, program, attendance, songs, setlists, usualTimes] = await Promise.all([
		sql`
			SELECT id, date, title, type FROM sessions
			WHERE group_id = ${locals.user.current_group_id}
			  AND (date, id) < (SELECT date, id FROM sessions WHERE id = ${id})
			ORDER BY date DESC, id DESC
			LIMIT 1
		`,
		sql`
			SELECT id, date, title, type FROM sessions
			WHERE group_id = ${locals.user.current_group_id}
			  AND (date, id) > (SELECT date, id FROM sessions WHERE id = ${id})
			ORDER BY date ASC, id ASC
			LIMIT 1
		`,
		sql`
			SELECT
				r.id, r.take, r.completeness_auto, r.completeness_manual, r.coverage_pct, r.tempo_analysis, r.status, r.notes, r.duration_s, COALESCE(MAX(u.display_name), r.uploaded_by) AS uploaded_by,
				r.uploaded_by_user_id, r.created_at, r.file_path, r.source_file_name,
				r.youtube_video_id, r.youtube_title,
				s.id       AS song_id,
				s.title    AS song_title,
				s.composer AS song_composer,
				s.original_artist AS song_original_artist,
				s.status   AS song_status,
				floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS song_cover_version,
				COUNT(c.id)::int AS comment_count,
				(SELECT COUNT(*)::int FROM share_links sl WHERE sl.recording_id = r.id AND sl.expires_at > now()) AS share_count,
				-- Le déposant écoute pour vérifier : « écoutée par » ne compte que les autres.
				(SELECT COUNT(DISTINCT l.user_id)::int FROM recording_listens l
				 WHERE l.recording_id = r.id) AS listener_count
			FROM recordings r
			JOIN songs s ON s.id = r.song_id
			LEFT JOIN song_covers sc ON sc.song_id = s.id
			LEFT JOIN users u ON u.id = r.uploaded_by_user_id
			LEFT JOIN comments c ON c.recording_id = r.id
			WHERE r.session_id = ${id}
			GROUP BY r.id, s.id, sc.updated_at
			ORDER BY s.title, r.take ASC
		`,
		// Participants proposés à l'édition de la session : les membres du groupe actif.
		groupParticipants(locals.user.current_group_id),
		// À part de `session` : le PATCH de la session renvoie sa ligne sans la photo.
		getSessionPhotoInfo(id),
		findGroupPlace(locals.user.current_group_id, session.location),
		sessionProgram(id, locals.user.current_group_id),
		listAttendance(locals.user.current_group_id, [session.event_id]),
		programmableSongs(locals.user.current_group_id),
		programSetlists(locals.user.current_group_id),
		groupUsualTimes(locals.user.current_group_id)
	])

	// Grouper par morceau côté serveur
	const groupMap = new Map<number, {
		song: {
			id: number
			title: string
			composer: string | null
			original_artist: string | null
			status: string
			cover_version: number | null
		}
		recordings: {
			completeness_manual: string | null; completeness_auto: string | null; coverage_pct: number | null
			tempo_analysis: import('$lib/tempo').TakeTempo | null
			id: number; depositedAt: number | null; take: number; status: string | null; notes: string | null
			duration_s: number | null; uploaded_by: string; uploaded_by_user_id: number | null
			comment_count: number; share_count: number; listener_count: number; file_path: string | null; source_file_name: string | null
			youtube_video_id: string | null; youtube_title: string | null
		}[]
	}>()

	for (const row of rows) {
		const sid = row.song_id as number
		if (!groupMap.has(sid)) {
			groupMap.set(sid, {
				song: {
					id: row.song_id,
					title: row.song_title,
					composer: row.song_composer,
					original_artist: row.song_original_artist,
					status: row.song_status,
					cover_version: row.song_cover_version
				},
				recordings: []
			})
		}
		groupMap.get(sid)!.recordings.push({
			id: row.id,
			depositedAt: row.created_at?.getTime() ?? null,
			take: row.take,
			completeness_manual: row.completeness_manual, completeness_auto: row.completeness_auto, coverage_pct: row.coverage_pct,
			tempo_analysis: row.tempo_analysis,
			status: row.status,
			notes: row.notes,
			duration_s: row.duration_s,
			uploaded_by: row.uploaded_by,
			// Sert à décider côté écran qui peut supprimer la prise (voir canDeleteGroupContent).
			uploaded_by_user_id: row.uploaded_by_user_id,
			comment_count: row.comment_count,
			share_count: row.share_count,
			listener_count: row.listener_count,
			file_path: row.file_path,
			// Repli sur le nom disque pour les prises d'avant la migration 023,
			// qui n'ont jamais eu de nom d'origine enregistré.
			source_file_name: row.source_file_name,
			youtube_video_id: row.youtube_video_id,
			youtube_title: row.youtube_title
		})
	}

	return {
		session,
		attendance: attendance.get(session.event_id) ?? null,
		songs, setlists, usualTimes,
		groupMembers,
		photo,
		place,
		program,
		groups: Array.from(groupMap.values()),
		prevSession: prevSession ?? null,
		nextSession: nextSession ?? null
	}
}
