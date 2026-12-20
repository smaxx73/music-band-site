import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { audioActivities, listSessions } from '$lib/server/activities'
import sql from '$lib/server/db'
import { notifyGroup, sessionNotificationSubject } from '$lib/server/notifications'
import { parseCoords } from '$lib/places'
import { parseEventTime } from '$lib/event-time'
import { askAttendance } from '$lib/server/attendance'

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	if (url.searchParams.has('activities')) return json(await audioActivities(locals.user.current_group_id))
	const sessions = await listSessions(locals.user.current_group_id)
	return json(sessions)
}

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const body = await request.json()
	const actor = locals.user
	const groupId = locals.user.current_group_id
	// N'accepter que l'identifiant pour une activité planifiée. Aucune copie des champs
	// depuis le navigateur, y compris si un ancien formulaire les renvoie vides.
	if (body.link_event_id != null) {
		const eventId = body.link_event_id
		if (!Number.isSafeInteger(eventId) || eventId <= 0) return json({ error: 'Événement invalide.' }, { status: 400 })
		const result = await sql.begin(async (tx) => {
			const [event] = await tx`
				SELECT id FROM calendar_events WHERE id = ${eventId} AND group_id = ${groupId}
				AND type <> 'indisponibilite' FOR UPDATE
			`
			if (!event) return null
			const [created] = await tx`
				INSERT INTO session_details (event_id, group_id, members, created_by, created_by_user_id)
				VALUES (${eventId}, ${groupId}, '{}', ${actor.display_name}, ${actor.id})
				ON CONFLICT (event_id) DO NOTHING RETURNING id
			`
			const [session] = await tx`SELECT * FROM sessions WHERE event_id = ${eventId} AND group_id = ${groupId}`
			return { session, created: !!created }
		})
		if (!result) return json({ error: 'Événement introuvable.' }, { status: 404 })
		return json(result.session, { status: result.created ? 201 : 200 })
	}
	const time = parseEventTime(body.start_time, body.end_time)
	if (!time) return json({ error: 'Horaire invalide.' }, { status: 400 })
	const date: unknown = body.date
	const type: unknown = body.type
	const title: unknown = body.title
	const location: unknown = body.location
	const notes: unknown = body.notes
	const members: unknown = body.members
	// Coordonnées d'une adresse ponctuelle choisie dans la Base Adresse Nationale ; absentes
	// pour un lieu du groupe, dont l'adresse se relit dans group_places.
	const coords = parseCoords(body.location_coords)

	const validTypes = ['repetition', 'concert', 'studio', 'autre']

	if (typeof date !== 'string' || !date.trim()) {
		return json({ error: 'La date est obligatoire.' }, { status: 400 })
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
		return json({ error: 'Format de date invalide (YYYY-MM-DD attendu).' }, { status: 400 })
	}
	if (type !== undefined && (typeof type !== 'string' || !validTypes.includes(type))) {
		return json({ error: 'Type de session invalide.' }, { status: 400 })
	}
	if (members !== undefined && !Array.isArray(members)) {
		return json({ error: 'members doit être un tableau.' }, { status: 400 })
	}
	if (coords === undefined) {
		return json({ error: 'location_coords invalide.' }, { status: 400 })
	}
	const membersArray: string[] = Array.isArray(members)
		? members.filter((m) => typeof m === 'string' && m.trim()).map((m: string) => m.trim())
		: []

	const resolvedType = typeof type === 'string' ? type : 'repetition'
	const resolvedTitle = typeof title === 'string' && title.trim() ? title.trim() : null
	const resolvedLocation = typeof location === 'string' && location.trim() ? location.trim() : null
	const resolvedNotes = typeof notes === 'string' && notes.trim() ? notes.trim() : null
	const resolvedCoords = resolvedLocation ? coords : null

	const { session, event } = await sql.begin(async (tx) => {
		const [event] = await tx`
			INSERT INTO calendar_events (group_id, user_id, date, type, author, title, notes, location,
				location_lat, location_lon, start_time, duration_min, attendance_requested)
			VALUES (${groupId}, ${actor.id}, ${date.trim()}::date, ${resolvedType}, ${actor.display_name},
				${resolvedTitle}, ${resolvedNotes}, ${resolvedLocation}, ${resolvedCoords?.lat ?? null},
				${resolvedCoords?.lon ?? null}, ${time.start_time}, ${time.duration_min}, ${date.trim()}::date > CURRENT_DATE)
			RETURNING id, attendance_requested
		`
		await tx`
			INSERT INTO session_details (event_id, group_id, members, created_by, created_by_user_id)
			VALUES (${event.id}, ${groupId}, ${sql.array(membersArray)}, ${actor.display_name}, ${actor.id})
		`
		const [session] = await tx`SELECT * FROM sessions WHERE event_id = ${event.id}`
		return { session, event }
	})

	if (event.attendance_requested) await askAttendance(event.id, groupId, actor)
	else await notifyGroup({
		groupId: locals.user.current_group_id,
		actor: locals.user,
		type: 'session',
		subject: sessionNotificationSubject({ title: resolvedTitle, type: resolvedType, date: date.trim() }),
		excerpt: resolvedLocation,
		link: `/sessions/${session.id}`,
		sessionId: session.id
	})

	return json(session, { status: 201 })
}
