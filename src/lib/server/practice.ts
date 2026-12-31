import type { PendingQuery, Row } from 'postgres'
import sql from './db'
import { gridsOf, ready, takesOf } from './song-takes'
import { readMeasuredSheet, type MeasuredSheet } from '$lib/measured-sheet'
import { followTake, sheetLoss, type SheetLoss, type TakeTiming } from '$lib/practice'
import type { SheetContent } from '$lib/types'

// L'écran « Jouer » : la feuille de répétition d'un morceau, suivie sur une de ses prises. Rien ne s'écrit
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

/** La feuille telle qu'enregistrée, et sa version. */
export type SavedSheet = SheetContent & { id: number; revision: number }

/** La feuille du morceau, si elle est écrite en mesures. `saved` : la version lue, même sans mesures ; `null` sans feuille. */
export async function practiceSheet(songId: number): Promise<{ saved: SavedSheet | null; sheet: MeasuredSheet | null }> {
	const [row] = await sql<SavedSheet[]>`
		SELECT id, revision, manifest, contents FROM score_documents WHERE song_id = ${songId}
	`
	return { saved: row ? { ...row } : null, sheet: row ? measuredSheet(row) : null }
}

const measuredSheet = ({ manifest, contents }: SheetContent) =>
	readMeasuredSheet(manifest.filter((block) => block.type === 'chordpro').map(({ id, label }) => ({ label, source: contents[id] ?? '' })))

/** Avant d'enregistrer : ce que « Jouer » perdrait, sur la prise qu'il ouvre d'office. */
export async function practiceLoss(songId: number, before: SheetContent, after: SheetContent): Promise<SheetLoss | null> {
	const [was, now] = [measuredSheet(before), measuredSheet(after)]
	if (!was?.beats.length) return null
	const { current, timing } = await practiceTake(songId, was, null)
	const next = current && now?.beats.length ? (await practiceTake(songId, now, current.id)).timing : null
	return sheetLoss(was, now, current && { take: current.take, before: timing, after: next })
}

/** Pour relire une feuille à l'oreille : la prise qu'elle suit le mieux, et non la dernière. */
async function closestTake(sheet: MeasuredSheet, rows: Awaited<ReturnType<typeof takesOf>>): Promise<number | null> {
	let best: { id: number; match: number } | null = null
	for (const { id, grid } of await gridsOf(rows)) {
		const match = followTake(sheet, grid)?.match ?? 0
		if (match > (best?.match ?? 0)) best = { id, match }
		// Une vingtaine de millisecondes par prise : laisser passer les autres requêtes.
		await new Promise((done) => setImmediate(done))
	}
	return best?.id ?? null
}

export async function practiceTake(songId: number, sheet: MeasuredSheet, wanted: number | 'none' | 'closest' | null): Promise<{
	takes: PracticeTake[]
	current: PracticeTake | null
	timing: TakeTiming | null
}> {
	const rows = await takesOf(songId, MAX_TAKES)
	const [reference] = await sql<{ id: number }[]>`
		SELECT id FROM recordings WHERE song_id = ${songId} AND status = 'Référence' AND file_path IS NOT NULL ORDER BY id DESC LIMIT 1
	`
	// La prise demandée, sinon celle de référence, sinon la plus récente qu'on sache suivre, sinon aucune.
	const closest = wanted === 'closest' ? await closestTake(sheet, rows.filter(ready)) : null
	const row = wanted === 'none' ? null : rows.find((take) => take.id === (closest ?? wanted))
		?? rows.find((take) => take.id === reference?.id && ready(take))
		?? rows.find(ready) ?? null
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

/** Pour la page d'une prise : la feuille de son morceau et le temps que cette prise lui donne, sans les autres prises. */
export async function followedSheet(songId: number, recordingId: number): Promise<{ sheet: MeasuredSheet | null; ready: boolean; timing: TakeTiming | null }> {
	const { sheet } = await practiceSheet(songId)
	if (!sheet?.beats.length) return { sheet: null, ready: false, timing: null }
	const [take] = await takesOf(songId, 1, recordingId)
	const [read] = take && ready(take) ? await gridsOf([take]) : []
	return { sheet, ready: !!read, timing: read ? followTake(sheet, read.grid) : null }
}
