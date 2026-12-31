// Exécuté par le serveur ou à la demande. Jamais de modification des fichiers audio.
//   --all        refaire toutes les prises
//   <id>…        refaire seulement ces prises, comparées aux autres du morceau
//   --dry-run    compter sans enregistrer
import postgres from 'postgres'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const sql = postgres(process.env.DATABASE_URL, { max: 1 })
const ids = process.argv.slice(2).filter((arg) => /^\d+$/.test(arg)).map(Number)
const all = process.argv.includes('--all')
const dry = process.argv.includes('--dry-run')
const counts = {}
let unread = 0

function classify(input) {
	return new Promise((resolve, reject) => {
		const worker = execFile('scripts/music/.venv/bin/python', ['scripts/music/analyze.py'], {
			env: { PATH: process.env.PATH, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
			timeout: 900000, maxBuffer: 8 * 1024 * 1024
		}, (err, stdout, stderr) => {
			if (stderr) console.error(stderr.trim())
			if (err) return reject(err)
			try { resolve(JSON.parse(stdout)) } catch (e) { reject(e) }
		})
		worker.stdin.on('error', reject)
		worker.stdin.end(JSON.stringify(input))
	})
}

try {
	const [lock] = await sql`SELECT pg_try_advisory_lock(6316401) AS acquired`
	if (lock.acquired) {
		const rows = await sql`
			SELECT r.id, r.song_id, s.group_id, s.reference_duration_s AS official,
				r.duration_s, r.status AS quality, r.file_hash AS hash, r.file_path,
				r.completeness_manual AS manual, r.completeness_auto AS auto
			FROM recordings r JOIN songs s ON s.id=r.song_id
			WHERE r.file_path IS DISTINCT FROM 'pending'
			  AND (${all && !ids.length} OR EXISTS (SELECT 1 FROM recordings t WHERE t.song_id=r.song_id
					AND ${ids.length ? sql`t.id = ANY(${ids})` : sql`t.completeness_auto IS NULL`} AND t.file_path IS DISTINCT FROM 'pending'))
			ORDER BY s.group_id, r.song_id, r.id`
		const byId = new Map(rows.map(r => [r.id, r]))
		const groups = new Map()
		for (const r of rows) {
			if (!groups.has(r.group_id)) groups.set(r.group_id, new Map())
			const songs = groups.get(r.group_id)
			if (!songs.has(r.song_id)) songs.set(r.song_id, { official: r.official, takes: [] })
			songs.get(r.song_id).takes.push({
				...r, pending: ids.length ? ids.includes(r.id) : all || !r.auto,
				path: r.file_path ? join(process.env.AUDIO_DIR, r.id + '.mp3') : null
			})
		}
		for (const [group, songs] of groups) {
			const results = await classify({
				songs: [...songs.values()], cache: join(tmpdir(), 'band-music-v1', String(group))
			})
			for (const result of results) {
				const r = byId.get(result.id)
				if (result.unreadable) unread++
				if (result.unreadable && r.auto) continue // Illisible : l'estimation d'avant reste.
				counts[result.completeness] = (counts[result.completeness] ?? 0) + 1
				if (!dry) await sql`
					UPDATE recordings SET completeness_auto=${result.completeness}, coverage_pct=${result.coverage_pct ?? null}
					WHERE id=${r.id} AND song_id=${r.song_id}
					  AND file_hash IS NOT DISTINCT FROM ${r.hash} AND duration_s IS NOT DISTINCT FROM ${r.duration_s}
					  AND EXISTS (SELECT 1 FROM songs WHERE id=${r.song_id}
						AND reference_duration_s IS NOT DISTINCT FROM ${r.official})`
			}
		}
		console.log(JSON.stringify(counts))
		if (ids.length && unread) process.exitCode = 1
	} else if (ids.length) process.exitCode = 75 // Un autre passage tient la place : rien n'a été fait, à redemander.
} finally {
	await sql.end()
}
