import sql from './db'
import { askAttendance } from './attendance'
import { writeEventProgram } from './event-program'
import { notifyGroup, sessionNotificationSubject } from './notifications'
import { writeParticipants } from './participants'
import { formatDateOnly } from '$lib/date'
import type { Coords } from '$lib/places'
import { sessionTypeLabel, type SessionType } from '$lib/types'

type Actor = { id: number; display_name: string }

export type NewActivity = {
	groupId: number
	actor: Actor
	date: string
	type: SessionType
	title: string | null
	notes: string | null
	location: string | null
	coords: Coords | null
	time: { start_time: string | null; duration_min: number | null }
	songIds: number[]
	/** Présences réelles (`participants`, ou `members` d'un ancien client) ; `null` : aucune. */
	roster: Record<string, unknown> | null
	/** Avec sa session tout de suite, ou à sa première prise. */
	withSession: boolean
	/** Demander qui vient dès le jour même, ou seulement à partir du lendemain. */
	askToday: boolean
}

/** Une activité du groupe, d'où qu'on la crée : l'événement, sa session s'il en faut une, et
 *  une seule notification — la demande de présence remplace celle de la création. */
export async function createActivity(a: NewActivity) {
	const { event, session } = await sql.begin(async (tx) => {
		const [event] = await tx`
			INSERT INTO calendar_events (group_id, user_id, date, type, author, title, notes, location,
				location_lat, location_lon, start_time, duration_min, attendance_requested)
			VALUES (${a.groupId}, ${a.actor.id}, ${a.date}::date, ${a.type}, ${a.actor.display_name},
				${a.title}, ${a.notes}, ${a.location}, ${a.coords?.lat ?? null}, ${a.coords?.lon ?? null},
				${a.time.start_time}, ${a.time.duration_min},
				${a.askToday ? tx`${a.date}::date >= CURRENT_DATE` : tx`${a.date}::date > CURRENT_DATE`})
			RETURNING *
		`
		await writeEventProgram(tx, event.id, a.songIds)
		if (a.withSession) {
			await tx`
				INSERT INTO session_details (event_id, group_id, created_by, created_by_user_id)
				VALUES (${event.id}, ${a.groupId}, ${a.actor.display_name}, ${a.actor.id})
			`
		}
		if (a.roster) await writeParticipants(tx, event.id, a.groupId, a.roster)
		const [session] = a.withSession ? await tx`SELECT * FROM sessions WHERE event_id = ${event.id}` : []
		return { event, session: session ?? null }
	})

	if (event.attendance_requested) {
		await askAttendance(event.id, a.groupId, a.actor)
	} else if (session) {
		await notifyGroup({
			groupId: a.groupId,
			actor: a.actor,
			type: 'session',
			subject: sessionNotificationSubject({ title: a.title, type: a.type, date: a.date }),
			excerpt: a.location,
			link: `/sessions/${session.id}`,
			sessionId: session.id
		})
	} else {
		await notifyGroup({
			groupId: a.groupId,
			actor: a.actor,
			type: 'agenda',
			subject: a.title ?? sessionTypeLabel(a.type),
			excerpt: agendaExcerpt(a.date, a.location),
			link: agendaLink(a.date)
		})
	}
	return { event, session }
}

/** L'agenda s'ouvre sur un mois : le lien pointe sur celui de l'événement. */
export function agendaLink(date: string): string {
	return `/agenda?month=${date.slice(0, 7)}`
}

export function agendaExcerpt(date: string, location: string | null): string {
	const day = formatDateOnly(date, { day: 'numeric', month: 'long', year: 'numeric' })
	return location ? `${day} — ${location}` : day
}
