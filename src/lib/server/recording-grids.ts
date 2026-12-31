import { createHash } from 'crypto'
import { stat } from 'fs/promises'
import type { TransactionSql } from 'postgres'
import sql from './db'
import { readHarmony } from './music'
import { songReference } from './song-grids'
import { audioPath, originalAudioPath, stemPath } from './storage'
import { STEMS } from '$lib/stems'
import {
	gridFromProposal, meterFrom, meterLabel, parseGrid, pulsesOf, translateGrid,
	type GridProposal, type GridV1, type Meter
} from '$lib/recording-grid'
import { TEMPO_MAX_BPM, TEMPO_MIN_BPM, type TakeTempo } from '$lib/tempo'
import type { GridRun, GridState } from '$lib/recording-grid-state'

// Grille d'une prise : ce que l'analyse propose (`recording_grid_runs`) et ce que les membres
// gardent (`recording_grids`) ne se mélangent pas. Seul un enregistrement écrit la grille.

/** À changer avec harmony.py : une proposition d'une ancienne version se recalcule. */
const ANALYSIS_VERSION = 7

export type AudioTake = {
	id: number
	song_id: number
	file_path: string | null
	file_hash: string | null
	duration_s: number | null
	trim_start_s: number | null
	trim_end_s: number | null
	enhanced_at: Date | null
	tempo_analysis: TakeTempo | null
}
type Outcome<T> = { ok: true; value: T } | { ok: false; status: number; error: string }
const fail = (status: number, error: string) => ({ ok: false as const, status, error })

/** La prise, si elle est au groupe actif et qu'elle a une piste audio posée. */
export async function findGridTarget(id: number, groupId: number): Promise<Outcome<AudioTake>> {
	const [row] = await sql<AudioTake[]>`
		SELECT r.id, r.song_id, r.file_path, r.file_hash, r.duration_s, r.trim_start_s, r.trim_end_s, r.enhanced_at, r.tempo_analysis
		FROM recordings r JOIN sessions ses ON ses.id = r.session_id
		WHERE r.id = ${id} AND ses.group_id = ${groupId}
	`
	if (!row) return fail(404, 'Prise introuvable.')
	if (!row.file_path || row.file_path === 'pending') return fail(400, 'Cette prise n’a pas de piste audio.')
	return { ok: true, value: row }
}

type Sound = Pick<AudioTake, 'file_hash' | 'duration_s' | 'trim_start_s' | 'trim_end_s'>

/** Le son dont les millisecondes de la grille sont le temps. L'amélioration du son ne le décale pas. */
export function sourceVersion(take: Sound): string {
	const parts = [take.file_hash, take.duration_s, take.trim_start_s, take.trim_end_s]
	return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24)
}

/** Les pistes séparées de ce son, si quelqu'un les a demandées (recording-stems.ts). */
async function stemFiles(id: number, version: string): Promise<Record<string, string> | null> {
	const [row] = await sql`SELECT 1 FROM recording_stems WHERE recording_id = ${id} AND state = 'done' AND source_version = ${version}`
	if (!row) return null
	const paths = STEMS.map((stem) => stemPath(id, stem))
	const present = await Promise.all(paths.map((path) => stat(path).then((file) => file.size > 0, () => false)))
	return present.every(Boolean) ? Object.fromEntries(STEMS.map((stem, i) => [stem, paths[i]])) : null
}

// --- Analyses ---

/** `empty` : l'analyse a tourné, la prise n'a rien donné. */
export type GridOutcome = 'done' | 'empty' | 'failed' | 'stopped'

/** Calculs en cours dans ce processus : ce qui est « en cours » en base sans être ici a été interrompu. */
const running = new Map<number, { control: AbortController; finished: Promise<GridOutcome> }>()

/** Analyses en attente ou en cours dans ce processus, tous groupes confondus. */
export const activeGridRuns = () => [...running.keys()]

type RunRow = {
	id: number
	state: GridRun['state']
	source_version: string
	/** `stems` : lue sur les pistes séparées. Absent des analyses d'avant elles. */
	params: { meter: string; bpm: number | null; stems?: boolean }
	proposal: GridProposal | null
	error: string | null
	requested_by: string | null
	created_at: string
}

