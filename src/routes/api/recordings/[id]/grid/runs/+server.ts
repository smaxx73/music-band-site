import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { requestGridRun } from '$lib/server/recording-grids'
import { resolveGrid } from '$lib/server/grid-route'

/** Demande une analyse : `{ meter?, bpm? }`. `202` si elle part, `200` si la même existe déjà. */
export const POST: RequestHandler = async ({ locals, params, request }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const body = await request.json().catch(() => ({}))
	const outcome = await requestGridRun(target.take, target.userId, body && typeof body === 'object' ? body : {})
	if (!outcome.ok) return json({ error: outcome.error }, { status: outcome.status })
	return json(outcome.value.run, { status: outcome.value.created ? 202 : 200 })
}
