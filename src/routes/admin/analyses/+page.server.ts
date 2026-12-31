import type { Actions, PageServerLoad, RequestEvent } from './$types'
import { error, fail } from '@sveltejs/kit'
import { isAdmin } from '$lib/types'
import { parseLaunch, parsePriority } from '$lib/analyses'
import {
	analysisBatches, analysisPace, analysisRows, askedByMembers, dropBatch, launchAnalyses, pauseBatch, resumeBatch,
	runBatchNow, setBatchPriority
} from '$lib/server/analyses'

const idOf = (value: unknown) => (typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null)

export const load: PageServerLoad = async ({ locals, url, depends }) => {
	if (!isAdmin(locals.user?.role)) error(403, 'Accès réservé aux administrateurs')
	depends('analyses')
	const group = idOf(url.searchParams.get('groupe'))
	const [table, batches, asked, pace] = await Promise.all([
		analysisRows(group, group && idOf(url.searchParams.get('morceau'))), analysisBatches(locals.user?.id), askedByMembers(), analysisPace()
	])
	if (!table) error(404, 'Ce groupe ou ce morceau n’existe plus.')
	return { table, batches, asked, pace }
}

async function adminForm({ request, locals }: RequestEvent) {
	if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')
	return { form: await request.formData(), userId: locals.user.id }
}
const onBatch = (act: (id: number, form: FormData) => Promise<unknown>) => async (event: RequestEvent) => {
	const { form } = await adminForm(event)
	const id = idOf(form.get('id'))
	if (!id) return fail(400, { error: 'Lancement inconnu.' })
	await act(id, form)
}

export const actions: Actions = {
	launch: async (event) => {
		const { form, userId } = await adminForm(event)
		const read = parseLaunch(form)
		if ('error' in read) return fail(400, { error: read.error })
		const launched = await launchAnalyses(read.launch, userId)
		if (!launched) return fail(409, { error: 'Il n’y a rien à analyser dans cette sélection.' })
		return { launched }
	},
	pause: onBatch(pauseBatch),
	resume: onBatch(resumeBatch),
	drop: onBatch(dropBatch),
	now: onBatch(runBatchNow),
	priority: onBatch(async (id, form) => {
		const priority = parsePriority(form.get('priority'))
		if (priority !== null) await setBatchPriority(id, priority)
	})
}
