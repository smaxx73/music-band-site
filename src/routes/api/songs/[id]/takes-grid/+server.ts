import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { songScope } from '$lib/server/grid-route'
import { analyseTakes, songTakes, stopTakes } from '$lib/server/song-takes'

/** Ce que les prises du morceau ont en commun, `?base=<prise>` donnant la structure. Ne lance rien. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	const raw = url.searchParams.get('base')
	const base = raw === null ? null : Number(raw)
	if (base !== null && !Number.isSafeInteger(base)) return json({ error: 'Prise invalide.' }, { status: 400 })
	return json(await songTakes(target.songId, base), { headers: { 'Cache-Control': 'no-store' } })
}

/** Analyse les prises qui ne l'ont pas été. `202` si ça part, `200` s'il n'y a rien à lancer. Tout membre. */
export const POST: RequestHandler = async ({ locals, params }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	const started = await analyseTakes(target.songId, target.userId)
	return json({ started }, { status: started ? 202 : 200 })
}

/** Arrête cette analyse. Tout membre : la file est commune. */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	await stopTakes(target.songId)
	return json({ success: true })
}