async function lastRun(recordingId: number, runId?: number): Promise<RunRow | null> {
	const [row] = await sql<RunRow[]>`
		SELECT n.id, n.state, n.source_version, n.params, n.proposal, n.error, n.created_at, u.display_name AS requested_by
		FROM recording_grid_runs n LEFT JOIN users u ON u.id = n.requested_by_user_id
		WHERE n.recording_id = ${recordingId} ${runId ? sql`AND n.id = ${runId}` : sql``}
		ORDER BY n.id DESC LIMIT 1
	`
	if (!row) return null
	if ((row.state === 'queued' || row.state === 'running') && !running.has(row.id)) {
		// Cinq secondes de répit : une analyse demandée à l'instant n'est pas encore dans `running`.
		const message = 'L’analyse a été interrompue. Relance-la.'
		const [dropped] = await sql`
			UPDATE recording_grid_runs SET state = 'failed', error = ${message}, finished_at = now()
			WHERE id = ${row.id} AND state IN ('queued', 'running') AND created_at < now() - interval '5 seconds'
			RETURNING id
		`
		if (dropped) Object.assign(row, { state: 'failed', error: message })
	}
	return row
}

const publicRun = (row: RunRow): GridRun => ({
	id: row.id, state: row.state, error: row.error, meter: row.params.meter, bpm: row.params.bpm,
	requested_by: row.requested_by, created_at: row.created_at
})

export function proposalOf(row: Pick<RunRow, 'params' | 'proposal'>): GridV1 | null {
	const meter = meterFrom(row.params.meter)
	return row.proposal && meter ? gridFromProposal(row.proposal, meter) : null
}

export async function gridState(take: AudioTake): Promise<GridState> {
	const version = sourceVersion(take)
	const [[saved], run, reference, stems] = await Promise.all([
		sql<{ source_version: string; revision: number; document: GridV1; based_on_run_id: number | null; updated_by: string | null; updated_at: string }[]>`
			SELECT g.source_version, g.revision, g.document, g.based_on_run_id, g.updated_at, u.display_name AS updated_by
			FROM recording_grids g LEFT JOIN users u ON u.id = g.updated_by_user_id
			WHERE g.recording_id = ${take.id}
		`,
		lastRun(take.id),
		songReference(take.song_id),
		stemFiles(take.id, version)
	])
	const fresh = run?.state === 'done' && run.source_version === version && (!saved || run.id > (saved.based_on_run_id ?? 0))
	return {
		source_version: version,
		revision: saved?.revision ?? 0,
		grid: saved?.document ?? null,
		stale: !!saved && saved.source_version !== version,
		updated_by: saved?.updated_by ?? null,
		updated_at: saved?.updated_at ?? null,
		run: run ? publicRun(run) : null,
		song_id: take.song_id,
		reference,
		stems_unused: !!stems && run?.state === 'done' && !run.params.stems,
		proposal: fresh ? proposalOf(run) : null
	}
}

export async function gridRun(recordingId: number, runId: number): Promise<GridRun | null> {
	const row = await lastRun(recordingId, runId)
	return row && publicRun(row)
}

type RunParams = { meter: string; bpm: number | null; stems?: boolean }
/** Ce son, ces réglages, cette version du calcul. */
export const analysisKey = (version: string, { meter, bpm, stems }: RunParams) =>
	createHash('sha256').update(JSON.stringify([ANALYSIS_VERSION, version, { meter, bpm, stems }])).digest('hex').slice(0, 24)

/** Demande une analyse. La même, déjà en route ou déjà faite, n'est pas recalculée, sauf `redo`. */
export async function requestGridRun(
	take: AudioTake, userId: number | null, raw: { meter?: unknown; bpm?: unknown }, { nice = 0, redo = false } = {}
): Promise<Outcome<{ run: GridRun; created: boolean }>> {
	const meter: Meter | null = meterFrom(raw.meter ?? '4/4')
	if (!meter) return fail(400, 'Signature inconnue.')
	const measured = take.tempo_analysis && take.tempo_analysis.kind !== 'unknown' ? take.tempo_analysis.bpm : null
	const bpm = raw.bpm === undefined || raw.bpm === null ? measured : Number(raw.bpm)
	if (bpm !== null && !(bpm >= TEMPO_MIN_BPM && bpm <= TEMPO_MAX_BPM)) return fail(400, 'Tempo hors bornes.')

	const version = sourceVersion(take)
	// Séparée depuis, la prise s'analyse mieux : ce n'est plus la même demande.
	const params = { meter: meterLabel(meter), bpm, stems: !!await stemFiles(take.id, version) }
	const key = analysisKey(version, params)

	const last = await lastRun(take.id)
	if (last && ['queued', 'running', 'done'].includes(last.state)) {
		const [same] = await sql`SELECT 1 FROM recording_grid_runs WHERE id = ${last.id} AND analysis_key = ${key}`
		if (same && !(redo && last.state === 'done')) return { ok: true, value: { run: publicRun(last), created: false } }
		if (last.state !== 'done') return fail(409, 'Une analyse de cette prise est déjà en cours.')
	}
	// Ce qui n'a rien donné n'a rien à raconter.
	await sql`DELETE FROM recording_grid_runs WHERE recording_id = ${take.id} AND state IN ('failed', 'cancelled')`
	const [created] = await sql<{ id: number }[]>`
		INSERT INTO recording_grid_runs (recording_id, source_version, analysis_key, params, requested_by_user_id)
		VALUES (${take.id}, ${version}, ${key}, ${sql.json(params)}, ${userId})
		ON CONFLICT (analysis_key, recording_id) WHERE state IN ('queued', 'running') DO NOTHING
		RETURNING id
	`
	if (created) {
		const control = new AbortController()
		// `compute` ne rend la main qu'à sa première attente : l'entrée est posée avant qu'il ne la retire.
		const finished = compute(created.id, take, pulsesOf(meter), bpm, version, params.stems, control, nice)
		running.set(created.id, { control, finished })
	}
	const run = await lastRun(take.id)
	return run ? { ok: true, value: { run: publicRun(run), created: !!created } } : fail(500, 'Analyse introuvable.')
}

