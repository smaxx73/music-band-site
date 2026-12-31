import type { Actions, PageServerLoad } from './$types'
import { error, fail, redirect } from '@sveltejs/kit'
import { parseGroupLaunch } from '$lib/analyses'
import { analysisBatches, analysisPace, analysisRows, askedByMembers, dropGroupBatch, launchForGroup } from '$lib/server/analyses'
import { loginRedirect } from '$lib/redirect'
import { canManageGroup } from '$lib/types'

const idOf = (value: unknown) => (typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null)

export const load: PageServerLoad = async ({ locals, url, depends }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	const groupId = locals.user.current_group_id
	if (!groupId) redirect(302, '/group')
	if (!canManageGroup(locals.user, groupId)) error(403, 'Accès réservé aux administrateurs du groupe')
	depends('analyses')
	const [table, batches, asked, pace] = await Promise.all([
		analysisRows(groupId, idOf(url.searchParams.get('morceau'))), analysisBatches(locals.user.id, groupId),
		askedByMembers(groupId), analysisPace()
	])
	if (!table?.group) error(404, 'Ce morceau n’existe plus.')
	return { table, batches, asked, pace, groupName: table.group.name }
}

/** Le groupe actif, si le compte le gère : jamais un groupe venu du formulaire. */
function managed(locals: App.Locals) {
	const groupId = locals.user?.current_group_id
	if (!locals.user || !groupId || !canManageGroup(locals.user, groupId)) error(403, 'Accès réservé aux administrateurs du groupe')
	return { userId: locals.user.id, groupId }
}

export const actions: Actions = {
	launch: async ({ request, locals }) => {
		const { userId, groupId } = managed(locals)
		const read = parseGroupLaunch(await request.formData())
		if ('error' in read) return fail(400, { error: read.error })
		const result = await launchForGroup(read.launch, groupId, userId)
		if ('error' in result) return fail(result.status, { error: result.error })
		if (!result.launched) return fail(409, { error: 'Il n’y a rien à analyser dans cette sélection.' })
		return { launched: result.launched }
	},
	drop: async ({ request, locals }) => {
		const { userId, groupId } = managed(locals)
		const id = idOf((await request.formData()).get('id'))
		if (!id || !await dropGroupBatch(id, groupId, userId)) return fail(404, { error: 'Ce lancement est fini, ou n’est pas à toi.' })
	}
}
