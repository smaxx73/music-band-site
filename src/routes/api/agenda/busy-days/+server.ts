import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { setBusyDay } from '$lib/server/attendance'

// PATCH /api/agenda/busy-days { date, busy } → lève ou rétablit, pour le membre connecté, le
// signal « pris ce jour-là » que ses réponses « Présent » ailleurs donnent dans ses groupes.
export const PATCH: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	const groupId = locals.user.current_group_id
	if (!groupId) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const body = await request.json().catch(() => null)
	const date = body?.date
	// Aller-retour par Date : « 2026-02-31 » a la bonne forme, et Postgres le refuserait.
	const parsed = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null
	if (!parsed || isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
		return json({ error: 'Date invalide.' }, { status: 400 })
	}
	if (typeof body.busy !== 'boolean') return json({ error: 'busy doit être un booléen.' }, { status: 400 })

	const result = await setBusyDay(locals.user.id, groupId, date, body.busy)
	if (!result.ok) return json({ error: result.error }, { status: result.status })
	return json(result.value)
}