async function compute(runId: number, take: AudioTake, count: number, bpm: number | null, version: string, useStems: boolean, control: AbortController, nice: number): Promise<GridOutcome> {
	const finish = (state: 'done' | 'failed', proposal: unknown, error: string | null) => sql`
		UPDATE recording_grid_runs
		SET state = ${state}, proposal = ${proposal ? sql.json(proposal as never) : null}, error = ${error}, finished_at = now()
		WHERE id = ${runId} AND state IN ('queued', 'running')
	`
	try {
		const [heard] = await sql<{ chords: unknown[] }[]>`SELECT chords FROM recording_chords WHERE recording_id = ${take.id}`
		const result = await readHarmony({
			// Le son d'avant amélioration : l'égalisation n'a rien à dire des accords.
			path: take.enhanced_at ? originalAudioPath(take.id) : audioPath(take.id),
			count, bpm, heard: heard?.chords.length ? heard.chords : null,
			stems: useStems ? await stemFiles(take.id, version) : null
		}, control.signal, async () => {
			await sql`UPDATE recording_grid_runs SET state = 'running' WHERE id = ${runId} AND state = 'queued'`
		}, nice) as GridProposal
		// Le son a pu changer pendant le calcul : ses instants ne seraient plus les bons.
		const [now] = await sql<Sound[]>`SELECT file_hash, duration_s, trim_start_s, trim_end_s FROM recordings WHERE id = ${take.id}`
		if (!now) return 'stopped'
		if (sourceVersion(now) !== version) {
			await finish('failed', null, 'Le son de la prise a changé pendant l’analyse. Relance-la.')
			return 'failed'
		}
		if (!result.bars.length) {
			await finish('failed', null, 'Rien d’assez musical dans cette prise pour en tirer des mesures.')
			return 'empty'
		}
		await finish('done', result, null)
		// Une seule proposition à la fois, plus celle dont la grille est partie.
		await sql`
			DELETE FROM recording_grid_runs n WHERE n.recording_id = ${take.id} AND n.id < ${runId}
			AND NOT EXISTS (SELECT 1 FROM recording_grids g WHERE g.based_on_run_id = n.id)
		`
		return 'done'
	} catch (error) {
		if (control.signal.aborted) return 'stopped'
		console.error('[grid]', error)
		await finish('failed', null, 'L’analyse n’a pas abouti. Réessaie, ou pars de mesures vides.').catch(() => {})
		return 'failed'
	} finally {
		running.delete(runId)
	}
}

/** Attend qu'une analyse en route se termine, d'une façon ou d'une autre. Déjà finie : `done`. */
export const gridRunFinished = (runId: number): Promise<GridOutcome> => running.get(runId)?.finished ?? Promise.resolve('done')

/** Arrête un calcul, en file comme en cours. Tout membre : la file est commune. */
export async function cancelGridRun(recordingId: number, runId: number): Promise<boolean> {
	const [row] = await sql`
		UPDATE recording_grid_runs SET state = 'cancelled', finished_at = now()
		WHERE id = ${runId} AND recording_id = ${recordingId} AND state IN ('queued', 'running') RETURNING id
	`
	running.get(runId)?.control.abort()
	return !!row
}

// --- Grille ---

