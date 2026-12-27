import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { listMusicJobs } from '$lib/server/music'

/** Les analyses de découpe du membre dans son groupe actif, pour le bandeau. */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	return json({ jobs: listMusicJobs(locals.user) }, { headers: { 'Cache-Control': 'no-store' } })
}
