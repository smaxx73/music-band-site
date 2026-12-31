// Accords des prises en attente. Exécuté par le serveur ou à la demande ; ne touche jamais au son.
//   --all      refaire toutes les prises (après un changement de chords.py)
//   --dry-run  afficher sans enregistrer
//   <id>…      seulement ces prises
import postgres from 'postgres'
import { execFile } from 'node:child_process'
import { join } from 'node:path'

const sql = postgres(process.env.DATABASE_URL, { max: 1 })
const all = process.argv.includes('--all')
const dry = process.argv.includes('--dry-run')
const ids = process.argv.slice(2).filter((arg) => /^\d+$/.test(arg)).map(Number)
// Une prise par passage : la reconnaissance d'un envoi attend derrière, dans la même file.
const PER_RUN = 1
let done = 0
let unread = 0

function listen(takes) {
	return new Promise((resolve, reject) => {
		const worker = execFile('nice', ['-n', '19', 'scripts/music/.venv/bin/python', 'scripts/music/chords.py'], {
			env: { PATH: process.env.PATH, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
			timeout: 900000, maxBuffer: 8 * 1024 * 1024
		}, (err, stdout, stderr) => {
			const said = stderr.split('\n').filter((line) => line && !line.startsWith('INFO:')).join('\n')
			if (said) console.error(said)
			if (err) return reject(err)
			try { resolve(JSON.parse(stdout)) } catch (e) { reject(e) }
		})
		worker.stdin.on('error', reject)
		worker.stdin.end(JSON.stringify({ takes }))
	})
}

try {
	const [lock] = await sql`SELECT pg_try_advisory_lock(6316403) AS acquired`
	if (lock.acquired) {
		// Les plus récentes d'abord : ce sont elles qu'on vient écouter.
		const pending = await sql`
			SELECT r.id, r.file_hash, r.duration_s FROM recordings r
			WHERE r.file_path != 'pending' ${ids.length ? sql`AND r.id = ANY(${ids})` : sql``}
			  AND (${all || ids.length > 0} OR NOT EXISTS (SELECT 1 FROM recording_chords c WHERE c.recording_id = r.id))
			ORDER BY r.id DESC ${all || ids.length ? sql`` : sql`LIMIT ${PER_RUN}`}`
		for (let i = 0; i < pending.length; i += PER_RUN) {
			const takes = pending.slice(i, i + PER_RUN)
			const results = await listen(takes.map((t) => ({ id: t.id, path: join(process.env.AUDIO_DIR, t.id + '.mp3') })))
			for (const { id, chords, unreadable } of results) {
				if (unreadable) unread++
				const take = takes.find((t) => t.id === id)
				if (dry) console.log(id, chords.map(([at, name]) => `${at}:${name ?? '–'}`).join(' '))
				// Le son a pu changer pendant le calcul : la lecture ne vaudrait plus. Illisible, la prise garde
				// ses accords d'avant.
				else await sql`
					INSERT INTO recording_chords (recording_id, chords)
					SELECT id, ${sql.json(chords)} FROM recordings
					WHERE id = ${id} AND file_hash IS NOT DISTINCT FROM ${take.file_hash}
					  AND duration_s IS NOT DISTINCT FROM ${take.duration_s}
					ON CONFLICT (recording_id) ${unreadable ? sql`DO NOTHING` : sql`DO UPDATE SET chords = EXCLUDED.chords`}`
				done++
			}
		}
		console.log(JSON.stringify({ prises: done }))
		if (ids.length && unread) process.exitCode = 1
	} else if (ids.length) process.exitCode = 75 // Un autre passage tient la place : rien n'a été fait, à redemander.
} finally {
	await sql.end()
}
