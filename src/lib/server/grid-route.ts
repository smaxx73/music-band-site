import { json } from '@sveltejs/kit'
import sql from './db'
import { findGridTarget, type AudioTake } from './recording-grids'

/** Commun aux routes de la grille et des pistes séparées : tout membre du groupe actif, sur une prise qui a du son. */
export async function resolveGrid(
	locals: App.Locals, rawId: string
): Promise<{ take: AudioTake; userId: number } | { response: Response }> {
	if (!locals.user) return { response: json({ error: 'Non autorisé' }, { status: 401 }) }
	if (!locals.user.current_group_id) return { response: json({ error: 'Aucun groupe actif.' }, { status: 403 }) }
	const id = Number(rawId)
	if (!Number.isSafeInteger(id)) return { response: json({ error: 'ID invalide.' }, { status: 400 }) }
	const found = await findGridTarget(id, locals.user.current_group_id)
	if (!found.ok) return { response: json({ error: found.error }, { status: found.status }) }
	return { take: found.value, userId: locals.user.id }
}

/** Commun aux routes de grille d'un morceau : tout membre du groupe actif. */
export async function songScope(
	locals: App.Locals, rawId: string
): Promise<{ songId: number; groupId: number; userId: number } | { response: Response }> {
	if (!locals.user) return { response: json({ error: 'Non autorisé' }, { status: 401 }) }
	const groupId = locals.user.current_group_id
	if (!groupId) return { response: json({ error: 'Aucun groupe actif.' }, { status: 403 }) }
	const songId = Number(rawId)
	if (!Number.isSafeInteger(songId)) return { response: json({ error: 'ID invalide.' }, { status: 400 }) }
	const [song] = await sql`SELECT 1 FROM songs WHERE id = ${songId} AND group_id = ${groupId}`
	if (!song) return { response: json({ error: 'Morceau introuvable.' }, { status: 404 }) }
	return { songId, groupId, userId: locals.user.id }
}
