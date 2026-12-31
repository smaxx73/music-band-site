import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { findGridTarget, gridState, saveGrid } from '$lib/server/recording-grids'
import { resolveGrid } from '$lib/server/grid-route'

/** Une grille de plusieurs milliers d'accords tient largement dedans. */
const MAX_BODY = 2 * 1024 * 1024

/** Grille enregistrée, dernière analyse et sa proposition. Ne lance jamais de calcul. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	return json(await gridState(target.take), { headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Enregistre la grille : `{ source_version, expected_revision, document, run_id? }`, révision 0
 * la première fois. `409` avec la version en place si quelqu'un a enregistré entre-temps.
 */
export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const text = await request.text()
	if (text.length > MAX_BODY) return json({ error: 'Analyse trop volumineuse.' }, { status: 413 })
	let body: unknown
	try { body = JSON.parse(text) } catch { body = null }
	if (!body || typeof body !== 'object') return json({ error: 'Données invalides.' }, { status: 400 })

	const outcome = await saveGrid(target.take, target.userId, body)
	const now = await findGridTarget(target.take.id, locals.user!.current_group_id!)
	const state = now.ok ? await gridState(now.value) : null
	if (outcome.ok) return json(state)
	return json({ error: outcome.error, ...('reason' in outcome ? { reason: outcome.reason, state } : {}) }, { status: outcome.status })
}
