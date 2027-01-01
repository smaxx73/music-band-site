import { spawn } from 'child_process'
import { randomUUID } from 'crypto'
import { once } from 'events'
import { createReadStream, createWriteStream } from 'fs'
import { mkdir, unlink } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Transform, type Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { MAX_FRAMES, readFrames } from '$lib/frame-pack'
import { lowerPriority } from './ffmpeg'

// La vidéo du bilan, assemblée ici pour les navigateurs qui ne savent pas encoder (Firefox sur Android) : ils dessinent les
// images, le serveur n'en fait qu'un MP4. Rien n'est gardé.

const DIR = join(tmpdir(), 'band-year-review')
const TIMEOUT_MS = 3 * 60_000
/** Une vingtaine de mégaoctets en pratique. */
export const MAX_PACK_BYTES = 80 * 1024 * 1024
/** Une à la fois ; au-delà de quelques-unes en attente, mieux vaut le dire que faire patienter. */
const MAX_WAITING = 3

let last: Promise<unknown> = Promise.resolve()
let waiting = 0
export const videoQueueFull = () => waiting >= MAX_WAITING

/** Rend le chemin du fichier : à l'appelant de l'effacer. */
export async function assembleVideo(body: Readable): Promise<string> {
	await mkdir(DIR, { recursive: true })
	const pack = join(DIR, `${randomUUID()}.pack`)
	waiting++
	try {
		// Reçu d'abord, assemblé ensuite : un téléphone au réseau lent ne retient pas le tour des autres.
		let received = 0
		await pipeline(body, new Transform({
			transform(chunk: Buffer, _, done) {
				received += chunk.length
				done(received > MAX_PACK_BYTES ? new Error('paquet trop lourd') : null, chunk)
			}
		}), createWriteStream(pack))
		const job = last.then(() => assemble(createReadStream(pack)))
		last = job.catch(() => {})
		return await job
	} finally {
		waiting--
		await unlink(pack).catch(() => {})
	}
}

async function assemble(body: AsyncIterable<Uint8Array>): Promise<string> {
	const target = join(DIR, `${randomUUID()}.mp4`)
	const ff = spawn('ffmpeg', [
		'-v', 'error', '-y',
		// Une image qui s'annonce plus grande que prévu n'est pas décodée.
		'-max_pixels', '1000000', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', 'pipe:0',
		'-frames:v', String(MAX_FRAMES),
		'-vf', 'scale=720:1280:out_color_matrix=bt709:out_range=tv,format=yuv420p',
		'-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-profile:v', 'main', '-threads', '2',
		'-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
		'-movflags', '+faststart', target
	], { stdio: ['pipe', 'ignore', 'pipe'] })
	lowerPriority(ff)
	let said = ''
	ff.stderr.on('data', (d: Buffer) => { said = (said + d).slice(-500) })
	// ffmpeg arrêté en route ferme son entrée : c'est son code de sortie qui raconte l'échec.
	ff.stdin.on('error', () => {})
	const timer = setTimeout(() => ff.kill('SIGKILL'), TIMEOUT_MS)
	const ended = new Promise<number | null>((resolve, reject) => { ff.on('error', reject); ff.on('close', resolve) })
	ended.catch(() => {})
	try {
		for await (const { repeat, jpeg } of readFrames(body)) {
			for (let i = 0; i < repeat; i++) {
				if (ff.exitCode !== null || ff.signalCode !== null) throw new Error('ffmpeg arrêté')
				if (!ff.stdin.write(jpeg)) await Promise.race([once(ff.stdin, 'drain'), ended])
			}
		}
		ff.stdin.end()
		const code = await ended
		if (code !== 0) throw new Error(`ffmpeg ${code} : ${said}`)
		return target
	} catch (err) {
		ff.kill('SIGKILL')
		await ended.catch(() => {})
		await unlink(target).catch(() => {})
		throw err
	} finally {
		clearTimeout(timer)
	}
}
