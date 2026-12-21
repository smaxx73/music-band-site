import sql from './db'
import { parseEventTime } from '$lib/event-time'
import { SESSION_TYPES } from '$lib/types'
import { parseCoords } from '$lib/places'
import { parseProgramSongIds, programSongsError } from './event-program'
import type { AudioActivity } from '$lib/activity'
import type { SessionType } from '$lib/types'

export type DashboardActivity = {
	event_id: number
	session_id: number | null
	date: string
	type: SessionType
	title: string | null
	location: string | null
	start_time: string | null
	duration_min: number | null
	today: boolean
	audio_count: number
}

// Finie : son jour est passé, ou son heure de fin. L'heure est locale au groupe, la base en
// UTC. Sans heure de fin, une activité du jour reste en cours jusqu'au soir.
const IS_OVER = sql`(
	e.date < CURRENT_DATE OR COALESCE(
		(e.date + e.start_time + make_interval(mins => e.duration_min)) AT TIME ZONE 'Europe/Paris' <= now(), false)
)`

const DASHBOARD_COLUMNS = sql`
	e.id AS event_id, d.id AS session_id, e.date::text AS date, e.type, e.title, e.location,
	to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min, (e.date = CURRENT_DATE) AS today,
	(SELECT COUNT(*)::int FROM recordings r WHERE r.session_id = d.id AND r.file_path IS NOT NULL) AS audio_count
`

/** Les prochaines activités du groupe, en cours comprise, qu'elles aient ou non une session. */
export function upcomingActivities(groupId: number, limit: number) {
	return sql<DashboardActivity[]>`
		SELECT ${DASHBOARD_COLUMNS}
		FROM calendar_events e LEFT JOIN session_details d ON d.event_id = e.id
		WHERE e.group_id = ${groupId} AND e.type <> 'indisponibilite'
		  AND e.date >= CURRENT_DATE AND NOT ${IS_OVER}
		ORDER BY e.date, e.start_time NULLS LAST, e.id
		LIMIT ${limit}
	`
}

/** La dernière activité finie depuis moins d'une semaine, si personne n'y a rien déposé. */
export async function activityMissingTakes(groupId: number): Promise<DashboardActivity | null> {
	const [last] = await sql<(DashboardActivity & { empty: boolean })[]>`
		SELECT ${DASHBOARD_COLUMNS}, NOT EXISTS (SELECT FROM recordings r WHERE r.session_id = d.id) AS empty
		FROM calendar_events e LEFT JOIN session_details d ON d.event_id = e.id
		WHERE e.group_id = ${groupId} AND e.type <> 'indisponibilite'
		  AND e.date BETWEEN CURRENT_DATE - 7 AND CURRENT_DATE AND ${IS_OVER}
		ORDER BY e.date DESC, e.start_time DESC NULLS LAST, e.id DESC
		LIMIT 1
	`
	return last?.empty ? last : null
}

/** L'agenda et les sélecteurs audio désignent la même activité, même avant sa première prise. */
export function audioActivities(groupId: number) {
	return sql<AudioActivity[]>`
		SELECT d.id, e.id AS event_id, e.date, e.type, e.title, e.location,
		       to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min
		FROM calendar_events e LEFT JOIN session_details d ON d.event_id = e.id
		WHERE e.group_id = ${groupId} AND e.type <> 'indisponibilite'
		ORDER BY e.date DESC, e.start_time NULLS LAST, e.id DESC
	`
}

/** `past` : seulement les sessions passées, les `limit` dernières. */
export function listSessions(groupId: number, past: { limit: number } | null = null) {
	return sql`
		SELECT s.*, COALESCE(u.display_name, s.created_by) AS created_by,
		       floor(EXTRACT(EPOCH FROM sp.updated_at) * 1000)::float8 AS photo_version,
		       sp.veil AS photo_veil, stats.*
		FROM sessions s
		LEFT JOIN users u ON u.id = s.created_by_user_id
		LEFT JOIN session_photos sp ON sp.session_id = s.id
		CROSS JOIN LATERAL (
			SELECT COUNT(DISTINCT r.song_id)::int AS song_count, COUNT(*)::int AS recording_count,
			       COALESCE(SUM(r.duration_s), 0)::float8 AS total_duration_s,
			       COALESCE(array_agg(DISTINCT so.title) FILTER (WHERE so.id IS NOT NULL), '{}') AS song_titles
			FROM recordings r LEFT JOIN songs so ON so.id = r.song_id
			WHERE r.session_id = s.id
		) stats
		WHERE s.group_id = ${groupId} ${past ? sql`AND s.date < CURRENT_DATE` : sql``}
		ORDER BY s.date DESC, s.start_time NULLS LAST, s.id DESC
		${past ? sql`LIMIT ${past.limit}` : sql``}
	`
}

/** Les deux formulaires écrivent les mêmes colonnes. Une clé absente reste intacte. */
export async function activityPatch(body: Record<string, unknown>, groupId: number, eventId: number, personal = false) {
	const updates: Record<string, unknown> = {}
	if ('date' in body) {
		if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return { error: 'Date invalide.' }
		updates.date = body.date
	}
	if (!personal && 'type' in body) {
		if (!SESSION_TYPES.some(type => type === body.type)) return { error: 'Type invalide.' }
		updates.type = body.type
	}
	for (const field of ['title', 'notes', 'location']) {
		if (field in body && !(personal && field === 'title')) {
			const value = body[field]
			updates[field] = typeof value === 'string' ? value.trim() || null : null
		}
	}
	if ('location' in body) {
		const coords = parseCoords(body.location_coords)
		if (coords === undefined) return { error: 'Coordonnées invalides.' }
		updates.location_lat = updates.location ? coords?.lat ?? null : null
		updates.location_lon = updates.location ? coords?.lon ?? null : null
	}
	if (!personal && ('start_time' in body || 'end_time' in body)) {
		const time = parseEventTime(body.start_time, body.end_time)
		if (!time) return { error: 'Horaire invalide.' }
		Object.assign(updates, time)
	}
	let songIds: number[] | null = null
	if (!personal && 'song_ids' in body) {
		songIds = parseProgramSongIds(body.song_ids)
		if (!songIds) return { error: 'Programme invalide.' }
		const error = await programSongsError(groupId, songIds, eventId)
		if (error) return { error }
	}
	return { updates, songIds }
}
