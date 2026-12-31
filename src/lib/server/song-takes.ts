import sql from './db'
import {
	cancelGridRun, gridRunFinished, proposalOf, requestGridRun, sourceVersion, type AudioTake
} from './recording-grids'
import type { GridProposal, GridV1 } from '$lib/recording-grid'
import type { SongTakesState } from '$lib/recording-grid-state'
import { gatherTakes, type TakeGridInput, type TakesGrid } from '$lib/takes-grid'

// Ce que joue le groupe, d'après les prises d'un morceau : analyser celles qui ne l'ont pas été, puis les
// mettre ensemble (takes-grid.ts). Rien ne s'écrit ici, hors les analyses elles-mêmes : la grille commune
// se recalcule, et ne devient la référence que si un membre la valide (song-grids.ts).

/** Au-delà, les plus récentes : ce sont elles qui disent comment le morceau se joue aujourd'hui. */
const MAX_TAKES = 30

export type TakeRow = AudioTake & {
	take: number
	session_date: string
	/** Grille gardée par un membre, `null` si elle est d'un autre son. */
	saved_revision: number | null
	run_id: number | null
	/** Dernière analyse, quelle que soit son issue. */
	last_state: string | null
}

/** `only` : cette prise seule. */
export async function takesOf(songId: number, limit = MAX_TAKES, only: number | null = null): Promise<TakeRow[]> {
	const rows = await sql<(TakeRow & { saved_version: string | null; runs: { id: number; version: string }[] | null })[]>`
		SELECT r.id, r.song_id, r.file_path, r.file_hash, r.duration_s, r.trim_start_s, r.trim_end_s, r.enhanced_at,
			r.tempo_analysis, r.take, ses.date AS session_date, g.revision AS saved_revision, g.source_version AS saved_version,
			(SELECT jsonb_agg(jsonb_build_object('id', n.id, 'version', n.source_version) ORDER BY n.id DESC)
			 FROM recording_grid_runs n WHERE n.recording_id = r.id AND n.state = 'done') AS runs,
			(SELECT n.state FROM recording_grid_runs n WHERE n.recording_id = r.id ORDER BY n.id DESC LIMIT 1) AS last_state
		FROM recordings r JOIN sessions ses ON ses.id = r.session_id
		LEFT JOIN recording_grids g ON g.recording_id = r.id
		WHERE r.song_id = ${songId} AND r.file_path IS NOT NULL AND r.file_path != 'pending'
			${only === null ? sql`` : sql`AND r.id = ${only}`}
		ORDER BY ses.date DESC, r.take DESC LIMIT ${limit}
	`
	return rows.map(({ saved_version, runs, ...row }) => {
		const version = sourceVersion(row)
		return {
			...row,
			saved_revision: saved_version === version ? row.saved_revision : null,
			run_id: runs?.find((run) => run.version === version)?.id ?? null
		}
	})
}
/** Quelqu'un a gardé sa grille, ou l'analyse en a proposé une. */
export const ready = (take: TakeRow) => take.saved_revision !== null || take.run_id !== null

// --- Analyser ce qui manque ---

/** Le tempo du morceau, pour une prise où rien n'a été mesuré : celui de la fiche, sinon le plus courant de ses prises. */
export async function usualTempo(songId: number): Promise<number | null> {
	const [row] = await sql<{ bpm: number | null }[]>`
		SELECT coalesce(s.tempo_bpm, (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY (r.tempo_analysis->>'bpm')::float)
			FROM recordings r WHERE r.song_id = s.id AND r.tempo_analysis->>'kind' != 'unknown')) AS bpm
		FROM songs s WHERE s.id = ${songId}
	`
	return row?.bpm ?? null
}

type Job = { total: number; done: number; stopped: boolean; current: { take: number; run: number } | null }
const jobs = new Map<number, Job>()

