import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { imageResponse } from '$lib/server/images'
import { reviewCover } from '$lib/server/year-review'

/** La pochette d'un morceau d'un des groupes du membre, actif ou non. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = Number(params.songId)
	if (!Number.isInteger(id)) return json({ error: 'ID invalide.' }, { status: 400 })
	const image = await reviewCover(locals.user.groups.map((g) => g.id), id)
	return image ? imageResponse(image, url) : json({ error: 'Pochette introuvable.' }, { status: 404 })
}
