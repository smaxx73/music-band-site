// Tempo des prises en attente. Exécuté par le serveur ou à la demande ; ne touche jamais au son.
//   --all      refaire toutes les prises (après un changement de tempo.py)
//   <id>…      refaire seulement ces prises
//   --dry-run  afficher sans enregistrer
import postgres from 'postgres'
import { execFile } from 'node:child_process'
import { join } from 'node:path'

const sql = postgres(process.env.DATABASE_URL, { max: 1 })
const ids = process.argv.slice(2).filter((arg) => /^\d+$/.test(arg)).map(Number)
const all = process.argv.includes('--all')
const isPending = (take) => (ids.length ? ids.includes(take.id) : all || !take.tempo_analysis)
const dry = process.argv.includes('--dry-run')
// Quelques morceaux par passage : la reconnaissance d'un envoi attend derrière, dans la même file.
const SONGS_PER_RUN = 5
const counts = {}
let unread = 0

function measure(input) {
	return new Promise((resolve, reject) => {
		const worker = execFile('scripts/music/.venv/bin/python', ['scripts/music/tempo.py'], {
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
	const [lock] = await sql`SELECT pg_try_advisory_lock(6316402) AS acquired`
	if (lock.acquired) {
		const songs = await sql`
			SELECT s.id, s.title, s.tempo_kind, s.tempo_bpm, s.tempo_count FROM songs s
			WHERE EXISTS (SELECT 1 FROM recordings r WHERE r.song_id = s.id AND r.file_path != 'pending'
				AND ${ids.length ? sql`r.id = ANY(${ids})` : sql`(${all} OR r.tempo_analysis IS NULL)`})
			ORDER BY s.id ${all || ids.length ? sql`` : sql`LIMIT ${SONGS_PER_RUN}`}`
		for (const song of songs) {
			const takes = await sql`
				SELECT id, file_hash, duration_s, tempo_analysis FROM recordings
				WHERE song_id = ${song.id} AND file_path != 'pending' ORDER BY id`
			const pending = takes.filter(isPending)
			const results = await measure({
				sheet: { kind: song.tempo_kind, bpm: song.tempo_bpm, count: song.tempo_count },
				// Les prises déjà mesurées donnent le niveau de battement aux nouvelles.
				known: takes.filter((t) => !pending.includes(t)).map((t) => t.tempo_analysis?.bpm).filter(Boolean),
				takes: pending.map((t) => ({ id: t.id, path: join(process.env.AUDIO_DIR, t.id + '.mp3') }))
			})
			for (const { id, unreadable, ...tempo } of results) {
				const take = takes.find((t) => t.id === id)
				if (unreadable) unread++
				if (unreadable && take.tempo_analysis) continue // Illisible : la mesure d'avant reste.
				counts[tempo.kind] = (counts[tempo.kind] ?? 0) + 1
				if (dry) console.log(song.title, id, JSON.stringify(tempo))
				// Le son ou la fiche ont pu changer pendant le calcul : la mesure ne vaudrait plus.
				else await sql`
					UPDATE recordings SET tempo_analysis = ${sql.json(tempo)}
					WHERE id = ${id} AND song_id = ${song.id}
					  AND file_hash IS NOT DISTINCT FROM ${take.file_hash}
					  AND duration_s IS NOT DISTINCT FROM ${take.duration_s}
					  AND EXISTS (SELECT 1 FROM songs WHERE id = ${song.id}
						AND tempo_kind IS NOT DISTINCT FROM ${song.tempo_kind}
						AND tempo_bpm IS NOT DISTINCT FROM ${song.tempo_bpm}
						AND tempo_count IS NOT DISTINCT FROM ${song.tempo_count})`
			}
		}
		console.log(JSON.stringify(counts))
		if (ids.length && unread) process.exitCode = 1
	} else if (ids.length) process.exitCode = 75 // Un autre passage tient la place : rien n'a été fait, à redemander.
} finally {
	await sql.end()
}
