import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { activityPatch } from '$lib/server/activities'
import { writeEventProgram } from '$lib/server/event-program'
import { resetAttendance, askAttendance } from '$lib/server/attendance'

async function getAccessibleEvent(id: number, locals: App.Locals) {
	if (!locals.user || !locals.user.current_group_id) return null
	const groupId = locals.user.current_group_id

	const [event] = await sql`
		SELECT e.*, (SELECT id FROM session_details WHERE event_id = e.id) AS session_id
		FROM calendar_events e
		WHERE id = ${id}
			AND (
				(group_id = ${groupId} AND type <> 'indisponibilite')
				OR
				(type = 'indisponibilite' AND user_id IN (
					SELECT user_id FROM user_groups WHERE group_id = ${groupId}
				))
			)
	`
	return event ?? null
}

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const event = await getAccessibleEvent(id, locals)
	if (!event) return json({ error: 'Événement introuvable.' }, { status: 404 })

	if (event.type === 'indisponibilite' && event.user_id !== locals.user.id) {
		return json({ error: 'Vous ne pouvez modifier que votre propre indisponibilité.' }, { status: 403 })
	}

	const body = await request.json()

	if ('session_id' in body) return json({ error: 'Le lien à une session ne se modifie pas.' }, { status: 409 })
	const personal = event.type === 'indisponibilite'
	const patch = await activityPatch(body, locals.user.current_group_id, id, personal)
	if ('error' in patch) return json({ error: patch.error }, { status: 400 })
	const { updates, songIds } = patch
	let moved = false
	const updated = await sql.begin(async (tx) => {
		const [current] = await tx`SELECT * FROM calendar_events WHERE id = ${id} FOR UPDATE`
		if (!current) return null
		moved = !!updates.date && updates.date !== current.date
		const [row] = Object.keys(updates).length
			? await tx`UPDATE calendar_events SET ${tx(updates)} WHERE id = ${id} RETURNING *`
			: [current]
		if (songIds) await writeEventProgram(tx, id, songIds)
		if (!personal && moved) row.attendance_requested = await resetAttendance(tx, id)
		return { ...row, session_id: event.session_id }
	})
	if (!updated) return json({ error: 'Événement introuvable.' }, { status: 404 })
	if (!personal && moved) {
		await askAttendance(id, locals.user.current_group_id, locals.user)
	}

	return json(updated)
}

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const event = await getAccessibleEvent(id, locals)
	if (!event) return json({ error: 'Événement introuvable.' }, { status: 404 })

	if (event.type === 'indisponibilite' && event.user_id !== locals.user.id) {
		return json({ error: 'Vous ne pouvez supprimer que votre propre indisponibilité.' }, { status: 403 })
	}

	// Toute session figure à l'agenda par cet événement : le supprimer seul la ferait
	// disparaître du calendrier. Il part avec la session (DELETE /api/sessions/[id]).
	if (event.session_id) {
		return json(
			{ error: 'Cet événement est celui d’une session : supprimez la session elle-même.' },
			{ status: 409 }
		)
	}

	const removed = await sql.begin(async (tx) => {
		await tx`SELECT id FROM calendar_events WHERE id = ${id} FOR UPDATE`
		return tx`DELETE FROM calendar_events WHERE id = ${id}
			AND NOT EXISTS (SELECT FROM session_details WHERE event_id = ${id}) RETURNING id`
	})
	if (!removed.length) return json({ error: 'Événement déjà lié ou supprimé.' }, { status: 409 })
	return json({ success: true })
}