/** Lance l'analyse des prises qui n'en ont pas. `false` : rien à faire, ou c'est déjà en route. */
export async function analyseTakes(songId: number, userId: number): Promise<boolean> {
	if (jobs.has(songId)) return false
	const job: Job = { total: 0, done: 0, stopped: false, current: null }
	jobs.set(songId, job)
	let missing: TakeRow[] = []
	let usual: number | null = null
	try {
		const takes = await takesOf(songId)
		missing = takes.filter((take) => !ready(take))
		usual = await usualTempo(songId)
	} finally {
		if (!missing.length) jobs.delete(songId)
	}
	if (!missing.length) return false
	job.total = missing.length
	void (async () => {
		// Une à la fois, demandée quand la précédente a fini : la reconnaissance d'un envoi, dans la même
		// file, passe entre deux prises au lieu d'attendre derrière toutes.
		for (const take of missing) {
			if (job.stopped) break
			try {
				const known = take.tempo_analysis && take.tempo_analysis.kind !== 'unknown'
				const asked = await requestGridRun(take, userId, known ? {} : { bpm: usual })
				if (asked.ok) {
					job.current = { take: take.id, run: asked.value.run.id }
					if (job.stopped) await cancelGridRun(take.id, asked.value.run.id)
					await gridRunFinished(asked.value.run.id)
				}
			} catch (error) {
				// Prise supprimée entre-temps, le plus souvent : les autres s'analysent quand même.
				console.error('[song-takes]', error)
			}
			job.current = null
			job.done++
		}
		jobs.delete(songId)
	})()
	return true
}

/** Arrête l'analyse des prises ; celles déjà lues le restent. */
export async function stopTakes(songId: number): Promise<void> {
	const job = jobs.get(songId)
	if (!job) return
	job.stopped = true
	if (job.current) await cancelGridRun(job.current.take, job.current.run)
}

// --- Les mettre ensemble ---

const KEPT_SONGS = 20
/** Un calcul un peu long par morceau : gardé tant que `key` ne change pas, pour les derniers morceaux ouverts. */
export function keepLatest<T>() {
	const kept = new Map<number, { key: string; value: Promise<T> }>()
	return (songId: number, key: string, compute: () => Promise<T>): Promise<T> => {
		const last = kept.get(songId)
		if (last?.key === key) return last.value
		const value = compute()
		kept.delete(songId)
		kept.set(songId, { key, value })
		if (kept.size > KEPT_SONGS) kept.delete(kept.keys().next().value!)
		value.catch(() => { if (kept.get(songId)?.value === value) kept.delete(songId) })
		return value
	}
}
const remember = keepLatest<TakesGrid | null>()

function commonOf(songId: number, takes: TakeRow[], base: number | null): Promise<TakesGrid | null> {
	const used = takes.filter(ready)
	return remember(songId, JSON.stringify([base, used.map((take) => [take.id, take.saved_revision, take.run_id])]), () => gather(used, base))
}

/** La grille de chaque prise lue : celle qu'un membre a gardée, sinon la dernière proposée. */
export async function gridsOf(takes: TakeRow[]): Promise<TakeGridInput[]> {
	const saved = takes.filter((take) => take.saved_revision !== null).map((take) => take.id)
	const runs = takes.filter((take) => take.saved_revision === null && take.run_id !== null).map((take) => take.run_id!)
	const [grids, proposals] = await Promise.all([
		saved.length ? sql<{ recording_id: number; document: GridV1 }[]>`SELECT recording_id, document FROM recording_grids WHERE recording_id = ANY(${saved})` : [],
		runs.length ? sql<{ recording_id: number; params: { meter: string; bpm: number | null }; proposal: GridProposal }[]>`
			SELECT recording_id, params, proposal FROM recording_grid_runs WHERE id = ANY(${runs}) AND state = 'done'` : []
	])
	return [
		...grids.map((row) => ({ id: row.recording_id, grid: row.document, saved: true })),
		...proposals.flatMap((row) => {
			const grid = proposalOf(row)
			return grid ? [{ id: row.recording_id, grid, saved: false }] : []
		})
	]
}

async function gather(takes: TakeRow[], base: number | null) {
	const inputs = await gridsOf(takes)
	// Dans l'ordre des prises : le résultat ne dépend pas de celui de la base.
	inputs.sort((a, b) => a.id - b.id)
	return gatherTakes(inputs, base, () => new Promise((done) => setImmediate(done)))
}

export async function songTakes(songId: number, base: number | null): Promise<SongTakesState> {
	const takes = await takesOf(songId)
	const job = jobs.get(songId)
	return {
		takes: takes.map((take) => ({
			id: take.id, take: take.take, session_date: take.session_date,
			state: ready(take) ? 'ready' as const : take.last_state === 'failed' ? 'failed' as const : 'missing' as const
		})),
		job: job && job.total ? { done: job.done, total: job.total, stopping: job.stopped } : null,
		common: job ? null : await commonOf(songId, takes, base)
	}
}
