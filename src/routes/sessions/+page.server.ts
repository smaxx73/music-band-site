import type { PageServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import { audioActivities, listSessions } from '$lib/server/activities'
import { listAttendance } from '$lib/server/attendance'
import { activityPhoto } from '$lib/server/session-photos'
import { toDateOnly } from '$lib/date'
import { SESSION_PHOTO_VEIL, sessionPhotoUrl } from '$lib/session-photo'
import { groupParticipants } from '$lib/server/participants'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) return { sessions: [], groupMembers: [], planned: [], upcoming: {} }

	const [sessions, activities] = await Promise.all([
		listSessions(locals.user.current_group_id), audioActivities(locals.user.current_group_id)
	])
	const planned = activities.filter(a => a.id === null)

	// Participants proposés à la création d'une session : les membres du groupe actif.
	const groupMembers = await groupParticipants(locals.user.current_group_id)

	// Les cartes « À venir » : qui vient, et la photo. Avec un jour de marge, le navigateur
	// décidant du sien. Seule la prochaine retombe sur la photo du groupe, comme sur le
	// tableau de bord : répétée sur chaque carte, elle ne distinguerait plus rien.
	const yesterday = toDateOnly(new Date(Date.now() - 86_400_000))
	const ahead = sessions.filter((s) => toDateOnly(s.date) >= yesterday).reverse()
	const attendance = await listAttendance(locals.user.current_group_id, ahead.map((s) => s.event_id))
	const versions = new Map(groupMembers.map((m) => [m.user_id, m.avatar_version]))
	const today = toDateOnly(new Date())
	const next = ahead.find((s) => toDateOnly(s.date) >= today)
	const nextPhoto = next ? await activityPhoto(locals.user.current_group_id, next.id) : null

	const upcoming = Object.fromEntries(ahead.map((s) => {
		const answers = attendance.get(s.event_id)
		const asked = !!answers && (answers.requested || answers.members.some((m) => m.response))
		return [s.id, {
			members: asked ? answers.members.map((m) => ({ ...m, avatar_version: versions.get(m.user_id) ?? null })) : [],
			photo: s.id === next?.id ? nextPhoto
				: s.photo_version !== null ? { url: sessionPhotoUrl(s.id, s.photo_version), veil: s.photo_veil ?? SESSION_PHOTO_VEIL.default } : null
		}]
	}))

	return { sessions, groupMembers, planned, upcoming }
}
