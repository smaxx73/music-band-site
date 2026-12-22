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
	timer: NodeJS.Timeout
}
const pending = new Map<string, Pending>()
const lifetime = 30 * 60_000

function remove(id: string) {
	const entry = pending.get(id)
	if (!entry) return
	clearTimeout(entry.timer)
	pending.delete(id)
	return entry
}

export function lookup(id: string, userId: number, groupId: number) {
	const entry = pending.get(id)
	if (entry?.userId === userId && entry.groupId === groupId) return entry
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
		timer: setTimeout(() => discard(id), lifetime).unref()
	}
	pending.set(id, entry)
	recognizeWhole(groupId, file.tmpPath, () => pending.has(id)).then(
		(match) => { entry.match = match },
		(error) => {
			entry.failed = true
			if (pending.has(id)) console.error('[recognition]', error)
		}
	)
	return id
}
