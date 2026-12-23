import type { PageServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { loginRedirect } from '$lib/redirect'
import { audioActivities } from '$lib/server/activities'
import { dateFormOptions } from '$lib/server/date-form'
import { listGroupPlaces } from '$lib/server/places'
import { listAttendance, listBusyDays } from '$lib/server/attendance'
import type { EventAttendance } from '$lib/attendance'
import { listEventPrograms } from '$lib/server/event-program'
import type { EventProgramSong } from '$lib/types'
import { gridRange, isDay, parseCalendarView } from '$lib/calendar-period'
import { localDateOnly } from '$lib/date'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))

	// `?vue=semaine|jour` montre la période de `?date=`. En vue mois, `?date=YYYY-MM-DD` (liens
	// du tableau de bord) ouvre le mois de ce jour, panneau déplié ; il l'emporte sur `?month=`.
	const view = parseCalendarView(url.searchParams.get('vue'))
	const dateParam = url.searchParams.get('date')
	const asked = isDay(dateParam) ? dateParam : null
	const monthParam = `${url.searchParams.get('month')}-01`
	const date = asked ?? (view === 'mois' && isDay(monthParam) ? monthParam : localDateOnly())
	// En semaine, `date` désigne la période : c'est `&ouvrir` qui ouvre le panneau du jour.
	const openDate = view === 'mois' || (view === 'semaine' && url.searchParams.has('ouvrir')) ? asked : null
	// `&ajouter` : le panneau du jour s'ouvre sur le formulaire d'ajout, replié sinon.
	const openForm = openDate !== null && url.searchParams.has('ajouter')

	// `&modifier=<id>` (« Préparer la session » du tableau de bord) : cet événement, en saisie.
	const editEventId = openDate ? Number(url.searchParams.get('modifier')) || null : null

	const groupId = locals.user.current_group_id
	if (!groupId) {
		return { events: [], busyDays: [], places: [], attendance: {}, programs: {}, dateForm: null, view, date, openDate, openForm, editEventId, userName: locals.user.display_name }
	}

	// Les semaines entières du mois : au téléphone, celle du jour choisi se montre complète.
	const { from, to } = gridRange(view, date)

	const [events, busyDays, places, dateForm] = await Promise.all([
		sql`
			SELECT
				e.id, e.group_id, e.user_id, e.type, COALESCE(u.display_name, e.author) AS author, e.title, e.notes, e.location, s.id AS session_id, e.created_at,
				to_char(e.date, 'YYYY-MM-DD') AS date,
				e.location_lat, e.location_lon,
				to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min, e.attendance_requested
			FROM calendar_events e
			LEFT JOIN session_details s ON s.event_id = e.id
			LEFT JOIN users u ON u.id = e.user_id
			WHERE e.date >= ${from}::date
				AND e.date < ${to}::date
				AND (
					(e.group_id = ${groupId} AND e.type <> 'indisponibilite')
					OR
					(e.type = 'indisponibilite' AND e.user_id IN (
						SELECT user_id FROM user_groups WHERE group_id = ${groupId}
					))
				)
			ORDER BY e.date, e.start_time NULLS LAST, e.type, e.created_at
		`,
		// Pris ce jour-là par un autre groupe : se lit comme une indisponibilité.
		listBusyDays(groupId, { from, to, viewerId: locals.user.id }),
		// Pour relire l'adresse d'un lieu d'événement, désigné par son étiquette.
		listGroupPlaces(groupId),
		audioActivities(groupId).then((activities) => dateFormOptions(groupId, activities))
	])

	// Présences des événements du groupe : qui vient, qui n'a pas répondu.
	const groupEventIds = events.filter((e) => e.type !== 'indisponibilite').map((e) => e.id as number)
	const [attendanceByEvent, programByEvent] = await Promise.all([
		listAttendance(groupId, groupEventIds),
		listEventPrograms(groupId, groupEventIds)
	])
	const attendance: Record<number, EventAttendance> = Object.fromEntries(attendanceByEvent)
	const programs: Record<number, EventProgramSong[]> = Object.fromEntries(programByEvent)

	return { events, busyDays, places, attendance, programs, dateForm, view, date, openDate, openForm, editEventId, userName: locals.user.display_name, userId: locals.user.id }
}
