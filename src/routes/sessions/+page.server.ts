import type { PageServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import { audioActivities, listSessions } from '$lib/server/activities'
import { listAttendance } from '$lib/server/attendance'
import { activityPhoto } from '$lib/server/session-photos'
import { SESSION_PHOTO_VEIL, sessionPhotoUrl } from '$lib/session-photo'
import { toDateOnly } from '$lib/date'
import { dateFormOptions } from '$lib/server/date-form'
import type { SessionType } from '$lib/types'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) return { sessions: [], dateForm: null, upcoming: [] }

	const [sessions, activities] = await Promise.all([
		listSessions(locals.user.current_group_id), audioActivities(locals.user.current_group_id)
	])
	const dateForm = await dateFormOptions(locals.user.current_group_id, activities)

	// « À venir » : toute activité du groupe, qu'elle ait déjà sa session ou seulement sa date
	// au calendrier. Avec un jour de marge, le navigateur décidant du sien.
	const groupId = locals.user.current_group_id
	const yesterday = toDateOnly(new Date(Date.now() - 86_400_000))
	const ahead = activities
		.map((a) => ({ ...a, date: toDateOnly(a.date) }))
		.filter((a) => a.date >= yesterday)
		.sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99') || a.event_id - b.event_id)
	const attendance = await listAttendance(groupId, ahead.map((a) => a.event_id))
	const versions = new Map(dateForm.members.map((m) => [m.user_id, m.avatar_version]))
	const today = toDateOnly(new Date())
	// Seule la prochaine retombe sur la photo du groupe : répétée sur chaque ligne, elle ne
	// distinguerait plus rien.
	const next = ahead.find((a) => a.date >= today)
	const nextPhoto = next ? await activityPhoto(groupId, next.id) : null

	const ownPhotos = new Map(sessions.filter((s) => s.photo_version !== null)
		.map((s) => [s.id, { url: sessionPhotoUrl(s.id, s.photo_version), veil: s.photo_veil ?? SESSION_PHOTO_VEIL.default }]))

	const upcoming = ahead.map((a) => {
		const answers = attendance.get(a.event_id)
		const asked = !!answers && (answers.requested || answers.members.some((m) => m.response))
		return {
			event_id: a.event_id,
			session_id: a.id,
			date: a.date,
			type: a.type as SessionType,
			title: a.title,
			location: a.location,
			start_time: a.start_time,
			duration_min: a.duration_min,
			members: asked ? answers.members.map((m) => ({ ...m, avatar_version: versions.get(m.user_id) ?? null })) : [],
			photo: a === next ? nextPhoto : (ownPhotos.get(a.id) ?? null)
		}
	})

	return { sessions, dateForm, upcoming }
}
