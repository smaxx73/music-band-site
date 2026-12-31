import type { PageServerLoad } from './$types'
import { error, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { loadPeaks } from '$lib/server/peaks'
import { hasMeasuredSheet } from '$lib/server/practice'
import { sheetContent } from '$lib/server/score-documents'
import { commentsWithReactions } from '$lib/server/comments'
import { loginRedirect } from '$lib/redirect'
import { activeShareCount } from '$lib/server/share-links'
import { listenerCount as countListeners } from '$lib/server/listens'
import { deletionRequestsReceived, myDeletionRequestAt } from '$lib/server/deletion-requests'
import { canDeleteGroupContent } from '$lib/types'
import { recordingOrigin, type RecordingContext, type RecordingSibling } from '$lib/recording-origin'

export const load: PageServerLoad = async ({ locals, params, cookies, url, isDataRequest }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) error(403, 'Aucun groupe actif')

	const id = parseInt(params.id)
	if (isNaN(id)) error(400, 'ID invalide')

	const [recording] = await sql`
		SELECT
			r.*,
			COALESCE(u.display_name, r.uploaded_by) AS uploaded_by,
			s.title      AS song_title,
			s.composer   AS song_composer,
			s.key        AS song_key,
			s.tempo_kind, s.tempo_bpm, s.tempo_count,
			(SELECT chords FROM recording_chords WHERE recording_id = r.id) AS heard_chords,
			${sheetContent(sql`s.id`)} AS song_sheet,
			s.music_notes AS song_music_notes,
			ses.date     AS session_date,
			ses.location AS session_location,
			ses.type     AS session_type,
			ses.title    AS session_title,
			floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS song_cover_version,
			${hasMeasuredSheet(sql`r.song_id`)} AS measured_sheet,
			(EXISTS (SELECT 1 FROM song_grids g WHERE g.song_id = r.song_id)
				OR (SELECT count(*) FROM recordings a WHERE a.song_id = r.song_id AND a.file_path IS NOT NULL) > 1) AS can_measure
		FROM recordings r
		JOIN songs    s   ON s.id   = r.song_id
		JOIN sessions ses ON ses.id = r.session_id
		LEFT JOIN song_covers sc ON sc.song_id = s.id
		LEFT JOIN users u ON u.id = r.uploaded_by_user_id
		WHERE r.id = ${id} AND ses.group_id = ${locals.user.current_group_id}
	`

	if (!recording) {
		// Un lien reçu peut viser un autre groupe de l'utilisateur : y basculer plutôt
		// que d'opposer un « introuvable » qui ne dit pas quoi faire.
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'recording', id)
		error(404, 'Prise introuvable')
	}

	// Qui peut la supprimer voit les demandes qu'il a reçues ; les autres, la leur.
	const canDelete = canDeleteGroupContent(locals.user, locals.user.current_group_id, recording.uploaded_by_user_id)

	const origin = recordingOrigin(url)

	const [comments, peaksData, siblings, counts, groupMembers, songs, shareCount, listenerCount, deletionRequests, deletionRequestedAt] = await Promise.all([
		commentsWithReactions({ kind: 'recording', id }, locals.user.id),
		// Une prise vidéo seule n'a pas de fichier, donc pas de forme d'onde.
		recording.file_path
			? loadPeaks(id, recording.file_path as string)
			: Promise.resolve({ peaks: [] as number[], duration: null }),
		// Précédent / suivant suivent la page d'où l'on vient : la session dans son ordre
		// d'affichage (morceaux par titre, puis prises), ou le morceau par numéro de prise.
		sql<RecordingSibling[]>`
			SELECT r.id, r.take, s.id AS song_id, s.title AS song_title,
				floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS song_cover_version,
				ses.date AS session_date, ses.type AS session_type
			FROM recordings r
			JOIN songs    s   ON s.id   = r.song_id
			JOIN sessions ses ON ses.id = r.session_id
			LEFT JOIN song_covers sc ON sc.song_id = s.id
			WHERE ${origin === 'song'
				? sql`r.song_id = ${recording.song_id}`
				: sql`r.session_id = ${recording.session_id}`}
			ORDER BY ${origin === 'song' ? sql`r.take` : sql`s.title, r.take`}
		`,
		sql<{ song_take_count: number; song_session_count: number; session_take_count: number; session_song_count: number }[]>`
			SELECT
				(SELECT COUNT(*)::int FROM recordings WHERE song_id = ${recording.song_id}) AS song_take_count,
				(SELECT COUNT(DISTINCT session_id)::int FROM recordings WHERE song_id = ${recording.song_id}) AS song_session_count,
				(SELECT COUNT(*)::int FROM recordings WHERE session_id = ${recording.session_id}) AS session_take_count,
				(SELECT COUNT(DISTINCT song_id)::int FROM recordings WHERE session_id = ${recording.session_id}) AS session_song_count
		`,
		// Le pseudo est l'identifiant stable utilisé dans la syntaxe @pseudo ; le nom
		// affiché aide à reconnaître les membres qui ont choisi un autre affichage.
		sql<{ id: number; nickname: string; display_name: string }[]>`
			SELECT u.id, u.nickname, u.display_name
			FROM user_groups ug
			JOIN users u ON u.id = ug.user_id
			WHERE ug.group_id = ${locals.user.current_group_id} AND u.active = true
			ORDER BY u.display_name, u.nickname
		`,
		// Pour rattacher la prise à un autre morceau : ceux qu'on peut choisir à l'upload.
		sql<{ id: number; title: string }[]>`
			SELECT id, title FROM songs
			WHERE group_id = ${locals.user.current_group_id} AND status != 'abandonne'
			ORDER BY title
		`,
		// Écoutable hors du groupe : tous les membres doivent le voir, pas seulement qui a créé le lien.
		recording.file_path ? activeShareCount({ kind: 'recording', id }) : Promise.resolve(0),
		countListeners(id),
		canDelete ? deletionRequestsReceived(id, locals.user.id) : Promise.resolve([]),
		canDelete ? Promise.resolve(null) : myDeletionRequestAt(id, locals.user.id)
	])

	const siblingIdx = siblings.findIndex((r) => Number(r.id) === id)
	const [count] = counts
	const context: RecordingContext = {
		origin,
		session: {
			id: recording.session_id,
			date: String(recording.session_date),
			type: recording.session_type,
			title: recording.session_title,
			location: recording.session_location,
			song_count: count.session_song_count,
			take_count: count.session_take_count
		},
		song: {
			id: recording.song_id,
			title: recording.song_title,
			cover_version: recording.song_cover_version,
			take_count: count.song_take_count,
			session_count: count.song_session_count
		},
		prev: siblingIdx > 0 ? { ...siblings[siblingIdx - 1] } : null,
		next: siblingIdx !== -1 && siblingIdx < siblings.length - 1 ? { ...siblings[siblingIdx + 1] } : null
	}

	return {
		recording,
		comments,
		peaks: peaksData.peaks,
		peaksDuration: peaksData.duration,
		groupMembers,
		songs: [...songs],
		context,
		shareCount,
		listenerCount,
		deletionRequests,
		deletionRequestedAt
	}
}
