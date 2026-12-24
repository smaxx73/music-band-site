import sql from './db'
import { AVATAR_VERSION_SQL } from './avatars'
import type { SessionType } from '$lib/types'

/**
 * Écoutes d'une prise par les membres (`recording_listens`, migration 054). Le navigateur
 * dit qu'il y a eu écoute (`src/lib/listen-meter.ts`) ; ici on la range : une ligne par
 * membre, par prise et par jour, avec le nombre de lectures de ce jour-là (`plays`).
 */

/**
 * Compte une écoute du membre. Rend `false` si la prise n'est pas une prise avec piste
 * audio du groupe : rien à compter, et rien à dire de son existence.
 */
export async function recordListen(recordingId: number, groupId: number, userId: number): Promise<boolean> {
	const [recording] = await sql`
		SELECT r.id FROM recordings r
		JOIN sessions s ON s.id = r.session_id
		WHERE r.id = ${recordingId} AND s.group_id = ${groupId} AND r.file_path IS NOT NULL
	`
	if (!recording) return false
	await sql`
		INSERT INTO recording_listens (recording_id, user_id)
		VALUES (${recordingId}, ${userId})
		ON CONFLICT (recording_id, user_id, day) DO UPDATE SET plays = recording_listens.plays + 1
	`
	return true
}

/** Le nombre de membres qui ont écouté la prise : tout ce que le groupe en voit. */
export async function listenerCount(recordingId: number): Promise<number> {
	const [row] = await sql<{ count: number }[]>`
		SELECT COUNT(DISTINCT user_id)::int AS count
		FROM recording_listens
		WHERE recording_id = ${recordingId}
	`
	return row.count
}

export type GroupListens = {
	recording_id: number
	take: number
	song_id: number
	song_title: string
	song_cover_version: number | null
	session_id: number
	session_type: SessionType
	session_date: string
	listeners: { user_id: number; name: string; avatar_version: number | null; last_day: string }[]
}

/**
 * Qui a écouté quoi dans le groupe, les prises écoutées le plus récemment d'abord. Pour
 * `/group/listens` seulement : à l'écran du groupe, le nombre suffit, et des noms y
 * désigneraient par déduction ceux qui n'ont pas écouté.
 */
export async function groupListens(groupId: number, limit: number): Promise<GroupListens[]> {
	return sql<GroupListens[]>`
		SELECT r.id AS recording_id, r.take, so.id AS song_id, so.title AS song_title,
		       floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS song_cover_version,
		       ses.id AS session_id, ses.type AS session_type,
		       to_char(ses.date, 'YYYY-MM-DD') AS session_date,
		       json_agg(json_build_object(
		           'user_id', l.user_id, 'name', l.name, 'avatar_version', l.avatar_version,
		           'last_day', l.last_day
		       ) ORDER BY l.last_day DESC, l.name) AS listeners
		FROM (
			SELECT rl.recording_id, u.id AS user_id, u.display_name AS name,
			       ${AVATAR_VERSION_SQL} AS avatar_version,
			       to_char(MAX(rl.day), 'YYYY-MM-DD') AS last_day
			FROM recording_listens rl
			JOIN users u ON u.id = rl.user_id
			LEFT JOIN user_avatars ua ON ua.user_id = u.id
			GROUP BY rl.recording_id, u.id, ua.updated_at
		) l
		JOIN recordings r ON r.id = l.recording_id
		JOIN sessions ses ON ses.id = r.session_id
		JOIN songs so ON so.id = r.song_id
		LEFT JOIN song_covers sc ON sc.song_id = so.id
		WHERE ses.group_id = ${groupId}
		GROUP BY r.id, so.id, sc.updated_at, ses.id, ses.type, ses.date
		ORDER BY MAX(l.last_day) DESC, ses.date DESC, r.take
		LIMIT ${limit}
	`
}
