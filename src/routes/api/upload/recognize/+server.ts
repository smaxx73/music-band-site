import { json } from '@sveltejs/kit'
import { unlink } from 'node:fs/promises'
import { allowedAudioMime, MAX_UPLOAD_SIZE, receiveMultipartAudio } from '$lib/server/upload-stream'
import { discard, lookup, stage } from '$lib/server/pending-takes'
import type { RequestHandler } from './$types'

export const POST: RequestHandler = async ({ locals, request }) => {
	const user = locals.user
	if (!user?.current_group_id) return json({ error: 'Non autorisé' }, { status: 401 })
	const file = await receiveMultipartAudio(request, {
		allowedMime: await allowedAudioMime(), maxSize: MAX_UPLOAD_SIZE
	})
	if (!file.ok) return json({ error: file.error }, { status: file.status })
	let id: string | null = null
	try {
		id = await stage(file, user.id, user.current_group_id)
		if (!id) return json({ error: 'Trop de fichiers en attente.' }, { status: 429 })
		return json({ id }, { status: 202 })
	} finally {
		if (!id) await unlink(file.tmpPath).catch(() => {})
	}
}

export const GET: RequestHandler = async ({ locals, url, request }) => {
	const user = locals.user
	if (!user?.current_group_id) return json({ error: 'Non autorisé' }, { status: 401 })
	const id = url.searchParams.get('id') ?? ''
	const entry = lookup(id, user.id, user.current_group_id)
	if (!entry) return json({ error: 'Fichier expiré.' }, { status: 404 })
	if (request.method === 'DELETE') {
		discard(id)
		return json({ success: true })
	}
	return json({ match: entry.match, failed: entry.failed, queued: !entry.started }, {
		status: entry.match === undefined && !entry.failed ? 202 : 200,
		headers: { 'cache-control': 'no-store' }
	})
}
export const DELETE = GET
