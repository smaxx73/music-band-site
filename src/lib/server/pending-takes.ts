import { randomUUID } from 'node:crypto'
import { unlink, stat } from 'node:fs/promises'
import type { ReceivedAudio } from './upload-stream'
import { recognizeWhole } from './music'
import type { AudioSegment } from '$lib/types'

type FileData = Extract<ReceivedAudio, { ok: true }>
type Pending = {
	userId: number
	groupId: number
	file: FileData
	size: number
	match?: AudioSegment['match'] | null
	failed?: boolean
	/** L'analyse a commencé : elle n'attend plus derrière une autre. */
	started: boolean
	/** Dernière demande de la page : tant que l'analyse dure, elle demande où on en est. */
	seen: number
	analysis: AbortController
	timer: NodeJS.Timeout
}
const pending = new Map<string, Pending>()
const lifetime = 30 * 60_000
// Une page qui n'a rien demandé depuis 3 minutes est partie sans prévenir (onglet fermé,
// téléphone qui a suspendu le navigateur). Pas moins : un onglet en arrière-plan ne relance
// ses minuteries qu'une fois par minute.
const silence = 3 * 60_000

function remove(id: string) {
	const entry = pending.get(id)
	if (!entry) return
	clearTimeout(entry.timer)
	pending.delete(id)
	// Une analyse dont personne n'attendra le résultat est arrêtée, en file comme en cours.
	if (entry.match === undefined && !entry.failed) entry.analysis.abort()
	return entry
}

// Une seule ronde pour tous les fichiers en attente, et seulement s'il y en a.
let sweeper: NodeJS.Timeout | null = null
function sweep() {
	const now = Date.now()
	for (const [id, entry] of pending) {
		if (entry.match === undefined && !entry.failed && now - entry.seen > silence) discard(id)
	}
	if (!pending.size && sweeper) { clearInterval(sweeper); sweeper = null }
}

export function lookup(id: string, userId: number, groupId: number) {
	const entry = pending.get(id)
	if (entry?.userId === userId && entry.groupId === groupId) {
		entry.seen = Date.now()
		return entry
	}
}

export function discard(id: string) {
	const entry = remove(id)
	if (entry) void unlink(entry.file.tmpPath).catch(() => {})
}

// La route d'envoi devient seule responsable du fichier dès qu'elle le réclame.
export function claim(id: string, userId: number, groupId: number) {
	if (lookup(id, userId, groupId)) return remove(id)?.file
}

export async function stage(file: FileData, userId: number, groupId: number) {
	const size = (await stat(file.tmpPath)).size
	let total = size
	for (const entry of pending.values()) if (entry.userId === userId) total += entry.size
	if (total > 1024 ** 3) return null

	const id = randomUUID()
	const entry: Pending = {
		userId, groupId, file, size,
		started: false,
		seen: Date.now(),
		analysis: new AbortController(),
		timer: setTimeout(() => discard(id), lifetime).unref()
	}
	pending.set(id, entry)
	sweeper ??= setInterval(sweep, 30_000).unref()
	recognizeWhole(groupId, file.tmpPath, entry.analysis.signal, () => (entry.started = true)).then(
		(match) => { entry.match = match },
		(error) => {
			entry.failed = true
			if (pending.has(id)) console.error('[recognition]', error)
		}
	)
	return id
}
