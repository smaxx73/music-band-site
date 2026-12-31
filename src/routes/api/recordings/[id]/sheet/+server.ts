import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { resolveGrid } from '$lib/server/grid-route'
import { followedSheet } from '$lib/server/practice'

/** La feuille du morceau, calée sur cette prise. Ne lance jamais d'analyse. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	return json(await followedSheet(target.take.song_id, target.take.id), { headers: { 'Cache-Control': 'no-store' } })
}
