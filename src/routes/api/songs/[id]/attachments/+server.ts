import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import {
	addSongAttachments,
	attachmentRequestTooLarge,
	listSongAttachments
} from '$lib/server/song-attachments'

// Fichiers joints à un morceau du groupe actif (PDF) : liste et dépôt, tout membre.

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const [song] = await sql`SELECT id FROM songs WHERE id = ${id} AND group_id = ${locals.user.current_group_id}`
	if (!song) return json({ error: 'Morceau introuvable.' }, { status: 404 })

	return json({ attachments: await listSongAttachments(id) })
}

// Multipart, un ou plusieurs champs `file`. Tous vérifiés avant d'en garder un seul.
export const POST: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	if (attachmentRequestTooLarge(request)) {
		return json({ error: 'Envoi trop volumineux : 20 Mo par fichier, 50 Mo par envoi.' }, { status: 413 })
	}
	if (!(request.headers.get('content-type') ?? '').includes('multipart/form-data')) {
		return json({ error: 'Content-Type multipart/form-data attendu.' }, { status: 400 })
	}

	let data: FormData
	try {
		data = await request.formData()
	} catch {
		return json({ error: 'Envoi invalide.' }, { status: 400 })
	}

	const result = await addSongAttachments(locals.user.current_group_id, locals.user.id, id, data.getAll('file'))
	if (!result.ok) return json({ error: result.error }, { status: result.status })
	return json({ attachments: result.value }, { status: 201 })
}
