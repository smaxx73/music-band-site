import sql from './db'
import type { GridV1 } from '$lib/recording-grid'
import type { SongReference } from '$lib/recording-grid-state'
import { songGridFrom, type SongGridV1 } from '$lib/song-grid'

// Grille de référence d'un morceau : une copie de celle d'une prise, qu'un membre déclare juste.
// Aucune analyse ne l'écrit, et retoucher la prise ensuite ne la change pas.

export async function songReference(songId: number): Promise<SongReference | null> {
	const [row] = await sql<{
		document: SongGridV1; recording_revision: number; validated_at: string; validated_by_user_id: number | null
		validated_by: string | null; recording_id: number | null; take: number; session_date: string
	}[]>`
		SELECT g.document, g.recording_revision, g.validated_at, g.validated_by_user_id, u.display_name AS validated_by,
			r.id AS recording_id, r.take, ses.date AS session_date
		FROM song_grids g
		LEFT JOIN users u ON u.id = g.validated_by_user_id
		LEFT JOIN recordings r ON r.id = g.recording_id AND r.song_id = g.song_id
		LEFT JOIN sessions ses ON ses.id = r.session_id
		WHERE g.song_id = ${songId}
	`
	return row ? {
		grid: row.document,
		recording: row.recording_id ? { id: row.recording_id, take: row.take, session_date: row.session_date } : null,
		revision: row.recording_revision,
		validated_by_user_id: row.validated_by_user_id, validated_by: row.validated_by, validated_at: row.validated_at
	} : null
}

type Outcome = { ok: true; value: SongReference } | { ok: false; status: number; error: string }
const fail = (status: number, error: string) => ({ ok: false as const, status, error })

/**
 * La grille enregistrée de cette prise devient celle du morceau, en remplaçant la précédente.
 * `revision` : la version que le membre avait sous les yeux.
 */
export async function validateSongGrid(
	songId: number, groupId: number, userId: number, body: { recording_id?: unknown; revision?: unknown }
): Promise<Outcome> {
	const { recording_id, revision } = body
	if (!Number.isSafeInteger(recording_id) || !Number.isSafeInteger(revision)) return fail(400, 'Prise ou version manquante.')
	const [song] = await sql`SELECT 1 FROM songs WHERE id = ${songId} AND group_id = ${groupId}`
	if (!song) return fail(404, 'Morceau introuvable.')
	const outcome = await sql.begin(async (tx) => {
		const [saved] = await tx<{ document: GridV1; revision: number }[]>`
			SELECT g.document, g.revision FROM recording_grids g JOIN recordings r ON r.id = g.recording_id
			WHERE g.recording_id = ${recording_id as number} AND r.song_id = ${songId} FOR SHARE
		`
		if (!saved) return fail(404, 'Cette prise n’a pas de grille enregistrée pour ce morceau.')
		if (saved.revision !== revision) return fail(409, 'La grille de la prise a changé entre-temps. Relis-la avant de la valider.')
		if (saved.document.parts.some((part) => part.review === 'suggested')) return fail(400, 'Il reste des sections à valider dans cette grille.')
		if (!saved.document.bars.some((bar) => bar.meter)) return fail(400, 'Cette grille n’a pas de mesures.')
		await tx`
			INSERT INTO song_grids (song_id, document, recording_id, recording_revision, validated_by_user_id)
			VALUES (${songId}, ${tx.json(songGridFrom(saved.document) as never)}, ${recording_id as number}, ${revision as number}, ${userId})
			ON CONFLICT (song_id) DO UPDATE SET document = EXCLUDED.document, recording_id = EXCLUDED.recording_id,
				recording_revision = EXCLUDED.recording_revision, validated_by_user_id = EXCLUDED.validated_by_user_id, validated_at = now()
		`
		return null
	})
	return outcome ?? { ok: true, value: (await songReference(songId))! }
}

export async function removeSongGrid(songId: number): Promise<void> {
	await sql`DELETE FROM song_grids WHERE song_id = ${songId}`
}
