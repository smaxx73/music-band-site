import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { canDeleteGroupContent } from '$lib/types'
import {
	findSongAttachmentOwner,
	getSongAttachment,
	removeSongAttachment
} from '$lib/server/song-attachments'

function parseIds(params: { id: string; attachmentId: string }) {
	const songId = parseInt(params.id)
	const attachmentId = parseInt(params.attachmentId)
	return isNaN(songId) || isNaN(attachmentId) ? null : { songId, attachmentId }
}

/**
 * GET — le fichier, aux membres du groupe actif. Affiché par le lecteur PDF du navigateur,
 * ou téléchargé sous son nom d'origine avec `?download`.
 */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const ids = parseIds(params)
	if (!ids) return json({ error: 'ID invalide.' }, { status: 400 })

	const result = await getSongAttachment(locals.user.current_group_id, ids.songId, ids.attachmentId)
	if (!result.ok) return json({ error: result.error }, { status: result.status })

	const { file_name, mime_type, content } = result.value
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline'
	// Nom ASCII de repli, et le vrai nom encodé (RFC 6266) : accents et espaces passent.
	const asciiName = file_name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')

	return new Response(new Uint8Array(content), {
		headers: {
			'Content-Type': mime_type,
			'Content-Length': String(content.length),
			'Content-Disposition': `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file_name)}`,
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': 'private, no-store'
		}
	})
}

// Retrait : celui qui l'a déposé, ou un admin du groupe.
export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const groupId = locals.user.current_group_id
	if (!groupId) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const ids = parseIds(params)
	if (!ids) return json({ error: 'ID invalide.' }, { status: 400 })

	const owner = await findSongAttachmentOwner(groupId, ids.songId, ids.attachmentId)
	if (!owner.ok) return json({ error: owner.error }, { status: owner.status })
	if (!canDeleteGroupContent(locals.user, groupId, owner.value.uploaded_by_user_id)) {
		return json({ error: "Seuls celui qui l'a déposé et les admins du groupe peuvent retirer ce fichier." }, { status: 403 })
	}

	await removeSongAttachment(ids.songId, ids.attachmentId)
	return json({ success: true })
}
