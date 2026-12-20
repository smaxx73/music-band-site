import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { dismissAnnouncement, findAnnouncement } from '$lib/server/announcements'

// Fermer une annonce, pour le compte connecté. Un id inconnu répond 404 : la table ne garde
// que des annonces qui existent.
export const POST: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!findAnnouncement(params.id)) return json({ error: 'Annonce introuvable.' }, { status: 404 })

	await dismissAnnouncement(locals.user.id, params.id)
	return json({ success: true }, { status: 201 })
}
