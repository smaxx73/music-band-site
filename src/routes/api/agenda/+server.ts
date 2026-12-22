import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { notifyGroup } from '$lib/server/notifications'
import { sessionTypeLabel } from '$lib/types'
import { parseCoords } from '$lib/places'
import { parseEventTime } from '$lib/event-time'
import { agendaExcerpt, agendaLink, createActivity } from '$lib/server/create-activity'
import { toDateOnly } from '$lib/date'
import { parseProgramSongIds, programSongsError } from '$lib/server/event-program'

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const month = url.searchParams.get('month')
	if (!month || !/^\d{4}-\d{2}$/.test(month)) {
		return json({ error: 'Paramètre month requis (YYYY-MM).' }, { status: 400 })
	}

	const [y, m] = month.split('-').map(Number)
	const start = `${y}-${String(m).padStart(2, '0')}-01`
	const nextY = m === 12 ? y + 1 : y
	const nextM = m === 12 ? 1 : m + 1
	const end = `${nextY}-${String(nextM).padStart(2, '0')}-01`
	const groupId = locals.user.current_group_id

	const events = await sql`
		SELECT
			e.id, e.group_id, e.user_id, e.type, COALESCE(u.display_name, e.author) AS author, e.title, e.notes, e.location, s.id AS session_id, e.created_at,
			to_char(e.date, 'YYYY-MM-DD') AS date,
			to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min, e.attendance_requested,
			CASE WHEN s.id IS NOT NULL THEN to_char(e.date, 'YYYY-MM-DD') END AS session_date,
			CASE WHEN s.id IS NOT NULL THEN e.location END AS session_location
		FROM calendar_events e
		LEFT JOIN session_details s ON s.event_id = e.id
		LEFT JOIN users u ON u.id = e.user_id
		WHERE e.date >= ${start}::date
			AND e.date < ${end}::date
			AND (
				(e.group_id = ${groupId} AND e.type <> 'indisponibilite')
				OR
				(e.type = 'indisponibilite' AND e.user_id IN (
					SELECT user_id FROM user_groups WHERE group_id = ${groupId}
				))
			)
		ORDER BY e.date, e.type, e.created_at
	`

	return json(events)
}

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const body = await request.json()
	const { date, type, title, notes, location, session_id } = body

	if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
		return json({ error: 'Date invalide.' }, { status: 400 })
	}
	if (!['indisponibilite', 'repetition', 'concert', 'studio', 'autre'].includes(type)) {
		return json({ error: 'Type invalide.' }, { status: 400 })
	}
	// Coordonnées d'une adresse ponctuelle (Base Adresse Nationale), gardées avec le lieu.
	const coords = parseCoords(body.location_coords)
	if (coords === undefined) return json({ error: 'location_coords invalide.' }, { status: 400 })
	const resolvedLocation = typeof location === 'string' && location.trim() ? location.trim() : null
	const resolvedCoords = resolvedLocation ? coords : null

	if (type === 'indisponibilite') {
		const [event] = await sql`
			INSERT INTO calendar_events (user_id, group_id, date, type, author, notes, location, location_lat, location_lon)
			VALUES (
				${locals.user.id},
				NULL,
				${date}::date,
				'indisponibilite',
				${locals.user.display_name},
				${typeof notes === 'string' && notes.trim() ? notes.trim() : null},
				${resolvedLocation},
				${resolvedCoords?.lat ?? null},
				${resolvedCoords?.lon ?? null}
			)
			RETURNING *
		`

		// L'indisponibilité n'est rattachée à aucun groupe (group_id NULL), mais elle
		// intéresse les membres du groupe depuis lequel elle a été saisie.
		await notifyGroup({
			groupId: locals.user.current_group_id,
			actor: locals.user,
			type: 'agenda',
			subject: sessionTypeLabel('indisponibilite'),
			excerpt: agendaExcerpt(date, resolvedLocation),
			link: agendaLink(date)
		})

		return json(event, { status: 201 })
	}

	// Heure de début et de fin (« HH:MM ») : un événement de groupe seulement.
	const time = parseEventTime(body.start_time, body.end_time)
	if (!time) return json({ error: 'Heure invalide (HH:MM, fin seulement avec un début).' }, { status: 400 })

	// Programme de travail, facultatif : un événement de groupe seulement.
	const songIds = parseProgramSongIds(body.song_ids ?? [])
	if (!songIds) return json({ error: 'song_ids invalide.' }, { status: 400 })
	const programError = await programSongsError(locals.user.current_group_id, songIds, null)
	if (programError) return json({ error: programError }, { status: 400 })

	if (session_id != null) return json({ error: 'Chaque session a déjà son événement.' }, { status: 409 })

	const participants: unknown = body.participants ?? []
	if (!Array.isArray(participants)) return json({ error: 'participants invalide.' }, { status: 400 })

	// Une date à venir se prépare : elle demande qui vient, même ce soir, et sa session naît à
	// sa première prise. Une date passée, ou dont on dit déjà qui était là, se constate : elle a
	// sa session tout de suite et ne demande plus rien.
	const attended = participants.length > 0
	const { event, session } = await createActivity({
		groupId: locals.user.current_group_id,
		actor: locals.user,
		date,
		type,
		title: typeof title === 'string' && title.trim() ? title.trim() : null,
		notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
		location: resolvedLocation,
		coords: resolvedCoords,
		time,
		songIds,
		roster: attended ? { participants } : null,
		withSession: attended || date < toDateOnly(new Date()),
		askToday: !attended
	})

	return json({ ...event, session_id: session?.id ?? null }, { status: 201 })
}
