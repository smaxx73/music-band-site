import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { isAdmin } from '$lib/types'
import { accessibleDocument, sheetVersion, validId } from '$lib/server/score-documents'

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = validId(params.id)
	// La version 0 : le texte que portait la fiche du morceau (migration 079).
	const revision = params.revision === '0' ? 0 : validId(params.revision)
	if (!id || revision === null) return json({ error: 'ID invalide' }, { status: 400 })
	if (!await accessibleDocument(id, locals.user.id, locals.user.current_group_id, isAdmin(locals.user.role))) return json({ error: 'Document introuvable' }, { status: 404 })
	const version = await sheetVersion(id, revision)
	return version ? json({ version }) : json({ error: 'Version introuvable' }, { status: 404 })
}
