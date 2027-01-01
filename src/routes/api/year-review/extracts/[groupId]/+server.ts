import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { streamAudioFile } from '$lib/server/storage'
import { reviewExtract } from '$lib/server/year-review'
import { REVIEW_YEAR } from '$lib/year-review'

/** L'extrait retenu pour un des groupes du membre, actif ou non (`?annee=`), par plages. */
export const GET: RequestHandler = async ({ locals, params, request, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const groupId = Number(params.groupId)
	if (!Number.isInteger(groupId)) return json({ error: 'ID invalide.' }, { status: 400 })
	const year = Number(url.searchParams.get('annee') ?? REVIEW_YEAR)
	const path = await reviewExtract(locals.user.groups.map((g) => g.id), year, groupId)
	const response = path ? await streamAudioFile(path, request) : null
	if (!response) return json({ error: 'Extrait introuvable.' }, { status: 404 })
	response.headers.set('Cache-Control', 'private, no-cache')
	return response
}
