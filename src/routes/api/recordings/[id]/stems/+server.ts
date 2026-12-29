import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { resolveGrid } from '$lib/server/grid-route'
import { dropStems, requestStems, stemsState } from '$lib/server/recording-stems'

/** Où en est la séparation. Ne lance rien. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	return json(await stemsState(target.take), { headers: { 'Cache-Control': 'no-store' } })
}

/** Demande la séparation : `202` si elle part, `200` si elle est déjà faite ou en route. */
export const POST: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const { state, created } = await requestStems(target.take, target.userId)
	if (!created && state.state === 'failed') return json({ error: state.error }, { status: 400 })
	return json(state, { status: created ? 202 : 200 })
}

/** Arrête la séparation, ou efface les pistes. Tout membre : elles se redemandent. */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	await dropStems(target.take.id)
	return json({ success: true })
}
