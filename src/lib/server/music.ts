import { audioDir, databaseUrl } from './config'
import { execFile, spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { availableParallelism, tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import type { AudioImport, AudioSegment } from '$lib/types'
import type { MusicJobInfo } from '$lib/music-jobs'
import sql from './db'
import { musicBlanks, proxyPath, type ImportRequester } from './imports'
import { audioPath } from './storage'

type Result = { segments: AudioSegment[]; references: number; duration_s: number }
type Job = {
	userId: number
	groupId: number
	fileName: string
	result?: Result
	failed?: boolean
	/** Le calcul a commencé : il n'attend plus derrière un autre. */
	started?: boolean
	/** Arrêté par le membre : rouvrir la page ne le relance pas. */
	stopped?: boolean
	/** Résultat ou échec remis à l'écran de découpe : le bandeau n'a plus à l'annoncer. */
	seen?: boolean
	control: AbortController
}
const jobs = new Map<string, Job>()
let queue = Promise.resolve()
/** À part : reconnaître un envoi prend quelques secondes, et n'a pas à attendre des minutes derrière elles. */
let separations = Promise.resolve()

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
	signal?.throwIfAborted()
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

// Un seul calcul à la fois sur le VPS, séparations à part. Les requêtes de suivi partagent le même travail.
// Une page quittée n'arrête rien : on vient reprendre le résultat plus tard, d'où une journée.
// Ne conserver que les repères et le nom du fichier, jamais le son ou les titres.
export function musicJob(row: AudioImport, userId: number, restart = false): Job {
	const previous = jobs.get(row.id)
	const again = previous?.stopped ? restart : previous?.failed && (restart || previous.seen)
	if (previous && !again) return previous
	const job: Job = {
		userId, groupId: row.group_id!, fileName: row.file_name, control: new AbortController()
	}
	jobs.set(row.id, job)
	queue = queue.then(async () => {
		try {
			if (job.stopped) return
			job.started = true
			const trim = row.trim_start_s !== null && row.trim_end_s !== null ? [row.trim_start_s, row.trim_end_s] : []
			job.result = await analyze(row.group_id!, proxyPath(row.id), trim, false, job.control.signal)
		} catch (error) {
			if (job.stopped) return
			console.error('[music]', error)
			job.failed = true
		} finally {
			setTimeout(() => {
				if (jobs.get(row.id) === job) jobs.delete(row.id)
			}, 24 * 60 * 60_000).unref()
		}
	})
	return job
}

/** Arrêt demandé, en file comme en cours : la place revient aux autres analyses. */
export function stopMusicJob(importId: string) {
	const job = jobs.get(importId)
	if (!job || job.result || job.failed) return
	job.stopped = true
	job.control.abort()
}

/** L'import n'existe plus : son analyse non plus. */
export function forgetMusicJob(importId: string) {
	stopMusicJob(importId)
	jobs.delete(importId)
}

/**
 * Ce que le membre a lancé et pas encore retrouvé, dans son groupe actif : comme un import,
 * une analyse ne regarde que lui.
 */
export function listMusicJobs(requester: ImportRequester): MusicJobInfo[] {
	return [...jobs]
		.filter(([, job]) => job.userId === requester.id && job.groupId === requester.current_group_id
			&& !job.stopped && !job.seen)
		.map(([id, job]) => ({
			id,
			file_name: job.fileName,
			state: job.result ? 'ready' : job.failed ? 'failed' : job.started ? 'running' : 'queued'
		}))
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

export type HarmonyInput = {
	path: string; count: number; bpm: number | null; heard: unknown
	/** Pistes séparées de la prise, si elle en a : accords et premiers temps y gagnent. */
	stems: Record<string, string> | null
}

/** Mesures et accords d'une prise, à la demande d'un membre : même file, un calcul à la fois. */
export function readHarmony(input: HarmonyInput, signal: AbortSignal, onStart: () => Promise<void>, nice = 0): Promise<unknown> {
	const task = queue.then(async () => {
		signal.throwIfAborted()
		await onStart()
		return new Promise<unknown>((done, reject) => {
			const dir = resolve('scripts/music')
			const worker = execFile('nice', ['-n', String(nice), join(dir, '.venv/bin/python'), join(dir, 'harmony.py')], {
				env: { PATH: process.env.PATH, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1', NUMBA_NUM_THREADS: '1' },
				timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024, signal
			}, (err, stdout) => {
				if (err) return reject(err)
				try { done(JSON.parse(stdout)) } catch (error) { reject(error) }
			})
			worker.stdin?.on('error', reject)
			worker.stdin?.end(JSON.stringify(input))
		})
	})
	queue = task.then(() => {}, () => {})
	return task
}

type SeparationInput = {
	path: string; out: Record<string, string>
	/** Les pistes sont déjà là : dire seulement lesquelles ne portent rien, en quelques secondes. */
	separated?: boolean
}

/**
 * Sépare une prise en pistes, à la demande d'un membre, et rend celles qui ne portent rien. Le plus
 * lourd des calculs — quelques minutes, et 2,6 Go de mémoire au plus haut : une séparation à la fois, dans sa propre file.
 */
export function separateStems(
	input: SeparationInput,
	signal: AbortSignal, onStart: () => Promise<void>, onProgress: (part: number) => void,
	/** Le site passe avant. */
	nice = 10
): Promise<string[]> {
	const task = separations.then(async () => {
		signal.throwIfAborted()
		await onStart()
		return new Promise<string[]>((done, reject) => {
			const dir = resolve('scripts/music')
			const worker = spawn('nice', ['-n', String(nice), join(dir, '.venv/bin/python'), join(dir, 'separate.py')], {
				env: { PATH: process.env.PATH, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
				stdio: ['pipe', 'pipe', 'pipe'], timeout: 45 * 60_000, signal
			})
			let errors = ''
			let absent: string[] | null = null
			worker.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-2000) })
			createInterface({ input: worker.stdout }).on('line', (line) => {
				if (line.startsWith('{')) {
					absent = JSON.parse(line).absent
					return
				}
				const part = Number(line)
				if (Number.isFinite(part)) onProgress(part)
			})
			// Arrêtée, elle n'est finie qu'une fois ses encodeurs éteints : ils peuvent encore créer leurs
			// fichiers, qu'on aurait effacés trop tôt, et la suivante n'a pas à partager la mémoire.
			let failure: Error | null = null
			worker.on('error', (error) => {
				failure = error
				if (worker.pid === undefined) reject(error)
			})
			worker.on('close', (code) => code === 0 && !failure && absent ? done(absent) : reject(failure ?? new Error(errors || `separate.py : ${code}`)))
			worker.stdin.on('error', () => {}) // Le code de sortie en dira plus.
			// Deux cœurs restent au site et aux autres analyses, et au-delà de quatre le gain est mince.
			const threads = Math.max(1, Math.min(4, availableParallelism() - 2))
			worker.stdin.end(JSON.stringify({ ...input, threads }))
		})
	})
	separations = task.then(() => {}, () => {})
	return task
}

/** Priorité du processus (`nice`) : 19, ce que le serveur a de libre ; 0, comme le site lui-même. */
export const LOWEST = 19

/** Un passage d'un script d'analyse, à la suite de la file. Ne lève jamais. */
export function runScript(script: string, args: string[] = [], signal?: AbortSignal, nice = LOWEST): Promise<{ code: number; seconds: number; output: string }> {
	const task = queue.then(() => new Promise<{ code: number; seconds: number; output: string }>((done) => {
		const start = performance.now()
		execFile('nice', ['-n', String(nice), process.execPath, `scripts/music/${script}`, ...args], {
			env: { PATH: process.env.PATH, DATABASE_URL: databaseUrl(), AUDIO_DIR: audioDir() }, signal
		}, (err, stdout) => {
			const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0
			if (err && code !== SCRIPT_BUSY && !signal?.aborted) console.error(`[${script}]`, err.message)
			done({ code, seconds: (performance.now() - start) / 1000, output: stdout.trim() })
		})
	}))
	queue = task.then(() => {})
	return task
}
/** Un autre passage du même script tient la place : rien n'a été fait. */
export const SCRIPT_BUSY = 75

/** Découpes en attente ou en cours : leur nombre, jamais leur nom, un import ne regarde que son déposant. */
export const pendingImports = () =>
	[...jobs.values()].filter((job) => !job.result && !job.failed && !job.stopped).length

// Les prises ajoutées, déplacées ou recadrées repassent par le même calcul que le catalogue.
const scheduled = new Set<string>()
async function runPending(script: string, isPending: () => Promise<boolean>) {
	if (scheduled.has(script)) return
	scheduled.add(script)
	try {
		if (!await isPending()) return
		const { code, output } = await runScript(script)
		if (code === 0 && output) console.log(`[${script}]`, output)
	} catch (error) {
		console.error(`[${script}]`, error)
	} finally {
		scheduled.delete(script)
	}
}

export async function classifyPending() {
	await runPending('classify.mjs', async () => (await sql`SELECT 1 FROM recordings WHERE completeness_auto IS NULL
		AND file_path IS DISTINCT FROM 'pending' AND song_id IS NOT NULL LIMIT 1`).length > 0)
	await runPending('tempo.mjs', async () => (await sql`SELECT 1 FROM recordings WHERE tempo_analysis IS NULL
		AND file_path != 'pending' AND song_id IS NOT NULL LIMIT 1`).length > 0)
	await runPending('chords.mjs', async () => (await sql`SELECT 1 FROM recordings r WHERE file_path != 'pending'
		AND NOT EXISTS (SELECT 1 FROM recording_chords WHERE recording_id = r.id) LIMIT 1`).length > 0)
}
