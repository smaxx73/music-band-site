// Crêtes d'une prise réduites en barres, pour les formes d'onde des listes (vue session).
// Gardées le temps de l'onglet : replier puis rouvrir un morceau, ou passer d'une prise à
// l'autre dans sa ligne, ne redemande rien au serveur, dont le premier calcul passe par ffmpeg.

export type WaveBars = { bars: number[]; duration: number }

const cache = new Map<string, Promise<WaveBars | null>>()

export function loadWaveBars(recordingId: number, count: number, fallbackDuration: number | null): Promise<WaveBars | null> {
	const key = `${recordingId}:${count}`
	let pending = cache.get(key)
	if (!pending) {
		pending = fetchBars(recordingId, count, fallbackDuration)
		cache.set(key, pending)
		// Un échec (réseau, prise retirée) ne doit pas rester en cache pour tout l'onglet.
		pending.then(result => { if (!result) cache.delete(key) })
	}
	return pending
}

async function fetchBars(recordingId: number, count: number, fallbackDuration: number | null): Promise<WaveBars | null> {
	try {
		const res = await fetch(`/api/recordings/${recordingId}/peaks`)
		if (!res.ok) return null
		const data: { peaks: number[]; duration: number | null } = await res.json()
		const n = Math.min(count, data.peaks.length)
		const step = data.peaks.length / n
		const raw = Array.from({ length: n }, (_, i) => {
			let max = 0
			for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++)
				max = Math.max(max, Math.abs(data.peaks[j]))
			return max
		})
		// Rapportée à sa propre crête, comme la forme d'onde du lecteur : une prise captée
		// au téléphone, loin du groupe, ne tenait sinon qu'en pointillés.
		const top = Math.max(...raw) || 1
		const bars = raw.map(max => Math.min(100, Math.max(6, (max / top) * 100)))
		return { bars, duration: data.duration ?? fallbackDuration ?? 0 }
	} catch {
		return null
	}
}
