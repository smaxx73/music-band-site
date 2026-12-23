/**
 * Lecteur partagé de l'application.
 *
 * Un seul élément `<audio>` existe, monté par MiniPlayer dans le layout : il survit
 * donc à la navigation client. Les waveforms des pages ne possèdent pas leur audio,
 * elles s'y attachent comme de simples vues via l'option `media` de WaveSurfer, qui
 * ne met pas le média en pause quand la vue est détruite. Résultat : la lecture n'est
 * jamais coupée en changeant de page, et deux lecteurs ne peuvent pas jouer ensemble.
 */

import { untrack } from 'svelte'
import { reconnectAudio } from '$lib/audio-reconnect'
import { ListenMeter } from '$lib/listen-meter'
import { personalAudioUrl } from '$lib/types'

/** Une prise du groupe. */
export type RecordingTrack = {
	recordingId: number
	songId: number
	songTitle: string
	take: number
	sessionDate: string | null
	durationS: number | null
	/** Version de la pochette du morceau, `null` s'il n'en a pas ; inconnue, elle se devine. */
	coverVersion?: number | null
	personal?: false
}

/**
 * Un enregistrement de l'espace perso. Son `recordingId` est l'id de `personal_recordings`,
 * qui n'a rien à voir avec celui d'une prise : deux pistes ne sont les mêmes que si
 * l'id ET la nature concordent (`sameTrack`).
 */
export type PersonalTrack = {
	personal: true
	recordingId: number
	title: string
	durationS: number | null
	/** Lancé depuis une publication : la barre y mène, `/perso/[id]` n'étant qu'à son propriétaire. */
	sharedBy?: { author: string; postId: number }
}

export type PlayerTrack = RecordingTrack | PersonalTrack

// Le fichier d'une piste peut changer sous la même adresse (son amélioré, recadrage défait).
// Le navigateur rejouerait alors ce qu'il a déjà chargé, Cache-Control ou non : une fois le
// fichier changé, l'adresse porte une version, partout où elle est calculée — le lecteur et
// la waveform doivent s'accorder, sinon l'un recharge le média derrière l'autre.
const fileVersions = new Map<string, number>()

function versioned(url: string): string {
	const version = fileVersions.get(url)
	return version ? `${url}?v=${version}` : url
}

export function audioUrl(recordingId: number): string {
	return versioned(`/audio/${recordingId}.mp3`)
}

export function personalTrackUrl(id: number): string {
	return versioned(personalAudioUrl(id))
}

/** Adresse du fichier d'une piste : `/audio/` pour une prise, `/audio/perso/` sinon. */
export function trackUrl(track: PlayerTrack): string {
	return track.personal ? personalTrackUrl(track.recordingId) : audioUrl(track.recordingId)
}

export function sameTrack(a: PlayerTrack | null | undefined, b: PlayerTrack | null | undefined): boolean {
	return !!a && !!b && a.recordingId === b.recordingId && !!a.personal === !!b.personal
}

class SharedPlayer {
	#reconnect: ReturnType<typeof reconnectAudio> | null = null
	// Toutes les prises jouées passent par ce média, y compris depuis leur page : c'est
	// donc ici, et seulement ici, qu'une écoute se compte.
	#listen = new ListenMeter()
	track = $state<PlayerTrack | null>(null)
	media = $state<HTMLAudioElement | null>(null)
	isPlaying = $state(false)
	currentTime = $state(0)
	duration = $state(0)

	// Prises à enchaîner après celle en cours (« tout écouter » d'un morceau). Vide
	// hors de ce cas : une prise lancée seule remplace la file au lieu de s'y ajouter.
	queue = $state<PlayerTrack[]>([])
	// Identifie la série même sur sa dernière piste, quand la file est déjà vide.
	seriesId = $state<string | null>(null)

	// Nombre de waveforms montées sur le média partagé. Tant qu'il y en a une, la barre
	// du bas reste masquée : elle ferait doublon avec les contrôles déjà à l'écran.
	viewCount = $state(0)

	bindMedia(media: HTMLAudioElement | null) {
		this.#reconnect?.destroy()
		this.#reconnect = media ? reconnectAudio(media) : null
		this.media = media
		const track = untrack(() => this.track)
		if (media && track) media.src = trackUrl(track)
	}

	/**
	 * Charge une prise. Si c'est déjà la piste en cours, le `src` n'est pas retouché :
	 * la lecture continue là où elle en est (cas du retour sur une page qui la porte).
	 */
	load(next: PlayerTrack, autoplay = false) {
		if (!sameTrack(this.track, next)) {
			this.seriesId = null
			this.queue = []
		}
		this.#setTrack(next, autoplay)
	}

	/** Lance la première prise et garde les suivantes en file. */
	playAll(tracks: PlayerTrack[], seriesId: string | null = null) {
		if (tracks.length === 0) return
		this.#setTrack(tracks[0], true)
		this.seriesId = seriesId
		this.queue = tracks.slice(1)
	}

	/** ▶ d'une ligne de prise : met en pause celle qui joue, lance les autres. */
	toggleTrack(next: PlayerTrack) {
		if (sameTrack(this.track, next)) this.toggle()
		else this.load(next, true)
	}

	/** La piste en cours est cette prise du groupe (pas un enregistrement perso de même id). */
	isRecording(recordingId: number): boolean {
		return sameTrack(this.track, { recordingId, songId: 0, songTitle: '', take: 0, sessionDate: null, durationS: null })
	}

