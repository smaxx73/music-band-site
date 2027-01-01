import type { RequestHandler } from './$types'
import { open, unlink } from 'fs/promises'
import { Readable } from 'stream'
import { json } from '@sveltejs/kit'
import { AttemptLimiter } from '$lib/server/attempt-limiter'
import { MAX_PACK_BYTES, assembleVideo, videoQueueFull } from '$lib/server/review-video'

const limiter = new AttemptLimiter(12, 60 * 60_000)

/** Assemble les images du bilan, dessinées par le navigateur (`src/lib/frame-pack.ts`), en un MP4 rendu aussitôt et effacé. */
export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!request.body || request.headers.get('content-type') !== 'application/octet-stream') return json({ error: 'Images attendues.' }, { status: 400 })
	if (Number(request.headers.get('content-length')) > MAX_PACK_BYTES) return json({ error: 'Vidéo trop lourde.' }, { status: 413 })
	const key = String(locals.user.id)
	if (limiter.waitMs(key) > 0) return json({ error: 'Trop de vidéos à la suite. Réessaie dans une heure.' }, { status: 429 })
	if (videoQueueFull()) return json({ error: 'D’autres vidéos sont en préparation. Réessaie dans une minute.' }, { status: 503 })
	limiter.take(key)

	let path: string
	try {
		path = await assembleVideo(Readable.fromWeb(request.body as import('stream/web').ReadableStream<Uint8Array>))
	} catch (err) {
		console.error('Vidéo du bilan :', err instanceof Error ? err.message : err)
		return json({ error: 'La vidéo n’a pas pu être assemblée.' }, { status: 422 })
	}
	// Effacé dès qu'il est ouvert : il se lit jusqu'au bout, et rien ne reste si le navigateur s'en va.
	const file = await open(path).finally(() => unlink(path).catch(() => {}))
	const { size } = await file.stat()
	return new Response(Readable.toWeb(file.createReadStream()) as ReadableStream, {
		headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
	})
}
