// Les images d'une vidéo, envoyées à la suite pour être assemblées ailleurs : pour chacune, combien de fois elle se répète,
// son poids, puis son JPEG. Une image qui ne bouge pas ne voyage qu'une fois. Écrit par le navigateur, relu par le serveur.

/** Trente secondes : au-delà, ce n'est pas un bilan. */
export const MAX_FRAMES = 900
export const MAX_FRAME_BYTES = 1024 * 1024
const HEADER = 8

export function frameHeader(repeat: number, bytes: number): Uint8Array<ArrayBuffer> {
	const header = new Uint8Array(HEADER)
	const view = new DataView(header.buffer)
	view.setUint32(0, repeat)
	view.setUint32(4, bytes)
	return header
}

/** Relit le paquet au fil de l'eau : jamais plus d'une image en mémoire. Lève une erreur dès que quelque chose cloche. */
export async function* readFrames(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<{ repeat: number; jpeg: Uint8Array }> {
	let parts: Uint8Array[] = []
	let held = 0
	let total = 0
	let wanted: { repeat: number; bytes: number } | null = null
	const take = (n: number) => {
		const out = new Uint8Array(n)
		let at = 0
		while (at < n) {
			const part = parts[0], used = Math.min(part.length, n - at)
			out.set(part.subarray(0, used), at)
			at += used
			if (used === part.length) parts.shift()
			else parts[0] = part.subarray(used)
		}
		held -= n
		return out
	}
	for await (const chunk of chunks) {
		if (!chunk.length) continue
		parts.push(chunk)
		held += chunk.length
		for (;;) {
			if (!wanted) {
				if (held < HEADER) break
				const view = new DataView(take(HEADER).buffer)
				wanted = { repeat: view.getUint32(0), bytes: view.getUint32(4) }
				total += wanted.repeat
				if (wanted.repeat < 1 || total > MAX_FRAMES) throw new Error('trop d’images')
				if (wanted.bytes < 4 || wanted.bytes > MAX_FRAME_BYTES) throw new Error('image trop lourde')
			}
			if (held < wanted.bytes) break
			const jpeg = take(wanted.bytes)
			if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('image illisible')
			yield { repeat: wanted.repeat, jpeg }
			wanted = null
		}
	}
	if (wanted || held || !total) throw new Error('paquet incomplet')
}
