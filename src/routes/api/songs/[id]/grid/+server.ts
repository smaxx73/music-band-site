import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { songScope } from '$lib/server/grid-route'
import { removeSongGrid, songReference, validateSongGrid, validateTakesGrid } from '$lib/server/song-grids'
import { canDeleteGroupContent } from '$lib/types'

/** Grille de référence du morceau, `null` s'il n'en a pas. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	return json(await songReference(target.songId), { headers: { 'Cache-Control': 'no-store' } })
}

/**
 * La grille devient la référence du morceau. Tout membre. `{ recording_id, revision }` : celle enregistrée d'une
 * prise ; `{ document, takes, replaces }` : celle que plusieurs prises ont en commun.
 */
export const POST: RequestHandler = async ({ locals, params, request }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	const body = await request.json().catch(() => null)
	if (!body || typeof body !== 'object') return json({ error: 'Données invalides.' }, { status: 400 })
	const outcome = await ('document' in body ? validateTakesGrid : validateSongGrid)(target.songId, target.groupId, target.userId, body)
	return outcome.ok ? json(outcome.value, { status: 201 }) : json({ error: outcome.error }, { status: outcome.status })
}

/** Retire la référence : qui l'a validée, et les admins du groupe. Les grilles des prises restent. */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	const target = await songScope(locals, params.id)
	if ('response' in target) return target.response
	const reference = await songReference(target.songId)
	if (!reference) return json({ error: 'Les accords de ce morceau n’ont pas été décidés.' }, { status: 404 })
	if (!canDeleteGroupContent(locals.user, target.groupId, reference.validated_by_user_id))
		return json({ error: 'Seuls son auteur et les admins du groupe peuvent la retirer.' }, { status: 403 })
	await removeSongGrid(target.songId)
	return json({ success: true })
}
