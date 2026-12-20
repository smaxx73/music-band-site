import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { getGroupPhoto } from '$lib/server/groups'

/**
 * GET — la photo du groupe, à ses membres : contrairement au logo, elle n'est pas publique.
 * Le dépôt et le retrait sont des actions de `/group`.
 */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const result = await getGroupPhoto(locals.user, id)
	if (!result.ok) return json({ error: result.error }, { status: result.status })

	return new Response(new Uint8Array(result.value), {
		headers: {
			'Content-Type': 'image/jpeg',
			'Content-Length': String(result.value.length),
			'X-Content-Type-Options': 'nosniff',
			// Une URL versionnée (`?v=`) ne change jamais de contenu ; cache privé, rien n'est public.
			'Cache-Control': url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, max-age=300'
		}
	})
}
