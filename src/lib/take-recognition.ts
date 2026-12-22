import type { AudioSegment } from '$lib/types'

const endpoint = '/api/upload/recognize'
const staged = new WeakMap<File, Promise<string>>()
let transfers = Promise.resolve()

// Le même objet File peut passer du lot au formulaire simple. Ne pas transférer
// deux fois les octets, même si l'utilisateur valide pendant l'analyse.
export async function identify(file: File, signal: AbortSignal): Promise<AudioSegment['match'] | null> {
	let transfer = staged.get(file)
	if (!transfer) {
		transfer = transfers.then(async () => {
			signal.throwIfAborted()
			const body = new FormData()
			body.append('audio', file)
			const response = await fetch(endpoint, { method: 'POST', body, signal })
			if (!response.ok) throw new Error('Dépôt temporaire impossible')
			return (await response.json()).id as string
		})
		staged.set(file, transfer)
		transfers = transfer.then(() => {}, () => {
			if (staged.get(file) === transfer) staged.delete(file)
		})
	}
	const id = await transfer
	while (!signal.aborted) {
		const response = await fetch(endpoint + '?id=' + id, { signal })
		if (!response.ok) throw new Error('Analyse indisponible')
		if (response.status !== 202) {
			const result = await response.json()
			if (result.failed) throw new Error('Analyse indisponible')
			return result.match
		}
		await new Promise((resolve) => setTimeout(resolve, 1500))
	}
	return null
}

export function forget(file: File) {
	const transfer = staged.get(file)
	staged.delete(file)
	if (transfer) void transfer.then((id) =>
		fetch(endpoint + '?id=' + id, { method: 'DELETE', keepalive: true })
	).catch(() => {})
}

export async function takeToken(file: File) {
	const transfer = staged.get(file)
	staged.delete(file)
	return transfer?.catch(() => undefined)
}
