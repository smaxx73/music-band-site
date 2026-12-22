import { takeToken } from '$lib/take-recognition'
import type { AudioTrim } from '$lib/types'
import { createSong, placeholderSongTitle, type CreatedSong } from '$lib/songs'

/**
 * Envoi d'un fichier audio depuis le navigateur, partagé par `/upload` (fichier choisi)
 * et `/record` (enregistrement fait sur place) : même route, mêmes erreurs, même suivi.
 */

export type DuplicateInfo = { id: number; take: number; session_date: string; song_title: string }

export function trimFields(trim: AudioTrim | null): Record<string, string> {
	return trim ? { trim_start: trim.startS.toFixed(3), trim_end: trim.endS.toFixed(3) } : {}
}

/** Le serveur a reconnu le fichier (ou la vidéo) : `409` avec la prise existante. */
export class DuplicateError extends Error {
	duplicate: DuplicateInfo
	constructor(duplicate: DuplicateInfo) {
		super('doublon')
		this.duplicate = duplicate
	}
}

/**
 * XMLHttpRequest plutôt que fetch : c'est le seul moyen de suivre la progression
 * de l'envoi, qui dure sur un fichier de plusieurs dizaines de Mo.
 */
export async function sendAudioFile<T>(
	url: string,
	file: File,
	fields: Record<string, string>,
	onProgress?: (percent: number) => void
): Promise<T> {
	const token = url === '/api/upload' && !fields.youtube_url ? await takeToken(file) : undefined
	if (token) {
		const response = await fetch(url + '?' + new URLSearchParams(fields), {
			method: 'POST', headers: { 'x-pending-take': token }
		})
		if (response.status !== 410) {
			const data = await response.json()
			if (response.status === 409 && data.duplicate) throw new DuplicateError(data.duplicate)
			if (!response.ok) throw new Error(data.error ?? 'Envoi impossible.')
			onProgress?.(100)
			return data
		}
	}
	return new Promise((resolve, reject) => {
		const formData = new FormData()
		for (const [name, value] of Object.entries(fields)) formData.append(name, value)
		// Le fichier en dernier : les champs sont ainsi lus avant que le flux audio n'arrive.
		formData.append('audio', file)

		const xhr = new XMLHttpRequest()

		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100))
		}

		xhr.onload = () => {
			try {
				const data = JSON.parse(xhr.responseText)
				if (xhr.status === 409 && data.duplicate) {
					reject(new DuplicateError(data.duplicate))
				} else if (xhr.status >= 200 && xhr.status < 300) {
					resolve(data)
				} else {
					reject(new Error(data.error ?? `Erreur ${xhr.status}`))
				}
			} catch {
				if (xhr.status === 413) {
					reject(new Error('Fichier trop volumineux (maximum 200 Mo).'))
				} else {
					reject(new Error(`Réponse invalide du serveur (HTTP ${xhr.status}).`))
				}
			}
		}

		xhr.onerror = () => reject(new Error('Erreur réseau.'))

		xhr.open('POST', url)
		xhr.send(formData)
	})
}

/**
 * Écran de découpe d'un import. `titre` porte le titre commun déjà saisi pour un import
 * perso : sans lui, l'écran repartirait de son propre défaut et le titre tapé se perdrait.
 */
export function splitUrl(importId: string, title?: string): string {
	const trimmed = title?.trim()
	return trimmed ? `/decoupe/${importId}?titre=${encodeURIComponent(trimmed)}` : `/decoupe/${importId}`
}

export type NewSession = {
	date: string
	type: string
	title?: string
	location?: string
	/** Coordonnées d'une adresse ponctuelle choisie dans la Base Adresse Nationale. */
	location_coords?: { lat: number; lon: number } | null
}

/** Crée une session à la volée ; lève une erreur lisible en cas d'échec. */
export async function createSession(session: NewSession | { link_event_id: number }): Promise<number> {
	const res = await fetch('/api/sessions', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...session, members: [] })
	})
	const json = await res.json().catch(() => ({}))
	if (!res.ok) throw new Error(json.error ?? 'Erreur création session.')
	return json.id
}

/**
 * Un fichier d'un envoi par lots — plusieurs fichiers choisis d'un coup sur `/upload`, ou
 * une série de prises enregistrées d'affilée sur `/record` : il devient une prise de la
 * session, rattachée à son propre morceau. Les fichiers partent un par un, chacun par
 * `POST /api/upload` comme un envoi seul.
 */
export type BatchItem = {
	key: number
	file: File
	songId: string
	/** Morceau proposé : l'écran le dit tant qu'on n'y touche pas. */
	proposedSong: string
	/** D'où vient la proposition : le nom du fichier, ou la prise d'avant dans une série. */
	proposedFrom?: 'file' | 'previous' | 'audio'
	manual?: boolean
	completeness?: string
	/** Pour une prise enregistrée sur place, à la place du nom de fichier généré. */
	label?: string
	durationS?: number
	trim?: AudioTrim | null
	/** Réécoute dans la liste : retrouver quel morceau c'était. */
	previewUrl?: string
	status: 'pending' | 'sending' | 'converting' | 'done' | 'duplicate' | 'error'
	progress: number
	recording?: { id: number; take: number }
	duplicate?: DuplicateInfo
	error?: string
}

/** Envoyé, ou déjà là : un fichier qu'un nouvel essai n'a pas à renvoyer. */
export function batchItemSettled(item: BatchItem): boolean {
	return item.status === 'done' || item.status === 'duplicate'
}

/**
 * Un fichier après l'autre : la conversion est la partie coûteuse, et le serveur n'en
 * gagnerait rien à en mener plusieurs de front. Un échec n'arrête pas la série, il se
 * réessaie ensuite seul ; un doublon est simplement signalé. Les éléments sont modifiés
 * sur place : passés depuis un `$state`, l'écran suit leur progression.
 */
export async function sendBatchItems(
	items: BatchItem[],
	sessionId: number,
	onSettled?: (item: BatchItem) => void
): Promise<void> {
	for (const item of items) {
		item.status = 'sending'
		item.progress = 0
		item.error = undefined
		try {
			const created = await sendAudioFile<{ id: number; take: number }>(
				'/api/upload',
				item.file,
				{ session_id: String(sessionId), song_id: item.songId, completeness_manual: item.completeness ?? '', ...trimFields(item.trim ?? null) },
				(p) => {
					item.progress = p
					if (p >= 100) item.status = 'converting'
				}
			)
			item.recording = { id: created.id, take: created.take }
			item.status = 'done'
		} catch (err) {
			if (err instanceof DuplicateError) {
				item.duplicate = err.duplicate
				item.status = 'duplicate'
			} else {
				item.error = err instanceof Error ? err.message : 'Erreur inattendue.'
				item.status = 'error'
			}
		}
		onSettled?.(item)
	}
}

/**
 * Comme « Nommer plus tard » de la découpe : chaque fichier sans morceau reçoit le sien,
 * « À nommer — … » à l'heure du fichier. Un par fichier, pas un pour tous : regrouper
 * à tort serait plus pénible à défaire que renommer. Rend l'erreur à afficher, ou null.
 */
export async function nameBatchItemsLater(
	items: BatchItem[],
	songTitles: string[],
	oncreate: (song: CreatedSong) => void
): Promise<string | null> {
	const taken = [...songTitles]
	for (const item of items) {
		if (item.songId) continue
		const result = await createSong(placeholderSongTitle(new Date(item.file.lastModified), taken))
		if (!result.ok) return result.error
		taken.push(result.song.title)
		oncreate(result.song)
		item.songId = String(result.song.id)
	}
	return null
}
