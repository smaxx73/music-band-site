import type { PageServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import { audioActivities, listSessions } from '$lib/server/activities'
import { listGroupMemberNames } from '$lib/server/groups'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) return { sessions: [], groupMembers: [], planned: [] }

	const [sessions, activities] = await Promise.all([
		listSessions(locals.user.current_group_id), audioActivities(locals.user.current_group_id)
	])
	const planned = activities.filter(a => a.id === null)

	// Participants proposés à la création d'une session : les membres du groupe actif.
	const groupMembers = await listGroupMemberNames(locals.user.current_group_id)

	return { sessions, groupMembers, planned }
}
