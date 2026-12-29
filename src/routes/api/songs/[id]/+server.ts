import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { deleteSong } from '$lib/server/songs'
import { parseSongTempo } from '$lib/tempo'

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const [song] = await sql`
		SELECT s.*, COUNT(r.id)::int AS take_count
		FROM songs s
		LEFT JOIN recordings r ON r.song_id = s.id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
		GROUP BY s.id
	`

	if (!song) return json({ error: 'Morceau introuvable.' }, { status: 404 })

	return json(song)
}

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const body = await request.json()

	const validStatuses = ['en_apprentissage', 'proposition_de_travail', 'au_repertoire', 'abandonne']
	if (body.status !== undefined && !validStatuses.includes(body.status)) {
		return json({ error: 'Statut invalide.' }, { status: 400 })
	}
	if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim())) {
		return json({ error: 'Le titre ne peut pas être vide.' }, { status: 400 })
	}

	const updates: Record<string, string | number | null> = {}
	if (body.title !== undefined) updates.title = (body.title as string).trim()
	if ('composer' in body)
		updates.composer =
			typeof body.composer === 'string' && body.composer.trim() ? body.composer.trim() : null
	if ('key' in body)
		updates.key = typeof body.key === 'string' && body.key.trim() ? body.key.trim() : null
	if ('release_year' in body) {
		const value = parseNullableInt(body.release_year)
		if (value === INVALID) return json({ error: 'Année de sortie invalide.' }, { status: 400 })
		updates.release_year = value
	}
	if ('original_artist' in body)
		updates.original_artist =
			typeof body.original_artist === 'string' && body.original_artist.trim()
				? body.original_artist.trim()
				: null
	if ('reference_duration_s' in body) {
		const value = parseNullableInt(body.reference_duration_s)
		if (value === INVALID) return json({ error: 'Durée de référence invalide.' }, { status: 400 })
		updates.reference_duration_s = value
	}
	// Les trois champs se tiennent : les envoyer à moitié laisserait une fiche incohérente.
	if ('tempo_kind' in body) {
		const parsed = parseSongTempo(body.tempo_kind, body.tempo_bpm, body.tempo_count)
		if (!parsed.ok) return json({ error: parsed.error }, { status: 400 })
		Object.assign(updates, parsed.tempo)
	}
	if ('lyrics' in body)
		updates.lyrics = typeof body.lyrics === 'string' && body.lyrics.trim() ? body.lyrics.trim() : null
	if ('music_notes' in body)
		updates.music_notes =
			typeof body.music_notes === 'string' && body.music_notes.trim() ? body.music_notes.trim() : null
	if (body.status !== undefined) updates.status = body.status as string

	if (Object.keys(updates).length === 0) {
		return json({ error: 'Aucun champ à modifier.' }, { status: 400 })
	}

	try {
		const [song] = await sql`
			UPDATE songs SET ${sql(updates)}
			WHERE id = ${id} AND group_id = ${locals.user.current_group_id}
			RETURNING *
		`
		if (!song) return json({ error: 'Morceau introuvable.' }, { status: 404 })
		return json(song)
	} catch (err) {
		if (isUniqueViolation(err)) {
			return json({ error: 'Ce titre existe déjà dans ce groupe.' }, { status: 409 })
		}
		throw err
	}
}

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const id = parseInt(params.id)
	if (isNaN(id)) return json({ error: 'ID invalide.' }, { status: 400 })

	const result = await deleteSong(locals.user.current_group_id, id)
	if (!result.ok) return json({ error: result.error }, { status: result.status })

	return json({ success: true })
}

function isUniqueViolation(err: unknown): boolean {
	return (
		typeof err === 'object' &&
		err !== null &&
		'code' in err &&
		(err as { code: string }).code === '23505'
	)
}

const INVALID = Symbol('invalid')

/** Accepte un entier positif, une chaîne vide/absente/null (→ null), ou signale l'erreur. */
function parseNullableInt(value: unknown): number | null | typeof INVALID {
	if (value === undefined || value === null || value === '') return null
	const n = typeof value === 'number' ? value : Number(value)
	if (!Number.isInteger(n) || n < 0) return INVALID
	return n
}
