import sql from './db'
import { runScript, SCRIPT_BUSY } from './music'
import { SWEEP_KINDS, type Sweep, type SweepKind } from '$lib/analysis-sweeps'

// Relire tout le catalogue après un changement du calcul : à la demande d'un admin, une prise (ou un
// morceau) à la fois. Chaque passage se remet au bout de la file commune : ce que demande un membre
// passe entre deux. L'avancement est en base, un redémarrage le reprend où il en était.

/** Au-delà, ce n'est plus une prise illisible, c'est le calcul qui ne marche pas. */
const FAILURES_IN_A_ROW = 3
const BUSY_RETRY_MS = 30_000

const SCRIPTS: Record<SweepKind, { file: string; args: (id: number) => string[] }> = {
	chords: { file: 'chords.mjs', args: (id) => [String(id)] },
	tempo: { file: 'tempo.mjs', args: (id) => ['--song', String(id)] },
	completeness: { file: 'classify.mjs', args: (id) => ['--song', String(id)] }
}

/** Boucles de ce processus : une par traitement, au plus. */
const looping = new Set<SweepKind>()
/** Le serveur s'arrête : le passage en cours est lâché, il se refera au démarrage. */
const shutdown = new AbortController()

/** Prises lues et à lire de chaque traitement, tous groupes confondus, et sa dernière relecture. */
export async function sweepsOverview() {
	const [[counts], rows] = await Promise.all([
		sql<Record<SweepKind | 'audio' | 'takes', number>[]>`
			SELECT count(*) FILTER (WHERE r.file_path IS NOT NULL)::int AS audio, count(*)::int AS takes,
				count(c.recording_id)::int AS chords,
				count(r.tempo_analysis) FILTER (WHERE r.file_path IS NOT NULL)::int AS tempo,
				count(r.completeness_auto)::int AS completeness
			FROM recordings r LEFT JOIN recording_chords c ON c.recording_id = r.id
			WHERE r.file_path IS DISTINCT FROM 'pending' AND r.song_id IS NOT NULL
		`,
		sql<(Sweep & { kind: SweepKind })[]>`
			SELECT w.kind, w.state, w.total, w.total - cardinality(w.pending) AS done, w.failed, w.spent_s, w.error,
				w.started_at, w.finished_at, u.display_name AS requested_by
			FROM analysis_sweeps w LEFT JOIN users u ON u.id = w.requested_by_user_id
		`
	])
	return SWEEP_KINDS.map((kind) => ({
		kind,
		read: counts[kind],
		// La complétude se juge aussi sur une vidéo seule, par sa durée.
		takes: kind === 'completeness' ? counts.takes : counts.audio,
		sweep: rows.find((row) => row.kind === kind) ?? null,
		// « En cours » en base sans boucle ici : interrompue par une erreur, à reprendre.
		active: looping.has(kind)
	}))
}

/** Tout relire. `false` : une relecture est déjà en route ou en pause, ou il n'y a rien à lire. */
export async function startSweep(kind: SweepKind, userId: number): Promise<boolean> {
	// Les prises récentes d'abord : ce sont elles qu'on vient écouter.
	const units = kind === 'chords'
		? sql`SELECT id, id AS latest FROM recordings WHERE file_path IS NOT NULL AND file_path != 'pending'`
		: sql`SELECT song_id AS id, max(id) AS latest FROM recordings WHERE song_id IS NOT NULL
			AND ${kind === 'tempo' ? sql`file_path IS NOT NULL AND file_path != 'pending'` : sql`file_path IS DISTINCT FROM 'pending'`} GROUP BY song_id`
	const [row] = await sql`
		INSERT INTO analysis_sweeps (kind, pending, total, requested_by_user_id)
		SELECT ${kind}, array_agg(id ORDER BY latest DESC), count(*), ${userId}::int FROM (${units}) u HAVING count(*) > 0
		ON CONFLICT (kind) DO UPDATE SET state = 'running', pending = EXCLUDED.pending, total = EXCLUDED.total, failed = 0,
			spent_s = 0, error = NULL, requested_by_user_id = EXCLUDED.requested_by_user_id, started_at = now(), finished_at = NULL
			WHERE analysis_sweeps.state = 'done'
		RETURNING kind
	`
	if (row) void loop(kind)
	return !!row
}

/** Le passage en cours se termine ; le suivant ne part pas. */
export async function pauseSweep(kind: SweepKind): Promise<void> {
	await sql`UPDATE analysis_sweeps SET state = 'paused', error = NULL WHERE kind = ${kind} AND state = 'running'`
}

export async function resumeSweep(kind: SweepKind): Promise<void> {
	await sql`UPDATE analysis_sweeps SET state = 'running', error = NULL WHERE kind = ${kind} AND state = 'paused'`
	void loop(kind)
}

/** En renonçant, on garde ce qui a été relu : le reste garde sa lecture d'avant. */
export async function dropSweep(kind: SweepKind): Promise<void> {
	await sql`DELETE FROM analysis_sweeps WHERE kind = ${kind} AND state = 'paused'`
}

/** Au démarrage du serveur : ce qu'un déploiement a interrompu. */
export async function resumeSweeps(): Promise<void> {
	process.once('sveltekit:shutdown', () => shutdown.abort())
	const rows = await sql<{ kind: SweepKind }[]>`SELECT kind FROM analysis_sweeps WHERE state = 'running'`
	for (const { kind } of rows) void loop(kind)
}

async function loop(kind: SweepKind) {
	if (looping.has(kind)) return
	looping.add(kind)
	const { file, args } = SCRIPTS[kind]
	let failures = 0
	try {
		while (true) {
			const [next] = await sql<{ id: number | null }[]>`SELECT pending[1] AS id FROM analysis_sweeps WHERE kind = ${kind} AND state = 'running'`
			if (!next) return
			if (next.id === null) {
				await sql`UPDATE analysis_sweeps SET state = 'done', finished_at = now() WHERE kind = ${kind} AND state = 'running'`
				return
			}
			const { code, seconds } = await runScript(file, args(next.id), shutdown.signal)
			if (shutdown.signal.aborted) return
			if (code === SCRIPT_BUSY) {
				await new Promise((done) => setTimeout(done, BUSY_RETRY_MS).unref())
				continue
			}
			failures = code === 0 ? 0 : failures + 1
			await sql`
				UPDATE analysis_sweeps SET pending = array_remove(pending, ${next.id}), spent_s = spent_s + ${seconds},
					failed = failed + ${code === 0 ? 0 : 1}
				WHERE kind = ${kind}
			`
			if (failures >= FAILURES_IN_A_ROW) {
				await sql`
					UPDATE analysis_sweeps SET state = 'paused', error = ${`${failures} échecs de suite : le détail est dans les journaux du serveur.`}
					WHERE kind = ${kind} AND state = 'running'
				`
				return
			}
		}
	} catch (error) {
		console.error('[sweeps]', kind, error)
	} finally {
		looping.delete(kind)
	}
}
