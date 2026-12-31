import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { songScope } from '$lib/server/grid-route'
import { decideInSheet, sheetChoicesOf } from '$lib/server/sheet-choices'

/** Les endroits de la feuille où les prises ne jouent pas toujours pareil ; `null` sans feuille en mesures. Ne lance rien. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	return json(await sheetChoicesOf(target.songId), { headers: { 'Cache-Control': 'no-store' } })
}

/** `{ revision, bars }` : ce que la feuille dit dans ces mesures est décidé. Tout membre. */
export const POST: RequestHandler = async ({ locals, params, request }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	const body = await request.json().catch(() => null)
	if (!body || typeof body !== 'object') return json({ error: 'Données invalides.' }, { status: 400 })
	const outcome = await decideInSheet(target.songId, target.groupId, target.userId, body)
	return outcome.ok ? json({ success: true }) : json({ error: outcome.error }, { status: outcome.status })
}
