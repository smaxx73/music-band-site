import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { removeSongGrid, songReference, validateSongGrid } from '$lib/server/song-grids'
import { canDeleteGroupContent } from '$lib/types'

type Scope = { songId: number; groupId: number; userId: number } | { response: Response }
async function scope(locals: App.Locals, rawId: string): Promise<Scope> {
	if (!locals.user) return { response: json({ error: 'Non autorisé' }, { status: 401 }) }
	const groupId = locals.user.current_group_id
	if (!groupId) return { response: json({ error: 'Aucun groupe actif.' }, { status: 403 }) }
	const songId = Number(rawId)
	if (!Number.isSafeInteger(songId)) return { response: json({ error: 'ID invalide.' }, { status: 400 }) }
	const [song] = await sql`SELECT 1 FROM songs WHERE id = ${songId} AND group_id = ${groupId}`
	if (!song) return { response: json({ error: 'Morceau introuvable.' }, { status: 404 }) }
	return { songId, groupId, userId: locals.user.id }
}

/** Grille de référence du morceau, `null` s'il n'en a pas. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await scope(locals, params.id)
	if ('response' in target) return target.response
	return json(await songReference(target.songId), { headers: { 'Cache-Control': 'no-store' } })
}

/** `{ recording_id, revision }` : la grille enregistrée de cette prise devient la référence. Tout membre. */
export const POST: RequestHandler = async ({ locals, params, request }) => {
	const target = await scope(locals, params.id)
	if ('response' in target) return target.response
	const body = await request.json().catch(() => null)
	if (!body || typeof body !== 'object') return json({ error: 'Données invalides.' }, { status: 400 })
	const outcome = await validateSongGrid(target.songId, target.groupId, target.userId, body)
	return outcome.ok ? json(outcome.value, { status: 201 }) : json({ error: outcome.error }, { status: outcome.status })
}

/** Retire la référence : qui l'a validée, et les admins du groupe. Les grilles des prises restent. */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	const target = await scope(locals, params.id)
	if ('response' in target) return target.response
	const reference = await songReference(target.songId)
	if (!reference) return json({ error: 'Ce morceau n’a pas de grille de référence.' }, { status: 404 })
	if (!canDeleteGroupContent(locals.user, target.groupId, reference.validated_by_user_id))
		return json({ error: 'Seuls son auteur et les admins du groupe peuvent la retirer.' }, { status: 403 })
	await removeSongGrid(target.songId)
	return json({ success: true })
}
