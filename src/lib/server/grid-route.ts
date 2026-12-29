import { json } from '@sveltejs/kit'
import { findGridTarget } from './recording-grids'

type Target = Extract<Awaited<ReturnType<typeof findGridTarget>>, { ok: true }>['value']

/** Commun aux routes de la grille : tout membre du groupe actif, sur une prise qui a du son. */
export async function resolveGrid(
	locals: App.Locals, rawId: string
): Promise<{ take: Target; userId: number } | { response: Response }> {
	if (!locals.user) return { response: json({ error: 'Non autorisé' }, { status: 401 }) }
	if (!locals.user.current_group_id) return { response: json({ error: 'Aucun groupe actif.' }, { status: 403 }) }
	const id = Number(rawId)
	if (!Number.isSafeInteger(id)) return { response: json({ error: 'ID invalide.' }, { status: 400 }) }
	const found = await findGridTarget(id, locals.user.current_group_id)
	if (!found.ok) return { response: json({ error: found.error }, { status: found.status }) }
	return { take: found.value, userId: locals.user.id }
}
