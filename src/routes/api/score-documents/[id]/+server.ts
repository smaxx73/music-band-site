import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { isAdmin } from '$lib/types'
import { accessibleDocument, canDeleteScoreDocument, parseScorePayload, saveScoreDocument, sheetState, validId } from '$lib/server/score-documents'

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = validId(params.id)
	if (!id) return json({ error: 'ID invalide' }, { status: 400 })
	const access = await accessibleDocument(id, locals.user.id, locals.user.current_group_id, isAdmin(locals.user.role))
	if (!access) return json({ error: 'Document introuvable' }, { status: 404 })
	const document = await sheetState({ id })
	if (!document) return json({ error: 'Document introuvable' }, { status: 404 })
	const originals = await sql`SELECT block_id, file_name, format, warning FROM score_originals WHERE document_id = ${id}`
	return json({ document: { ...document, can_delete: canDeleteScoreDocument(locals.user, access) }, originals })
}

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = validId(params.id)
	if (!id) return json({ error: 'ID invalide' }, { status: 400 })
	const existing = await accessibleDocument(id, locals.user.id, locals.user.current_group_id, isAdmin(locals.user.role))
	if (!existing) return json({ error: 'Document introuvable' }, { status: 404 })
	let body: unknown
	try { body = await request.json() } catch { return json({ error: 'JSON invalide' }, { status: 400 }) }
	const payload = parseScorePayload(body)
	if (!payload) return json({ error: 'Document invalide' }, { status: 400 })
	if (payload.song_id !== existing.song_id) return json({ error: 'Le morceau du document ne peut pas changer' }, { status: 400 })
	const { expected_revision: expected, accept } = body as Record<string, unknown>
	// Une page ouverte avant l'arrivée des versions ne dit pas laquelle elle remplace.
	if (!Number.isSafeInteger(expected)) return json({ error: 'Cette page n’est plus à jour. Copie tes changements, puis recharge-la.' }, { status: 400 })
	const result = await saveScoreDocument(id, payload, { expected: expected as number, accept: accept === true, userId: locals.user.id })
	if (result.ok) return json({ document: result.document })
	if (result.reason === 'missing') return json({ error: 'Document introuvable' }, { status: 404 })
	if (result.reason === 'practice') return json({ error: '« Travailler » suivrait moins bien cette feuille.', reason: result.reason, loss: result.loss }, { status: 409 })
	return json({ error: 'Quelqu’un a enregistré cette feuille entre-temps.', reason: result.reason, document: result.document }, { status: 409 })
}

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = validId(params.id)
	if (!id) return json({ error: 'ID invalide' }, { status: 400 })
	const access = await accessibleDocument(id, locals.user.id, locals.user.current_group_id, isAdmin(locals.user.role))
	if (!access) return json({ error: 'Document introuvable' }, { status: 404 })
	if (!canDeleteScoreDocument(locals.user, access)) {
		return json({ error: "Seul l'auteur de la feuille ou un administrateur du groupe peut la supprimer." }, { status: 403 })
	}
	await sql`DELETE FROM score_documents WHERE id = ${id}`
	return json({ success: true })
}