	/** La piste en cours est cet enregistrement perso. */
	isPersonal(id: number): boolean {
		return sameTrack(this.track, { personal: true, recordingId: id, title: '', durationS: null })
	}

	isCurrent(track: PlayerTrack): boolean {
		return sameTrack(this.track, track)
	}

	next() {
		const [following, ...rest] = this.queue
		if (!following) { this.seriesId = null; return }
		this.#setTrack(following, true)
		this.queue = rest
	}

	/** Saute à une piste de la file ; celles d'avant sont passées, la suite reste. */
	jumpTo(index: number) {
		const target = this.queue[index]
		if (!target) return
		const rest = this.queue.slice(index + 1)
		this.#setTrack(target, true)
		this.queue = rest
	}

	/**
	 * Fin de piste. On n'enchaîne que si aucune waveform n'est montée : la page d'une
	 * prise dessine sa propre forme d'onde, et y charger la suivante la laisserait
	 * afficher une autre prise que celle qu'on entend.
	 */
	handleEnded() {
		this.isPlaying = false
		this.#listen.reset()
		if (this.viewCount === 0) this.next()
		else { this.queue = []; this.seriesId = null }
	}

	#setTrack(next: PlayerTrack, autoplay: boolean) {
		const isNew = !sameTrack(this.track, next)
		this.track = next

		if (isNew) {
			this.#reconnect?.reset()
			this.#listen.reset()
			this.currentTime = 0
			this.duration = next.durationS ?? 0
			if (this.media) this.media.src = trackUrl(next)
		}

		if (autoplay) this.play()
	}

	/**
	 * Le fichier d'une prise a changé sous la même adresse (son amélioré, ou rendu à
	 * l'original) : on le recharge, à la même position et dans le même état de lecture.
	 * Réaffecter `src`, même identique, relance le chargement.
	 */
	reload(recordingId: number, shiftS = 0) {
		fileVersions.set(`/audio/${recordingId}.mp3`, Date.now())
		if (this.isRecording(recordingId)) this.#reloadFrom(audioUrl(recordingId), shiftS)
	}

	/** Même chose pour un enregistrement perso, dont l'id ne se confond pas avec celui d'une prise. */
	reloadPersonal(id: number, shiftS = 0) {
		fileVersions.set(personalAudioUrl(id), Date.now())
		if (this.isPersonal(id)) this.#reloadFrom(personalTrackUrl(id), shiftS)
	}

	/** `shiftS` : recadrage défait, le même son se trouve plus loin dans le fichier. */
	#reloadFrom(src: string, shiftS: number) {
		const media = this.media
		if (!media) return
		// Pas encore écouté : rien à retrouver, on repart du début.
		const at = media.currentTime > 0 ? media.currentTime + shiftS : 0
		const wasPlaying = !media.paused
		this.#reconnect?.stop()
		if (wasPlaying) this.#reconnect?.requestPlay()
		media.addEventListener(
			'loadedmetadata',
			() => {
				media.currentTime = at
				if (wasPlaying) this.play()
			},
			{ once: true }
		)
		media.src = src
	}

	/**
	 * Position lue pendant la lecture (`timeupdate` du média). Une écoute acquise est
	 * envoyée une fois ; un échec réseau la perd sans rien gêner. Les enregistrements
	 * perso ne se comptent pas, même partagés dans un groupe.
	 */
	noteProgress(time: number, paused: boolean) {
		const track = this.track
		if (!track || track.personal) return
		if (paused) {
			this.#listen.pause()
			return
		}
		const duration = Number.isFinite(this.duration) && this.duration > 0 ? this.duration : track.durationS
		if (!this.#listen.advance(time, duration)) return
		// `keepalive` : la requête part même si l'onglet se ferme juste après.
		fetch(`/api/recordings/${track.recordingId}/listens`, { method: 'POST', keepalive: true }).catch(() => {})
	}

	play() {
		this.#reconnect?.requestPlay()
		this.media?.play().catch(() => {})
	}

	pause() {
		this.#reconnect?.stop()
		this.media?.pause()
	}

	toggle() {
		if (!this.media) return
		if (this.media.paused) this.play()
		else this.pause()
	}

	seek(seconds: number) {
		if (!this.media || !isFinite(seconds)) return
		const duration = Number.isFinite(this.duration) && this.duration > 0 ? this.duration : Infinity
		const time = Math.max(0, Math.min(seconds, duration))
		// `timeupdate` n'est pas immédiat après un seek : mettre aussi le store à jour
		// évite que l'indicateur affiche brièvement l'ancienne position.
		this.currentTime = time
		this.media.currentTime = time
	}

	/** Ferme la barre et libère le média. */
	close() {
		this.pause()
		this.#reconnect?.reset()
		this.track = null
		this.seriesId = null
		this.queue = []
		this.isPlaying = false
		this.currentTime = 0
		this.duration = 0
		if (this.media) {
			this.media.removeAttribute('src')
			this.media.load()
		}
	}

	// Ces deux méthodes sont appelées depuis un `$effect`. Sans `untrack`, la lecture
	// de `viewCount` y serait suivie et l'écriture ré-invaliderait l'effet en boucle
	// (effect_update_depth_exceeded), ce qui casse tout l'arbre d'effets de la page.
	attachView() {
		untrack(() => { this.viewCount += 1 })
	}

	detachView() {
		untrack(() => { this.viewCount = Math.max(0, this.viewCount - 1) })
	}
}

export const player = new SharedPlayer()
