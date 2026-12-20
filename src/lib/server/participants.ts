import { AVATAR_VERSION_SQL } from './avatars'
import { error } from '@sveltejs/kit'
import type { TransactionSql } from 'postgres'
import sql from './db'
import { parseParticipants, type GroupParticipant } from '$lib/participants'

export function groupParticipants(groupId: number) {
	return sql<GroupParticipant[]>`
		SELECT u.id AS user_id, u.display_name AS name, u.nickname, ug.instruments,
		       ${AVATAR_VERSION_SQL} AS avatar_version
		FROM user_groups ug JOIN users u ON u.id = ug.user_id
		LEFT JOIN user_avatars ua ON ua.user_id = u.id
		WHERE ug.group_id = ${groupId} AND u.active
		ORDER BY lower(u.display_name), u.nickname
	`
}

/** Appel sous verrou de l'activité. Préserve intégralement les réponses, y compris les notes. */
export async function writeParticipants<T extends Record<string, unknown>>(
	tx: TransactionSql<T>, eventId: number, groupId: number, body: Record<string, unknown>
) {
	const eligible = await tx<{ user_id: number; name: string }[]>`
		SELECT u.id AS user_id, u.display_name AS name
		FROM users u JOIN user_groups ug ON ug.user_id = u.id
		WHERE ug.group_id = ${groupId} AND u.active
		UNION
		SELECT p.user_id, u.display_name FROM activity_participants p JOIN users u ON u.id=p.user_id
		WHERE p.event_id = ${eventId} AND p.position IS NOT NULL
	`
	const accounts = new Map(eligible.map(m => [m.user_id, m.name]))
	let input = body.participants
	// Anciens clients : rattacher seulement un nom sans ambiguïté.
	if (!('participants' in body) && Array.isArray(body.members)) {
		input = body.members.map(name => {
			if (typeof name !== 'string') return null
			const matches = eligible.filter(m => m.name.trim().toLowerCase() === name.trim().toLowerCase())
			return { user_id: matches.length === 1 ? matches[0].user_id : null, name, attended: true }
		})
	}
	const rows = parseParticipants(input)
	if (!rows) error(400, 'Liste de participants invalide.')
	for (const p of rows) {
		if (p.user_id === null) continue
		const name = accounts.get(p.user_id)
		if (!name) error(400, 'Ce membre ne fait pas partie du groupe.')
		p.name = name
	}
	if (rows.length) {
		const [event] = await tx`SELECT date > CURRENT_DATE AS future FROM calendar_events
			WHERE id = ${eventId} AND group_id = ${groupId} AND type <> 'indisponibilite'`
		if (!event || event.future) error(400, 'Les présences réelles se renseignent à partir du jour de l’activité.')
	}
	await tx`DELETE FROM activity_participants WHERE event_id = ${eventId} AND response IS NULL`
	await tx`UPDATE activity_participants SET attended = NULL, position = NULL, name_snapshot = NULL
		WHERE event_id = ${eventId} AND position IS NOT NULL`
	if (!rows.length) return
	await tx`
		INSERT INTO activity_participants (event_id,user_id,name_snapshot,position,attended)
		SELECT ${eventId}, (item->>'user_id')::int, item->>'name', ord, (item->>'attended')::boolean
		FROM jsonb_array_elements(${tx.json(rows)}::jsonb) WITH ORDINALITY AS r(item,ord)
		ON CONFLICT (event_id,user_id) DO UPDATE SET
			name_snapshot=excluded.name_snapshot, position=excluded.position, attended=excluded.attended
	`
}
