/**
 * Écoute des pistes séparées d'une prise, chacune à son volume.
 *
 * Le lecteur partagé reste maître du temps : la forme d'onde, la grille et ses boucles, les
 * commentaires et le compte des écoutes ne voient aucune différence. Il joue en silence, et les
 * pistes le suivent dans un même contexte audio, donc calées entre elles à l'échantillon près —
 * ce que quatre balises `<audio>` ne feraient pas. Tant que rien n'est changé, c'est la prise
 * elle-même qu'on entend, et rien ne se télécharge.
 */
import {
	CHUNK_S, FADE_S, STEM_RATE, STEMS, chunkAt, chunkCount, chunkRange, defaultMix, gainsOf, isUntouched,
	type Stem, type StemMix, type StemSetting
} from './stems'

/** Ce qui est prêt d'avance : un onglet en arrière-plan n'est réveillé qu'une fois par seconde. */
const AHEAD_S = 15
/** Écart toléré avec le lecteur, qu'on n'entend pas : seul compte de ne pas s'en éloigner. */
const DRIFT_S = 0.1
const START_S = 0.03

type Playing = { source: AudioBufferSourceNode; envelope: GainNode }

export class StemMixer {
	/** Pistes qui ne portent rien : elles suivent les autres instruments. */
	#absent: readonly Stem[]
	mix = $state<StemMix>(defaultMix())
	/** Le passage écouté n'est pas encore arrivé. */
	waiting = $state(false)
	failed = $state(false)
	gains = $derived.by(() => gainsOf(this.mix, this.#absent))
	untouched = $derived.by(() => isUntouched(this.mix, this.#absent))

	#url: (stem: Stem) => string
	#bytes: number
	#media: HTMLMediaElement | null = null
	#context: AudioContext | null = null
	#master: GainNode | null = null
	#buses = new Map<Stem, GainNode>()
	#chunks = new Map<number, AudioBuffer[]>()
	#loading = new Map<number, Promise<void>>()
	#playing: Playing[] = []
	/** Même instant, sur l'horloge du lecteur et sur celle du contexte audio. */
	#anchor: { media: number; context: number } | null = null
	#next = 0
	#drifts = 0
	#timer: ReturnType<typeof setInterval> | null = null
	#abort = new AbortController()

	constructor(url: (stem: Stem) => string, bytes: number, absent: readonly Stem[]) {
		this.#url = url
		this.#bytes = bytes
		this.#absent = absent
	}

	/** À appeler depuis un geste : c'est lui qui autorise le navigateur à jouer du son. */
	set(stem: Stem, change: Partial<StemSetting>) {
		this.mix = { ...this.mix, [stem]: { ...this.mix[stem], ...change } }
		this.failed = false
		if (!isUntouched(this.mix, this.#absent)) this.#open()
		this.#applyGains()
		this.#update()
	}

	reset() {
		this.mix = defaultMix()
		this.#applyGains()
		this.#update()
	}

	/** Suit ce lecteur. Rend de quoi le lâcher. */
	attach(media: HTMLMediaElement): () => void {
		this.#media = media
		const start = () => this.#update()
		const stop = () => this.#silence()
		const volume = () => { if (this.#master) this.#master.gain.value = media.volume }
		const events: [string, () => void][] = [
			['playing', start], ['seeked', start], ['pause', stop], ['seeking', stop], ['waiting', stop],
			['ended', stop], ['emptied', stop], ['volumechange', volume]
		]
		for (const [name, run] of events) media.addEventListener(name, run)
		this.#update()
		return () => {
			for (const [name, run] of events) media.removeEventListener(name, run)
			this.#silence()
			media.muted = false
			if (this.#media === media) this.#media = null
		}
	}

	destroy() {
		this.#abort.abort()
		this.#silence()
		if (this.#media) this.#media.muted = false
		this.#media = null
		this.#chunks.clear()
		void this.#context?.close().catch(() => {})
		this.#context = null
	}

	#open() {
		if (!this.#context) {
			// À la fréquence des fichiers : rien à convertir, et des raccords exacts.
			this.#context = new AudioContext({ sampleRate: STEM_RATE })
			this.#master = this.#context.createGain()
			this.#master.gain.value = this.#media?.volume ?? 1
			this.#master.connect(this.#context.destination)
			for (const stem of STEMS) {
				const bus = this.#context.createGain()
				bus.connect(this.#master)
				this.#buses.set(stem, bus)
			}
			// Sur iPhone, le bouton silencieux couperait ce son-là et pas celui d'un lecteur ordinaire.
			const session = (navigator as { audioSession?: { type: string } }).audioSession
			if (session) session.type = 'playback'
		}
		void this.#context.resume().catch(() => {})
	}

	#applyGains() {
		const context = this.#context
		if (!context) return
		const gains = gainsOf(this.mix, this.#absent)
		for (const stem of STEMS) this.#buses.get(stem)?.gain.setTargetAtTime(gains[stem], context.currentTime, 0.015)
	}

	/** Où en sont les pistes, en temps de la prise. */
	#position(): number | null {
		return this.#anchor && this.#context ? this.#anchor.media + this.#context.currentTime - this.#anchor.context : null
	}

	/** Accorde ce qu'on entend à l'état du lecteur et aux réglages. */
	#update() {
		const media = this.#media
		if (!media) return
		if (this.failed || isUntouched(this.mix, this.#absent) || !this.#context) {
			this.#silence()
			media.muted = false
			return
		}
		const at = chunkAt(media.currentTime, this.#bytes)
		if (media.paused || media.seeking) {
			// Prêt pour l'instant où la lecture partira.
			void this.#load(at)
			return
		}
		const position = this.#position()
		if (position !== null && Math.abs(media.currentTime - position) < DRIFT_S) return
		this.#start()
	}

	#start() {
		const media = this.#media
		const context = this.#context
		if (!media || !context) return
		this.#silence()
		this.#timer = setInterval(() => this.#tick(), 200)
		const at = chunkAt(media.currentTime, this.#bytes)
		if (!this.#chunks.has(at)) {
			// La première fois, la prise continue en attendant ; ensuite, mieux vaut un silence qu'une
			// bouffée de la piste qu'on a coupée.
			this.waiting = true
			void this.#load(at)
			return
		}
		this.waiting = false
		media.muted = true
		this.#anchor = { media: media.currentTime + START_S, context: context.currentTime + START_S }
		this.#next = at
		this.#fill()
	}

	#tick() {
		const media = this.#media
		const context = this.#context
		if (!media || !context) return
		if (context.state !== 'running') {
			void context.resume().catch(() => {})
			return
		}
		const position = this.#position()
		if (position === null) {
			if (this.#chunks.has(chunkAt(media.currentTime, this.#bytes))) this.#start()
			return
		}
		this.#drifts = Math.abs(media.currentTime - position) > DRIFT_S ? this.#drifts + 1 : 0
		if (this.#drifts > 2) this.#start()
		else this.#fill()
	}

	/** Programme ce qui est arrivé, demande la suite, oublie ce qui est loin. */
	#fill() {
		const position = this.#position()
		if (position === null) return
		const last = chunkCount(this.#bytes) - 1
		const until = chunkAt(position + AHEAD_S, this.#bytes)
		while (this.#next <= until && this.#chunks.has(this.#next)) this.#schedule(this.#next++)
		for (let index = this.#next; index <= until; index++) void this.#load(index)
		this.waiting = this.#next <= last && position > this.#next * CHUNK_S
		for (const index of this.#chunks.keys()) if (index < this.#next - 3 || index > until + 1) this.#chunks.delete(index)
	}

	#schedule(index: number) {
		const context = this.#context
		const anchor = this.#anchor
		const buffers = this.#chunks.get(index)
		if (!context || !anchor || !buffers) return
		const { startsAt } = chunkRange(index, this.#bytes)
		const now = context.currentTime - anchor.context + anchor.media
		// Deux morceaux qui se suivent portent le même son au raccord : fondus, ils s'additionnent à 1.
		const from = Math.max(index * CHUNK_S - FADE_S / 2, anchor.media, now)
		const to = (index + 1) * CHUNK_S + FADE_S / 2
		if (from >= to) return
		const when = anchor.context + from - anchor.media
		const end = anchor.context + to - anchor.media
		buffers.forEach((buffer, i) => {
			const source = context.createBufferSource()
			const envelope = context.createGain()
			source.buffer = buffer
			source.connect(envelope).connect(this.#buses.get(STEMS[i])!)
			envelope.gain.setValueAtTime(0, when)
			envelope.gain.linearRampToValueAtTime(1, when + FADE_S)
			envelope.gain.setValueAtTime(1, Math.max(when + FADE_S, end - FADE_S))
			envelope.gain.linearRampToValueAtTime(0, Math.max(when + FADE_S, end))
			source.start(when, Math.max(0, from - startsAt), to - from)
			const playing = { source, envelope }
			this.#playing.push(playing)
			source.onended = () => {
				envelope.disconnect()
				this.#playing = this.#playing.filter((other) => other !== playing)
			}
		})
	}

	#silence() {
		if (this.#timer) clearInterval(this.#timer)
		this.#timer = null
		this.#anchor = null
		this.#drifts = 0
		this.waiting = false
		const now = this.#context?.currentTime ?? 0
		for (const { source, envelope } of this.#playing) {
			// Un arrêt net claquerait.
			envelope.gain.cancelScheduledValues(now)
			envelope.gain.setTargetAtTime(0, now, 0.004)
			source.stop(now + 0.03)
		}
		this.#playing = []
	}

	#load(index: number): Promise<void> {
		if (this.#chunks.has(index)) return Promise.resolve()
		const known = this.#loading.get(index)
		if (known) return known
		const task = this.#fetch(index)
			.then((buffers) => { this.#chunks.set(index, buffers) })
			.catch((error: unknown) => {
				if (this.#abort.signal.aborted) return
				console.error('[pistes]', error)
				// La prise reprend sa voix : mieux vaut l'entendre entière que ne rien entendre.
				this.failed = true
				this.#update()
			})
			.finally(() => this.#loading.delete(index))
		this.#loading.set(index, task)
		return task
	}

	async #fetch(index: number): Promise<AudioBuffer[]> {
		const { from, to } = chunkRange(index, this.#bytes)
		return Promise.all(STEMS.map(async (stem) => {
			const get = () => fetch(this.#url(stem), { headers: { Range: `bytes=${from}-${to}` }, signal: this.#abort.signal })
			let response = await get().catch(() => null)
			if (!response && !this.#abort.signal.aborted) {
				await new Promise((done) => setTimeout(done, 1000))
				response = await get()
			}
			if (response?.status !== 206) throw new Error(`piste ${stem} : ${response?.status}`)
			const data = await response.arrayBuffer()
			this.#abort.signal.throwIfAborted()
			return this.#context!.decodeAudioData(data)
		}))
	}
}
