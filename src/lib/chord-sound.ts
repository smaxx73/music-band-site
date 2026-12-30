/**
 * Faire entendre une position de guitare : ses notes MIDI, jouées par des cordes pincées calculées sur place
 * (Karplus-Strong). Le navigateur n'a pas d'instrument MIDI, et une banque de sons pèserait des mégaoctets.
 */
import type { GuitarShape } from './chord-shapes.ts'

/** Les cordes à vide, de la grave à l'aiguë : mi la ré sol si mi. */
const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]
const LASTS_S = 3
/** D'une corde à la suivante, le temps d'un coup de médiator tranquille. */
const STRUM_S = 0.045

/** Les notes MIDI d'une position, dans l'ordre des cordes ; une corde non jouée n'y est pas. */
export const midiNotes = ({ base, frets }: Pick<GuitarShape, 'base' | 'frets'>): number[] =>
	frets.flatMap((fret, i) => (fret === null ? [] : [OPEN_STRINGS[i] + (fret ? fret + base - 1 : 0)]))

export const frequencyOf = (note: number) => 440 * 2 ** ((note - 69) / 12)

/** Une corde pincée : un bref bruit qui tourne dans une boucle longue d'une période, et s'y adoucit à chaque tour. */
export function pluck(frequency: number, rate: number, seconds = LASTS_S): Float32Array<ArrayBuffer> {
	const period = rate / frequency
	// La moyenne retarde d'un demi-échantillon ; le reste, moins d'un échantillon, passe par un filtre
	// passe-tout. Arrondie, la boucle sonnerait faux dans l'aigu.
	const size = Math.floor(period - 0.5)
	const rest = period - 0.5 - size
	const tune = (1 - rest) / (1 + rest)
	const loss = 0.001 ** (1 / (frequency * seconds))

	// Un bruit toujours le même : le même accord sonne pareil d'une écoute à l'autre.
	let seed = 1
	let soft = 0
	const noise = Array.from({ length: size }, () => {
		seed = (seed * 16807) % 2147483647
		return (soft += 0.55 * ((seed / 2147483647) * 2 - 1 - soft))
	})
	const mean = noise.reduce((sum, value) => sum + value, 0) / size

	const out = new Float32Array(Math.ceil(rate * seconds))
	let lastMean = 0
	let lastOut = 0
	let peak = 0
	for (let n = 0; n < out.length; n++) {
		if (n < size) out[n] = noise[n] - mean
		else {
			const average = 0.5 * loss * (out[n - size] + (n > size ? out[n - size - 1] : 0))
			lastOut = out[n] = tune * average + lastMean - tune * lastOut
			lastMean = average
		}
		peak = Math.max(peak, Math.abs(out[n]))
	}
	const fade = Math.min(out.length, Math.round(rate * 0.2))
	for (let n = 0; n < out.length; n++) out[n] *= Math.min(1, (out.length - n) / fade) / peak
	return out
}

export class ChordSound {
	#ctx: AudioContext | null = null
	#bus: GainNode | null = null

	/** À appeler dans le geste de l'utilisateur : sans lui, le navigateur garde l'audio muet. */
	async strum(notes: number[]) {
		const ctx = (this.#ctx ??= new AudioContext())
		await ctx.resume().catch(() => {})
		// Fermé pendant le réveil de l'audio.
		if (this.#ctx !== ctx) return
		this.#hush()
		const bus = (this.#bus = ctx.createGain())
		bus.gain.value = 0.4
		bus.connect(ctx.destination)
		notes.forEach((note, i) => {
			const samples = pluck(frequencyOf(note), ctx.sampleRate)
			const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
			buffer.copyToChannel(samples, 0)
			const string = ctx.createBufferSource()
			string.buffer = buffer
			string.connect(bus)
			string.start(ctx.currentTime + 0.05 + i * STRUM_S)
		})
	}

	/** L'accord d'avant s'éteint vite, sans claquement. */
	#hush() {
		const bus = this.#bus
		if (!bus || !this.#ctx) return
		bus.gain.setTargetAtTime(0, this.#ctx.currentTime, 0.02)
		setTimeout(() => bus.disconnect(), 200)
		this.#bus = null
	}

	destroy() {
		void this.#ctx?.close().catch(() => {})
		this.#ctx = this.#bus = null
	}
}
