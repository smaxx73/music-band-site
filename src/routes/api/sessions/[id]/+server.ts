import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { removeRecordingFiles } from '$lib/server/storage'
import { canDeleteGroupContent } from '$lib/types'
import { activityPatch } from '$lib/server/activities'
import { writeEventProgram } from '$lib/server/event-program'
import { restartAttendance } from '$lib/server/attendance'

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const [session] = await sql`
		SELECT s.*, COALESCE(u.display_name, s.created_by) AS created_by
		FROM sessions s
		LEFT JOIN users u ON u.id = s.created_by_user_id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
	`
	if (!session) return json({ error: 'Session introuvable.' }, { status: 404 })

	const rows = await sql`
		SELECT
			r.id, r.take, r.status, r.notes, r.duration_s, COALESCE(MAX(u.display_name), r.uploaded_by) AS uploaded_by, r.created_at, r.file_path, r.source_file_name,
			s.id   AS song_id,
			s.title AS song_title,
			s.composer AS song_composer,
			s.status AS song_status,
			COUNT(c.id)::int AS comment_count
		FROM recordings r
		JOIN songs s ON s.id = r.song_id
		LEFT JOIN users u ON u.id = r.uploaded_by_user_id
		LEFT JOIN comments c ON c.recording_id = r.id
		WHERE r.session_id = ${id}
		GROUP BY r.id, s.id
		ORDER BY s.title, r.take ASC
	`

	// Grouper par morceau
	const groupMap = new Map<number, { song: Record<string, unknown>; recordings: unknown[] }>()
	for (const row of rows) {
		const sid = row.song_id as number
		if (!groupMap.has(sid)) {
			groupMap.set(sid, {
				song: {
					id: row.song_id,
					title: row.song_title,
					composer: row.song_composer,
					status: row.song_status
				},
				recordings: []
			})
		}
		groupMap.get(sid)!.recordings.push({
			id: row.id,
			take: row.take,
			status: row.status,
			notes: row.notes,
			duration_s: row.duration_s,
			uploaded_by: row.uploaded_by,
			created_at: row.created_at,
			file_path: row.file_path,
			source_file_name: row.source_file_name,
			comment_count: row.comment_count
		})
	}

	return json({ session, groups: Array.from(groupMap.values()) })
}

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const body = await request.json()
	if (body.members !== undefined && !Array.isArray(body.members)) {
		return json({ error: 'members doit être un tableau.' }, { status: 400 })
	}
	const members = (body.members as string[] | undefined)?.filter((m) => typeof m === 'string' && m.trim())
	const groupId = locals.user.current_group_id
	const [detail] = await sql`SELECT event_id FROM session_details WHERE id = ${id} AND group_id = ${groupId}`
	if (!detail) return json({ error: 'Session introuvable.' }, { status: 404 })
	const patch = await activityPatch(body, groupId, detail.event_id)
	if ('error' in patch) return json({ error: patch.error }, { status: 400 })
	const { updates, songIds } = patch
	if (!Object.keys(updates).length && !members && !songIds) return json({ error: 'Aucun champ à modifier.' }, { status: 400 })

	let movedEventId: number | null = null
	const result = await sql.begin(async (tx) => {
		const [current] = await tx`
			SELECT event_id, date FROM sessions WHERE id = ${id} AND group_id = ${groupId} FOR UPDATE
		`
		if (!current) return null
		if (updates.date && updates.date !== current.date) movedEventId = current.event_id
		if (Object.keys(updates).length) {
			await tx`UPDATE calendar_events SET ${tx(updates)} WHERE id = ${current.event_id} AND group_id = ${groupId}`
		}
		if (songIds) await writeEventProgram(tx, current.event_id, songIds)
		if (members) await tx`UPDATE session_details SET members = ${tx.array(members)} WHERE id = ${id}`
		const [session] = await tx`SELECT * FROM sessions WHERE id = ${id} AND group_id = ${groupId}`
		return session
	})

	if (!result) return json({ error: 'Session introuvable.' }, { status: 404 })

	// Les réponses données pour l'ancienne date ne valent plus : la question est reposée.
	if (movedEventId) await restartAttendance(movedEventId, groupId, locals.user, { fromToday: true })

	return json(result)
}

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	// Modération : une session est supprimable par son créateur ou par un
	// administrateur du groupe. Le contrôle précède la lecture des prises.
	const [target] = await sql`
		SELECT created_by_user_id FROM sessions
		WHERE id = ${id} AND group_id = ${locals.user.current_group_id}
	`
	if (!target) return json({ error: 'Session introuvable.' }, { status: 404 })
	if (!canDeleteGroupContent(locals.user, locals.user.current_group_id, target.created_by_user_id)) {
		return json(
			{ error: "Seul l'auteur de la session ou un administrateur du groupe peut la supprimer." },
			{ status: 403 }
		)
	}

	const recordings = await sql`
		SELECT r.id FROM recordings r
		JOIN sessions s ON s.id = r.session_id
		WHERE r.session_id = ${id} AND s.group_id = ${locals.user.current_group_id}
		  AND r.file_path IS NOT NULL
	`

	const deleted = await sql.begin(async (tx) => {
		const [deleted] = await tx`
			DELETE FROM session_details WHERE id = ${id} AND group_id = ${locals.user!.current_group_id}
			RETURNING event_id
		`
		if (deleted) await tx`DELETE FROM calendar_events WHERE id = ${deleted.event_id}`
		return deleted
	})
	if (!deleted) return json({ error: 'Session introuvable.' }, { status: 404 })

	for (const r of recordings) {
		await removeRecordingFiles(r.id as number)
	}

	return json({ success: true })
}
