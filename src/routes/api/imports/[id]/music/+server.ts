import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { loadImport } from '$lib/server/imports'
import { musicJob } from '$lib/server/music'

export const POST: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const row = await loadImport(locals.user, params.id)
	if (!row || row.group_id === null) return json({ error: 'Import introuvable.' }, { status: 404 })
	const job = musicJob(row)
	if (job.failed) return json({ error: 'Analyse musicale indisponible.' }, { status: 503 })
	return job.result ? json(job.result) : json({ pending: true }, { status: 202 })
}
