import sql from './db'
import { practiceSheet } from './practice'
import { songReference } from './song-grids'
import { gridsOf, keepLatest, ready, takesOf } from './song-takes'
import { sheetChoices, sheetTakes, type SheetChoice, type SheetTakes } from '$lib/sheet-choices'
import { decideBars } from '$lib/sheet-reference'
import type { SongGridV1 } from '$lib/song-grid'

// Choisir dans la feuille, d'après les prises : ce qu'elles jouent à chaque mesure (sheet-choices.ts), et ce que le groupe
// y décide, gardé avec les accords décidés du morceau (song_grids).

/** `revision` : la feuille d'où viennent les rangs de mesures. */
export type SheetChoicesState = { revision: number; counted: number; choices: SheetChoice[] }

/** Une demi-seconde de calcul pour une vingtaine de prises. */
const remember = keepLatest<SheetTakes>()

/** `null` : pas de feuille en mesures. Ne lance aucune analyse : seules comptent les prises déjà lues. */
export async function sheetChoicesOf(songId: number): Promise<SheetChoicesState | null> {
	const { saved, sheet } = await practiceSheet(songId)
	if (!saved || !sheet?.beats.length) return null
	const used = (await takesOf(songId)).filter(ready)
	const key = JSON.stringify([saved.id, saved.revision, used.map((take) => [take.id, take.saved_revision, take.run_id])])
	const takes = await remember(songId, key, async () => {
		const inputs = await gridsOf(used)
		// Dans l'ordre des prises : le résultat ne dépend pas de celui de la base.
		return sheetTakes(sheet, inputs.sort((a, b) => a.id - b.id), () => new Promise((done) => setImmediate(done)))
	})
	return { revision: saved.revision, counted: takes.counted, choices: sheetChoices(sheet, takes, (await songReference(songId))?.grid ?? null) }
}

type Outcome = { ok: true } | { ok: false; status: number; error: string }
const fail = (status: number, error: string) => ({ ok: false as const, status, error })

/**
 * Ce que la feuille dit dans ces mesures est décidé. `revision` : la feuille que le membre avait sous les yeux, choix
 * compris. La feuille elle-même s'écrit avant, par la voie ordinaire (score-documents.ts).
 */
export async function decideInSheet(songId: number, groupId: number, userId: number, body: { revision?: unknown; bars?: unknown }): Promise<Outcome> {
	const { revision, bars } = body
	if (!Number.isSafeInteger(revision) || !Array.isArray(bars) || !bars.length || bars.length > 1000 || !bars.every((bar) => Number.isSafeInteger(bar) && bar >= 0))
		return fail(400, 'Mesures ou version manquantes.')
	const { saved, sheet } = await practiceSheet(songId)
	return sql.begin(async (tx): Promise<Outcome> => {
		// Le morceau est verrouillé : deux choix simultanés passent l'un après l'autre.
		const [song] = await tx`SELECT 1 FROM songs WHERE id = ${songId} AND group_id = ${groupId} FOR UPDATE`
		if (!song) return fail(404, 'Morceau introuvable.')
		if (!saved || !sheet?.beats.length) return fail(404, 'Ce morceau n’a pas de feuille en mesures.')
		const [now] = await tx<{ revision: number }[]>`SELECT revision FROM score_documents WHERE id = ${saved.id} FOR SHARE`
		if (saved.revision !== revision || now?.revision !== revision) return fail(409, 'Quelqu’un vient de modifier la feuille.')
		if (bars.some((bar) => bar >= sheet.bars.length)) return fail(400, 'Mesure inconnue.')
		const [current] = await tx<{ document: SongGridV1 }[]>`SELECT document FROM song_grids WHERE song_id = ${songId}`
		const document = decideBars(sheet, current?.document ?? null, new Set(bars as number[]))
		if (!document) return fail(409, 'La feuille est à jour, mais les accords décidés du morceau lui ressemblent trop peu pour retenir ce choix. Revois-les dans « Décider d’après les prises ».')
		// Retouchée ici, elle n'est plus la copie d'une prise.
		await tx`
			INSERT INTO song_grids (song_id, document, recording_id, recording_revision, validated_by_user_id)
			VALUES (${songId}, ${tx.json(document as never)}, NULL, 0, ${userId})
			ON CONFLICT (song_id) DO UPDATE SET document = EXCLUDED.document, recording_id = NULL, recording_revision = 0,
				validated_by_user_id = EXCLUDED.validated_by_user_id, validated_at = now()
		`
		return { ok: true }
	})
}
