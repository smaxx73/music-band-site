import type { AudioSegment } from '$lib/types'

const endpoint = '/api/upload/recognize'
const staged = new WeakMap<File, Promise<string>>()
let transfers = Promise.resolve()

/** Où en est la reconnaissance d'un fichier, pour l'écran. */
export type RecognitionPhase =
	| { step: 'waiting' } // un autre fichier de la série part avant lui
	| { step: 'sending'; percent: number }
	| { step: 'queued' } // le serveur termine une autre analyse
	| { step: 'analyzing' }

// Fichiers déposés pour l'analyse et pas encore repris par un envoi : la fermeture de
// l'onglet ne démonte aucun composant, c'est donc ici qu'on les abandonne.
const live = new Set<string>()
if (typeof window !== 'undefined') {
	window.addEventListener('pagehide', (event) => {
		// Une page mise en cache (retour arrière possible) les garde : le serveur les oublie
		// seul si plus personne ne demande où en est l'analyse.
		if (event.persisted) return
		for (const id of live) discardStaged(id)
	})
}

function discardStaged(id: string) {
	live.delete(id)
	void fetch(endpoint + '?id=' + id, { method: 'DELETE', keepalive: true }).catch(() => {})
}

/**
 * XMLHttpRequest plutôt que fetch, comme pour l'envoi d'une prise : c'est le seul moyen de
 * suivre la progression d'un fichier de plusieurs dizaines de Mo.
 */
function sendForAnalysis(file: File, signal: AbortSignal, onProgress: (percent: number) => void) {
	return new Promise<string>((resolve, reject) => {
		const xhr = new XMLHttpRequest()
		const body = new FormData()
		body.append('audio', file)
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
		}
		xhr.onload = () => {
			try {
				if (xhr.status < 200 || xhr.status >= 300) throw new Error()
				resolve(JSON.parse(xhr.responseText).id as string)
			} catch {
				reject(new Error('Dépôt temporaire impossible'))
			}
		}
		xhr.onerror = () => reject(new Error('Dépôt temporaire impossible'))
		xhr.onabort = () => reject(new DOMException('Abandonné', 'AbortError'))
		signal.addEventListener('abort', () => xhr.abort(), { once: true })
		xhr.open('POST', endpoint)
		xhr.send(body)
	})
}

// Le même objet File peut passer du lot au formulaire simple. Ne pas transférer
// deux fois les octets, même si l'utilisateur valide pendant l'analyse.
export async function identify(
	file: File,
	signal: AbortSignal,
	onPhase: (phase: RecognitionPhase) => void = () => {}
): Promise<AudioSegment['match'] | null> {
	let transfer = staged.get(file)
	if (!transfer) {
		onPhase({ step: 'waiting' })
		transfer = transfers.then(async () => {
			signal.throwIfAborted()
			onPhase({ step: 'sending', percent: 0 })
			const id = await sendForAnalysis(file, signal, (percent) => onPhase({ step: 'sending', percent }))
			live.add(id)
			return id
		})
		staged.set(file, transfer)
		transfers = transfer.then(() => {}, () => {
			if (staged.get(file) === transfer) staged.delete(file)
		})
	}
	const id = await transfer
	// Chaque demande dit aussi au serveur que la page est toujours là : sans elle, il
	// abandonne l'analyse (onglet fermé sans prévenir, téléphone qui a coupé l'application).
	while (!signal.aborted) {
		const response = await fetch(endpoint + '?id=' + id, { signal })
		if (!response.ok) throw new Error('Analyse indisponible')
		const result = await response.json()
		if (response.status !== 202) {
			if (result.failed) throw new Error('Analyse indisponible')
			return result.match
		}
		onPhase({ step: result.queued ? 'queued' : 'analyzing' })
		await new Promise((resolve) => setTimeout(resolve, 1500))
	}
	return null
}

export function forget(file: File) {
	const transfer = staged.get(file)
	staged.delete(file)
	if (transfer) void transfer.then((id) => discardStaged(id)).catch(() => {})
}

/** L'envoi reprend le fichier déjà déposé : il n'est plus à abandonner. */
export async function takeToken(file: File) {
	const transfer = staged.get(file)
	staged.delete(file)
	const id = await transfer?.catch(() => undefined)
	if (id) live.delete(id)
	return id
}
