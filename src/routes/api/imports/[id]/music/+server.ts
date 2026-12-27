import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { loadImport } from '$lib/server/imports'
import { musicJob, stopMusicJob } from '$lib/server/music'

export const POST: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const row = await loadImport(locals.user, params.id)
	if (!row || row.group_id === null) return json({ error: 'Import introuvable.' }, { status: 404 })
	const job = musicJob(row, locals.user.id, url.searchParams.has('restart'))
	if (job.stopped) return json({ stopped: true })
	if (job.result || job.failed) job.seen = true
	if (job.failed) return json({ error: 'Analyse musicale indisponible.' }, { status: 503 })
	return job.result ? json(job.result) : json({ pending: true, queued: !job.started }, { status: 202 })
}

/** Arrêt volontaire. Quitter la page, au contraire, laisse l'analyse se finir. */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const row = await loadImport(locals.user, params.id)
	if (!row || row.group_id === null) return json({ error: 'Import introuvable.' }, { status: 404 })
	stopMusicJob(row.id)
	return json({ success: true })
}
