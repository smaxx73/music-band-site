import { randomUUID } from 'node:crypto'
import { readdir, rename, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { audioDir } from './config'
import sql from './db'
import { separateStems } from './music'
import { sourceVersion, type AudioTake } from './recording-grids'
import { audioPath, removeStemFiles, stemPath } from './storage'
import { FRAME_BYTES, isStem, STEMS, type Stem, type StemsState } from '$lib/stems'

// Pistes séparées d'une prise : voix, batterie, basse, autres instruments. À la demande d'un membre,
// une fois pour tout le groupe. Elles se recalculent : ni archive, ni sauvegarde n'en ont besoin.

/** Comme la grille : une prise est un morceau, pas une répétition entière. */
export const MAX_S = 20 * 60

type Job = { control: AbortController; progress: number; finished?: Promise<void> }
/** Calculs de ce processus. Une ligne « en cours » en base sans être ici a été interrompue. */
const jobs = new Map<number, Job>()

/** Prises en attente de séparation, ou en cours, dans ce processus, tous groupes confondus. */
export const activeStems = () => [...jobs.keys()]
/** Attend qu'une séparation en route se termine, d'une façon ou d'une autre. */
export const stemsFinished = (id: number): Promise<void> => jobs.get(id)?.finished ?? Promise.resolve()

type Row = {
	source_version: string
	state: 'queued' | 'running' | 'done' | 'failed'
	error: string | null
	requested_by: string | null
	created_at: Date
	finished_at: Date | null
	absent: string[] | null
}

const NONE: StemsState = { state: 'none', progress: 0, error: null, requested_by: null, bytes: 0, version: 0, absent: [] }

export async function stemsState(take: AudioTake): Promise<StemsState> {
	const [row] = await sql<Row[]>`
		SELECT s.source_version, s.state, s.error, s.created_at, s.finished_at, s.absent, u.display_name AS requested_by
		FROM recording_stems s LEFT JOIN users u ON u.id = s.requested_by_user_id
		WHERE s.recording_id = ${take.id}
	`
	if (!row || row.source_version !== sourceVersion(take)) return NONE
	const job = jobs.get(take.id)
	const common = { progress: job?.progress ?? 0, requested_by: row.requested_by, bytes: 0, version: 0, absent: [] }
	if (row.state === 'done') {
		// Une base recopiée sans ses pistes, un fichier effacé : elles se redemandent.
		const sizes = await Promise.all(STEMS.map((stem) => stat(stemPath(take.id, stem)).then((file) => file.size, () => 0)))
		const bytes = Math.min(...sizes)
		if (!bytes) return NONE
		return { ...common, state: 'done', error: null, bytes, version: row.finished_at?.getTime() ?? 0, absent: (row.absent ?? []).filter(isStem) }
	}
	if (row.state !== 'failed' && !job) {
		return { ...common, state: 'failed', error: 'La séparation a été interrompue. Relance-la.' }
	}
	return { ...common, state: row.state, error: row.error }
}

/** Demande la séparation. En route ou déjà faite, elle n'est pas recalculée. */
export async function requestStems(take: AudioTake, userId: number | null, nice?: number): Promise<{ state: StemsState; created: boolean }> {
	const current = await stemsState(take)
	if (jobs.has(take.id) || current.state === 'done') return { state: current, created: false }
	if ((take.duration_s ?? 0) > MAX_S) {
		return { state: { ...NONE, state: 'failed', error: 'Cette prise est trop longue pour être séparée.' }, created: false }
	}
	const job: Job = { control: new AbortController(), progress: 0 }
	// Réservé avant toute attente : deux demandes à la fois n'en lancent qu'une.
	jobs.set(take.id, job)
	const version = sourceVersion(take)
	try {
		await sql`
			INSERT INTO recording_stems (recording_id, source_version, requested_by_user_id)
			VALUES (${take.id}, ${version}, ${userId})
			ON CONFLICT (recording_id) DO UPDATE SET source_version = EXCLUDED.source_version, state = 'queued', error = NULL,
				requested_by_user_id = EXCLUDED.requested_by_user_id, created_at = now(), finished_at = NULL, absent = NULL
		`
	} catch (error) {
		jobs.delete(take.id)
		throw error
	}
	job.finished = compute(take.id, version, job, nice)
	return { state: await stemsState(take), created: true }
}

async function compute(id: number, version: string, job: Job, nice?: number) {
	const { signal } = job.control
	// Propres à ce calcul : arrêté puis redemandé, l'ancien n'efface pas ce que le nouveau écrit.
	const attempt = randomUUID()
	const partPath = (stem: Stem) => `${stemPath(id, stem)}.${attempt}.part`
	// La ligne part avec la prise, d'où qu'on la supprime (prise, session, groupe) : personne n'attend
	// plus ces pistes, et la file se libère pour les autres.
	const stopIfGone = (row: unknown) => { if (!row) job.control.abort() }
	try {
		const absent = await separateStems({
			// Le son tel qu'on l'écoute, amélioré ou non : couper une piste ne doit pas changer les autres.
			path: audioPath(id),
			out: Object.fromEntries(STEMS.map((stem) => [stem, partPath(stem)]))
		}, signal, async () => {
			const [row] = await sql`UPDATE recording_stems SET state = 'running' WHERE recording_id = ${id} RETURNING 1`
			stopIfGone(row)
			signal.throwIfAborted()
		}, (part) => {
			job.progress = part
			sql`SELECT 1 FROM recording_stems WHERE recording_id = ${id}`.then(([row]) => stopIfGone(row), () => {})
		}, nice)

		const sizes = await Promise.all(STEMS.map(async (stem) => (await stat(partPath(stem))).size))
		if (sizes.some((size) => !size || size % FRAME_BYTES || size !== sizes[0])) throw new Error(`pistes inégales : ${sizes}`)
		await sql.begin(async (tx) => {
			// Supprimée ou rétablie pendant le calcul : ces pistes ne sont plus les siennes.
			const [now] = await tx<Parameters<typeof sourceVersion>[0][]>`
				SELECT file_hash, duration_s, trim_start_s, trim_end_s FROM recordings WHERE id = ${id} FOR UPDATE
			`
			signal.throwIfAborted()
			if (!now) return
			if (sourceVersion(now) !== version) {
				await tx`DELETE FROM recording_stems WHERE recording_id = ${id}`
				return
			}
			for (const stem of STEMS) await rename(partPath(stem), stemPath(id, stem))
			await tx`UPDATE recording_stems SET state = 'done', error = NULL, absent = ${absent}, finished_at = now() WHERE recording_id = ${id}`
		})
	} catch (error) {
		if (signal.aborted) return
		console.error('[stems]', error)
		await sql`
			UPDATE recording_stems SET state = 'failed', error = 'La séparation n’a pas abouti. Réessaie.', finished_at = now()
			WHERE recording_id = ${id}
		`.catch(() => {})
	} finally {
		await Promise.all(STEMS.map((stem) => unlink(partPath(stem)).catch(() => {})))
		if (jobs.get(id) === job) jobs.delete(id)
	}
}

/** Arrête la séparation, ou efface ses pistes : elles se redemandent. */
export async function dropStems(id: number): Promise<void> {
	const job = jobs.get(id)
	await sql`DELETE FROM recording_stems WHERE recording_id = ${id}`
	jobs.delete(id)
	job?.control.abort()
	await removeStemFiles(id)
}

/** Ce qu'une séparation coupée par l'arrêt du serveur a laissé. Au démarrage seulement : rien ne calcule encore. */
export async function sweepStemParts(): Promise<void> {
	const names = await readdir(audioDir())
	await Promise.all(names.filter((name) => /^\d+\.stem-[a-z]+\.mp3\..+\.part$/.test(name))
		.map((name) => unlink(join(audioDir(), name)).catch(() => {})))
}

/** Les prises séparées avant qu'on sache dire quelles pistes manquent. Rien n'est recalculé que cela. */
export async function markAbsentStems(): Promise<void> {
	const rows = await sql<{ id: number }[]>`
		SELECT recording_id AS id FROM recording_stems WHERE state = 'done' AND absent IS NULL ORDER BY finished_at DESC
	`
	for (const { id } of rows) {
		try {
			const out = Object.fromEntries(STEMS.map((stem) => [stem, stemPath(id, stem)]))
			const absent = await separateStems({ path: audioPath(id), out, separated: true }, new AbortController().signal, async () => {}, () => {})
			// Redemandée entre-temps, elle repart sans fin ni mesure : c'est ce calcul-là qui dira.
			await sql`UPDATE recording_stems SET absent = ${absent} WHERE recording_id = ${id} AND state = 'done' AND absent IS NULL`
		} catch (error) {
			console.error(`[stems] pistes absentes, prise ${id}`, error)
		}
	}
}
