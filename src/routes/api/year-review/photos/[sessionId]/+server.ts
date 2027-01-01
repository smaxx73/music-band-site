import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { imageResponse } from '$lib/server/images'
import { reviewPhoto } from '$lib/server/year-review'

/** La photo d'une session d'un des groupes du membre, actif ou non (`?size=strip` : une vignette pour l'album). */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = Number(params.sessionId)
	if (!Number.isInteger(id)) return json({ error: 'ID invalide.' }, { status: 400 })
	const image = await reviewPhoto(locals.user.groups.map((g) => g.id), id, url.searchParams.get('size') === 'strip')
	return image ? imageResponse(image, url) : json({ error: 'Photo introuvable.' }, { status: 404 })
}