/** Écrit la grille, si personne n'a enregistré depuis `expected`. L'ancienne version est gardée. */
export async function saveGrid(
	take: AudioTake, userId: number, body: { source_version?: unknown; expected_revision?: unknown; run_id?: unknown; document?: unknown }
): Promise<Outcome<null> | { ok: false; status: 409; error: string; reason: 'source' | 'revision' }> {
	const expected = body.expected_revision
	if (!Number.isSafeInteger(expected) || (expected as number) < 0) return fail(400, 'Révision attendue manquante.')
	const read = parseGrid(body.document)
	if ('error' in read) return fail(400, read.error)
	const { grid } = read
	const runId = Number.isSafeInteger(body.run_id) ? (body.run_id as number) : null

	return sql.begin(async (tx) => {
		// La prise, puis la grille : deux enregistrements simultanés passent l'un après l'autre.
		const [now] = await tx<Sound[]>`
			SELECT file_hash, duration_s, trim_start_s, trim_end_s FROM recordings WHERE id = ${take.id} FOR UPDATE
		`
		if (!now) return fail(404, 'Prise introuvable.')
		const version = sourceVersion(now)
		if (body.source_version !== version)
			return { ...fail(409, 'Le son de la prise a changé depuis l’ouverture de son analyse.'), status: 409 as const, reason: 'source' as const }
		// `duration_s` est arrondie à la seconde : à une seconde et demie près, c'est bien ce son.
		if (now.duration_s !== null && Math.abs(grid.duration_ms - now.duration_s * 1000) > 1500) return fail(400, 'Durée incorrecte.')
		const [current] = await tx<{ revision: number }[]>`SELECT revision FROM recording_grids WHERE recording_id = ${take.id}`
		if ((current?.revision ?? 0) !== expected)
			return { ...fail(409, 'Quelqu’un a corrigé cette analyse entre-temps.'), status: 409 as const, reason: 'revision' as const }
		const [run] = runId
			? await tx<{ id: number }[]>`SELECT id FROM recording_grid_runs WHERE id = ${runId} AND recording_id = ${take.id}`
			: []
		await archive(tx, take.id)
		await tx`
			INSERT INTO recording_grids (recording_id, source_version, document, based_on_run_id, updated_by_user_id)
			VALUES (${take.id}, ${version}, ${tx.json(grid as never)}, ${run?.id ?? null}, ${userId})
			ON CONFLICT (recording_id) DO UPDATE SET source_version = EXCLUDED.source_version, document = EXCLUDED.document,
				revision = recording_grids.revision + 1, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = now(),
				based_on_run_id = COALESCE(EXCLUDED.based_on_run_id, recording_grids.based_on_run_id)
		`
		return { ok: true as const, value: null }
	})
}

async function archive(tx: TransactionSql, recordingId: number) {
	await tx`
		INSERT INTO recording_grid_revisions (recording_id, revision, source_version, document, updated_by_user_id, updated_at)
		SELECT recording_id, revision, source_version, document, updated_by_user_id, updated_at
		FROM recording_grids WHERE recording_id = ${recordingId}
	`
}

/** Les versions remplacées, la plus récente d'abord. Celles d'un autre son n'ont plus les bons instants. */
export async function gridRevisions(take: AudioTake) {
	return sql<{ revision: number; updated_by: string | null; updated_at: string }[]>`
		SELECT v.revision, v.updated_at, u.display_name AS updated_by
		FROM recording_grid_revisions v LEFT JOIN users u ON u.id = v.updated_by_user_id
		WHERE v.recording_id = ${take.id} AND v.source_version = ${sourceVersion(take)}
		ORDER BY v.revision DESC LIMIT 20
	`
}

export async function gridRevision(take: AudioTake, revision: number): Promise<GridV1 | null> {
	const [row] = await sql<{ document: GridV1 }[]>`
		SELECT document FROM recording_grid_revisions
		WHERE recording_id = ${take.id} AND revision = ${revision} AND source_version = ${sourceVersion(take)}
	`
	return row?.document ?? null
}

/**
 * Le recadrage est défait, dans la transaction qui le défait : le même son, `byMs` plus tard.
 * La grille glisse d'autant, comme les repères des commentaires.
 */
export async function shiftGridAfterRestore(tx: TransactionSql, recordingId: number, byMs: number, durationMs: number) {
	const [saved] = await tx<{ document: GridV1 }[]>`SELECT document FROM recording_grids WHERE recording_id = ${recordingId}`
	if (!saved) return
	const [sound] = await tx<Sound[]>`SELECT file_hash, duration_s, trim_start_s, trim_end_s FROM recordings WHERE id = ${recordingId}`
	await archive(tx, recordingId)
	await tx`
		UPDATE recording_grids SET document = ${tx.json(translateGrid(saved.document, byMs, durationMs) as never)},
			source_version = ${sourceVersion(sound)}, revision = revision + 1, updated_at = now()
		WHERE recording_id = ${recordingId}
	`
}
