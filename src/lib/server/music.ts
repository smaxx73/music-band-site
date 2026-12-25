import { audioDir, databaseUrl } from './config'
import { execFile } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import type { AudioImport, AudioSegment } from '$lib/types'
import sql from './db'
import { musicBlanks, proxyPath } from './imports'
import { audioPath } from './storage'

type Result = { segments: AudioSegment[]; references: number; duration_s: number }
type Job = { result?: Result; failed?: boolean }
const jobs = new Map<string, Job>()
let queue = Promise.resolve()

async function analyze(groupId: number, path: string, trim: number[], whole: boolean, signal?: AbortSignal): Promise<Result> {
	const refs = await sql<{ id: number; song_id: number }[]>`
		SELECT r.id, r.song_id, r.duration_s, r.status AS quality, r.completeness_manual AS manual,
			r.completeness_auto AS auto, s.reference_duration_s AS official FROM recordings r
		JOIN songs s ON s.id = r.song_id
		WHERE s.group_id = ${groupId} AND s.status != 'abandonne'
		  AND r.file_path IS NOT NULL
	`
	// Sans les niveaux, la détection musicale reste utilisable : elle coupe seulement moins.
	const blanks = whole ? [] : await musicBlanks(path).catch((error) => {
		console.error('[music] niveaux', error)
		return []
	})
	const dir = resolve('scripts/music')
	const input = {
		path, whole, trim, blanks,
		cache: join(tmpdir(), 'band-music-v1', String(groupId)),
		refs: refs.map((r) => ({ ...r, path: audioPath(r.id) }))
	}
	return new Promise((resolve, reject) => {
		const worker = execFile(join(dir, '.venv/bin/python'), [join(dir, 'analyze.py')], {
			env: { PATH: process.env.PATH, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
			timeout: 15 * 60_000,
			maxBuffer: 8 * 1024 * 1024,
			// Personne n'attend plus le résultat : la file de calcul se libère pour les autres.
			signal
		}, (err, stdout) => {
			if (err) return reject(err)
			try {
				resolve(JSON.parse(stdout))
			} catch (error) {
				reject(error)
			}
		})
		worker.stdin?.on('error', reject)
		worker.stdin?.end(JSON.stringify(input))
	})
}

// Un seul calcul à la fois sur le VPS. Les requêtes de suivi partagent le même travail.
// Ne conserver que les repères, jamais le son ou les titres, pendant la consultation.
export function musicJob(row: AudioImport): Job {
	const previous = jobs.get(row.id)
	if (previous) return previous
	const job: Job = {}
	jobs.set(row.id, job)
	queue = queue.then(async () => {
		try {
			const trim = row.trim_start_s !== null && row.trim_end_s !== null ? [row.trim_start_s, row.trim_end_s] : []
			job.result = await analyze(row.group_id!, proxyPath(row.id), trim, false)
		} catch (error) {
			console.error('[music]', error)
			job.failed = true
		} finally {
			setTimeout(() => jobs.delete(row.id), job.failed ? 10_000 : 30 * 60_000).unref()
		}
	})
	return job
}

// Même file de calcul pour les prises entières et les répétitions à découper.
export function recognizeWhole(groupId: number, path: string, signal: AbortSignal, onStart: () => void) {
	const task = queue.then(async () => {
		if (signal.aborted) return null
		onStart()
		const result = await analyze(groupId, path, [], true, signal)
		return result.segments[0]?.match ?? null
	})
	queue = task.then(() => {}, () => {})
	return task
}

// Les prises ajoutées, déplacées ou recadrées repassent par le même calcul que le catalogue.
let scheduled = false
export async function classifyPending() {
	if (scheduled) return
	scheduled = true
	try {
		const pending = await sql`SELECT 1 FROM recordings WHERE completeness_auto IS NULL
			AND file_path IS DISTINCT FROM 'pending' AND song_id IS NOT NULL LIMIT 1`
		if (!pending.length) return
		queue = queue.then(() => new Promise<void>((done) => {
			execFile(process.execPath, ['scripts/music/classify.mjs'], {
				env: { PATH: process.env.PATH, DATABASE_URL: databaseUrl(), AUDIO_DIR: audioDir() }
			}, (err, stdout) => {
				if (err) console.error('[completeness]', err.message)
				else if (stdout) console.log('[completeness]', stdout.trim())
				done()
			})
		}))
		await queue
	} catch (error) {
		console.error('[completeness]', error)
	} finally {
		scheduled = false
	}
}
