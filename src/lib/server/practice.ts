import type { PendingQuery, Row } from 'postgres'
import sql from './db'
import type { ScoreBlock } from './score-documents'
import { gridsOf, ready, takesOf } from './song-takes'
import { readMeasuredSheet, type MeasuredSheet } from '$lib/measured-sheet'
import { followTake, sheetLoss, type SheetLoss, type TakeTiming } from '$lib/practice'

// « Travailler » : la feuille de répétition d'un morceau, suivie sur une de ses prises. Rien ne s'écrit
// ici : la feuille vient de score_documents, le temps de la prise de sa grille (recording-grids.ts).

/** Plus large que « Ce qu'on joue » : on peut vouloir retravailler une vieille prise. */
const MAX_TAKES = 200

/** En SQL, la même question que `isMeasured` (chordpro.ts). Les seuls blocs ChordPro : l'ABC écrit aussi `|[CEG]`. */
export const hasMeasuredSheet = (songId: PendingQuery<Row[]>) => sql`EXISTS (
	SELECT 1 FROM score_documents d CROSS JOIN LATERAL jsonb_array_elements(d.manifest) block
	WHERE d.song_id = ${songId} AND block->>'type' = 'chordpro'
	  AND d.contents->>(block->>'id') ~ '\\|[ \\t]*\\[[^]\\n]+\\]'
)`

export type PracticeTake = {
	id: number
	take: number
	session_date: string
	duration_s: number | null
	/** Ses mesures sont connues : la feuille peut la suivre. */
	ready: boolean
}

/** Une version enregistrée de la feuille, et la source de ses blocs ChordPro, dans l'ordre où elle se lit. */
export type SavedSheet = { id: number; revision: number; sources: string[] }

/** La feuille du morceau, si elle est écrite en mesures. `saved` : la version lue, même sans mesures ; `null` sans feuille. */
export async function practiceSheet(songId: number): Promise<{ saved: SavedSheet | null; sheet: MeasuredSheet | null }> {
	const [row] = await sql<(SheetText & { id: number; revision: number })[]>`
		SELECT id, revision, manifest, contents FROM score_documents WHERE song_id = ${songId}
	`
	return { saved: row ? { id: row.id, revision: row.revision, sources: blocksOf(row).map((block) => block.source) } : null, sheet: row ? measuredSheet(row) : null }
}

type SheetText = { manifest: ScoreBlock[]; contents: Record<string, string> }
const blocksOf = ({ manifest, contents }: SheetText) =>
	manifest.filter((block) => block.type === 'chordpro').map(({ id, label }) => ({ label, source: contents[id] ?? '' }))
const measuredSheet = (text: SheetText) => readMeasuredSheet(blocksOf(text))

/** Avant d'enregistrer : ce que « Travailler » perdrait, sur la prise qu'il ouvre d'office. */
export async function practiceLoss(songId: number, before: SheetText, after: SheetText): Promise<SheetLoss | null> {
	const [was, now] = [measuredSheet(before), measuredSheet(after)]
	if (!was?.beats.length) return null
	const { current, timing } = await practiceTake(songId, was, null)
	const next = current && now?.beats.length ? (await practiceTake(songId, now, current.id)).timing : null
	return sheetLoss(was, now, current && { take: current.take, before: timing, after: next })
}

export async function practiceTake(songId: number, sheet: MeasuredSheet, wanted: number | null): Promise<{
	takes: PracticeTake[]
	current: PracticeTake | null
	timing: TakeTiming | null
}> {
	const rows = await takesOf(songId, MAX_TAKES)
	const [reference] = await sql<{ id: number }[]>`
		SELECT id FROM recordings WHERE song_id = ${songId} AND status = 'Référence' AND file_path IS NOT NULL ORDER BY id DESC LIMIT 1
	`
	// La prise demandée, sinon celle de référence, sinon la plus récente qu'on sache suivre.
	const row = rows.find((take) => take.id === wanted)
		?? rows.find((take) => take.id === reference?.id && ready(take))
		?? rows.find(ready) ?? rows[0] ?? null
	const [read] = row && ready(row) ? await gridsOf([row]) : []
	const takes = rows.map((take) => ({
		id: take.id, take: take.take, session_date: take.session_date, duration_s: take.duration_s, ready: ready(take)
	}))
	return {
		takes,
		current: takes.find((take) => take.id === row?.id) ?? null,
		timing: read ? followTake(sheet, read.grid) : null
	}
}
