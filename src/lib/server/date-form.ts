import type { AudioActivity } from '$lib/activity'
import type { DateFormOptions, UsualTimes } from '$lib/date-draft'
import { toDateOnly } from '$lib/date'
import { usualTimes } from '$lib/event-time'
import type { SessionType } from '$lib/types'
import sql from './db'
import { programmableSongs, programSetlists } from './event-program'
import { groupParticipants } from './participants'

/** Horaires les plus fréquents des dix dernières dates de chaque type, dates prévues comprises. */
export async function groupUsualTimes(groupId: number): Promise<UsualTimes> {
	const rows = await sql<{ type: SessionType; start_time: string; duration_min: number }[]>`
		SELECT type, start_time, duration_min
		FROM (
			SELECT id, date, type, start_time::text AS start_time, duration_min,
			       row_number() OVER (PARTITION BY type ORDER BY date DESC, id DESC) AS rank
			FROM calendar_events
			WHERE group_id = ${groupId} AND type <> 'indisponibilite' AND duration_min IS NOT NULL
		) recent
		WHERE rank <= 10
		ORDER BY date DESC, id DESC
	`
	return usualTimes(rows)
}

/** Ce que propose le formulaire « Nouvelle date », le même dans la liste et le calendrier. */
export async function dateFormOptions(groupId: number, activities: AudioActivity[]): Promise<DateFormOptions> {
	const [songs, setlists, members, usual] = await Promise.all([
		programmableSongs(groupId), programSetlists(groupId), groupParticipants(groupId),
		groupUsualTimes(groupId)
	])
	const planned = activities.filter((a) => a.id === null).map((a) => ({ ...a, date: toDateOnly(a.date) }))
	return { songs, setlists, members, planned, usualTimes: usual }
}
