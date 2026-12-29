import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { cancelGridRun, gridRun } from '$lib/server/recording-grids'
import { resolveGrid } from '$lib/server/grid-route'

export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const runId = Number(params.runId)
	const run = Number.isSafeInteger(runId) ? await gridRun(target.take.id, runId) : null
	return run ? json(run, { headers: { 'Cache-Control': 'no-store' } }) : json({ error: 'Analyse introuvable.' }, { status: 404 })
}

/** Arrête l'analyse, en file comme en cours. */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const runId = Number(params.runId)
	if (!Number.isSafeInteger(runId) || !(await cancelGridRun(target.take.id, runId)))
		return json({ error: 'Aucune analyse à arrêter.' }, { status: 404 })
	return json({ success: true })
}
