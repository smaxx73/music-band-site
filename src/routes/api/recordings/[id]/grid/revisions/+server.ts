import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { gridRevisions } from '$lib/server/recording-grids'
import { resolveGrid } from '$lib/server/grid-route'

/** Versions remplacées, la plus récente d'abord, sans leur contenu. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	return json(await gridRevisions(target.take))
}
