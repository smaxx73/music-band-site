import sql from './db'
import { parseGrid, type GridV1 } from '$lib/recording-grid'
import type { SongReference } from '$lib/recording-grid-state'
import { songGridFrom, type SongGridV1 } from '$lib/song-grid'

// Grille de référence d'un morceau : une copie de celle d'une prise, ou ce que ses prises ont en commun
// (song-takes.ts), qu'un membre déclare juste.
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
		const missing = unfit(saved.document)
		if (missing) return fail(400, missing)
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

/** Ce qui manque à une grille pour servir de référence. */
function unfit(grid: GridV1): string | null {
	if (grid.parts.some((part) => part.review === 'suggested')) return 'Il reste des sections à valider dans cette grille.'
	return grid.bars.some((bar) => bar.meter) ? null : 'Cette grille n’a pas de mesures.'
}

/**
 * La grille commune à plusieurs prises, telle que le membre l'a tranchée, devient celle du morceau.
 * `replaces` : la date de la référence qu'il avait sous les yeux, `null` s'il n'y en avait pas.
 */
export async function validateTakesGrid(
	songId: number, groupId: number, userId: number, body: { document?: unknown; takes?: unknown; replaces?: unknown }
): Promise<Outcome> {
	const { takes, replaces } = body
	if (!Number.isSafeInteger(takes) || (takes as number) < 2 || (takes as number) > 1000) return fail(400, 'Nombre de prises incorrect.')
	if (replaces !== null && typeof replaces !== 'string') return fail(400, 'Référence remplacée manquante.')
	const read = parseGrid(body.document)
	if ('error' in read) return fail(400, read.error)
	const missing = unfit(read.grid)
	if (missing) return fail(400, missing)
	const document = { ...songGridFrom(read.grid), takes: takes as number }
	const outcome = await sql.begin(async (tx) => {
		// Le morceau est verrouillé : deux validations simultanées passent l'une après l'autre.
		const [song] = await tx`SELECT 1 FROM songs WHERE id = ${songId} AND group_id = ${groupId} FOR UPDATE`
		if (!song) return fail(404, 'Morceau introuvable.')
		const [current] = await tx<{ validated_at: Date | string }[]>`SELECT validated_at FROM song_grids WHERE song_id = ${songId}`
		const seen = current ? new Date(current.validated_at).getTime() : null
		if (seen !== (replaces === null ? null : new Date(replaces as string).getTime()))
			return fail(409, 'La grille de référence a changé entre-temps. Recharge la page pour la voir.')
		await tx`
			INSERT INTO song_grids (song_id, document, recording_id, recording_revision, validated_by_user_id)
			VALUES (${songId}, ${tx.json(document as never)}, NULL, 0, ${userId})
			ON CONFLICT (song_id) DO UPDATE SET document = EXCLUDED.document, recording_id = NULL, recording_revision = 0,
				validated_by_user_id = EXCLUDED.validated_by_user_id, validated_at = now()
		`
		return null
	})
	return outcome ?? { ok: true, value: (await songReference(songId))! }
}

export async function removeSongGrid(songId: number): Promise<void> {
	await sql`DELETE FROM song_grids WHERE song_id = ${songId}`
}
