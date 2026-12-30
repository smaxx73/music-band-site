import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { isAdmin } from '$lib/types'
import { accessibleDocument, sheetVersions, validId } from '$lib/server/score-documents'

/** Versions remplacées, la plus récente d'abord, sans leur contenu. */
export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = validId(params.id)
	if (!id) return json({ error: 'ID invalide' }, { status: 400 })
	if (!await accessibleDocument(id, locals.user.id, locals.user.current_group_id, isAdmin(locals.user.role))) return json({ error: 'Document introuvable' }, { status: 404 })
	return json({ versions: await sheetVersions(id) })
}
