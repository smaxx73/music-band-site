<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte'
	import { browser } from '$app/environment'
	import { beforeNavigate, goto } from '$app/navigation'
	import Icon from './Icon.svelte'
	import ConfirmDialog from './ConfirmDialog.svelte'
	import type { AudioTrim } from '$lib/types'
	import TrimNotice from '$lib/components/TrimNotice.svelte'
	import {
		appendChunk,
		assembleTake,
		beginTake,
		deleteTakes,
		findPendingTakes,
		type RecordedTake,
		type StoredTake
	} from '$lib/recording-store'

	/**
	 * Enregistrement en direct depuis le navigateur : micro du PC, du téléphone ou
	 * interface audio. Le résultat est un `File` ordinaire, remis à la page d'upload qui
	 * l'envoie comme n'importe quel fichier (prise simple ou import à découper).
	 */
	let {
		disabled = false,
		onchange,
		ontrimchange,
		onbusychange,
		onkeep,
		finishLabel,
		collapsed = $bindable(false),
		autoArm = false
	}: {
		disabled?: boolean
		/** Enregistrement prêt à envoyer (et sa durée), ou `null` quand il est écarté. */
		onchange: (file: File | null, durationS: number) => void
		/** Bornes à appliquer au fichier lors de l'envoi ; null garde tout l'audio. */
		ontrimchange?: (trim: AudioTrim | null) => void
		/** Vrai tant qu'un enregistrement est en cours : la page ne doit pas démonter le composant. */
		onbusychange?: (busy: boolean) => void
		/**
		 * Mode série : la prise terminée est confiée à la page, qui l'enverra avec les
		 * autres, et le micro reste ouvert, prêt pour la suivante. Absent, une seule
		 * prise à la fois.
		 */
		onkeep?: (take: RecordedTake) => void
		/**
		 * Libellé de l'action qui conclut l'écran de fin : elle replie l'enregistreur
		 * (`collapsed`) pour laisser la place au formulaire de la page. Absent, ce
		 * formulaire suit directement l'enregistreur.
		 */
		finishLabel?: string
		collapsed?: boolean
		/** Ouvre le micro dès l'arrivée quand l'accès est déjà accordé : la page n'est faite que pour ça. */
		autoArm?: boolean
	} = $props()

	// Aligné sur MAX_UPLOAD_SIZE (src/lib/server/upload-stream.ts) : au-delà, le serveur
	// refuserait le fichier. On s'arrête un peu avant, l'enveloppe multipart compte aussi.
	const MAX_BYTES = 195 * 1024 * 1024
	const WARN_BYTES = 170 * 1024 * 1024
	// Un bloc toutes les 5 s : c'est ce qu'on perd au pire si l'onglet plante.
	const TIMESLICE_MS = 5000
	// 192 kbit/s : le débit de stockage de l'application (`STORAGE_BITRATE`), pour ne pas
	// capter moins bien qu'on ne stocke ; ~2 h 20 sous la limite d'envoi.
	const BITRATE = 192_000
	// En deçà, il n'y a rien à perdre : annuler ne demande pas confirmation.
	const CONFIRM_CANCEL_ABOVE_S = 5
	const MIN_TRIM_S = 0.5
	// En deçà, le doigt a juste tremblé en se posant sur la poignée : rien n'est coupé.
	const DRAG_THRESHOLD_PX = 6
	// « Terminer » et les actions de fin peuvent tomber au même endroit : le second toucher
	// d'un double toucher ne doit rien décider.
	const DOUBLE_TAP_MS = 400

	type Phase = 'idle' | 'arming' | 'armed' | 'starting' | 'recording' | 'paused' | 'stopping' | 'done'
	let phase = $state<Phase>('idle')
	// Prêt et en cours se ressemblent trop pour qu'un chrono à 0:00 ou un point rouge suffisent :
	// se croire en train d'enregistrer, c'est perdre la prise.
	const STATUS: Record<Phase, string> = {
		idle: 'Micro fermé',
		arming: 'Ouverture du micro…',
		armed: 'Prêt à enregistrer',
		starting: 'Préparation de l’enregistrement…',
		recording: 'Enregistrement en cours',
		paused: 'En pause',
		stopping: 'Finalisation de l’enregistrement…',
		done: ''
	}
	let error = $state<string | null>(null)
	let warning = $state<string | null>(null)
	// Dit qu'une annulation a bien eu lieu : l'écran revient sinon au point de départ sans un mot.
	let notice = $state<string | null>(null)

	let devices = $state<MediaDeviceInfo[]>([])
	let deviceId = $state('')

	let elapsedS = $state(0)
	let sizeBytes = $state(0)
	let level = $state(0) // crête lissée, 0..1
	let clipping = $state(false)

	// Restés dans la copie de secours, du plus ancien au plus récent : une série en laisse
	// plusieurs.
	let pending = $state<StoredTake[]>([])
	const pendingDurationS = $derived(pending.reduce((sum, t) => sum + t.durationS, 0))
	const pendingSizeBytes = $derived(pending.reduce((sum, t) => sum + t.sizeBytes, 0))
	let pendingLoaded = $state(false)
	let pendingBusy = $state(false)
	let backupOk = $state(true)
	let wakeLockOk = $state(true)

	let previewUrl = $state<string | null>(null)
	let resultFile = $state<File | null>(null)
	// La prise conservée derrière le résultat : « Recommencer » efface sa copie de secours.
	let resultTake: StoredTake | null = null
	let trimDuration = $state(0)
	let trimStart = $state(0)
	let trimEnd = $state(0)
	// Replié tant qu'on ne le demande pas : un enregistrement part entier par défaut.
	let trimOpen = $state(false)
	let previewing = $state(false)
	// Position réellement lue, tracée sur la forme d'onde : c'est elle qui prouve qu'on
	// entend la sélection, et non le début du fichier.
	let playheadS = $state<number | null>(null)
	let revealing = $state(false)
	let previewRaf = 0
	let waveBars = $state<number[]>([])
	let audioEl = $state<HTMLAudioElement | null>(null)
	let timelineEl = $state<HTMLDivElement | null>(null)
	let dragging: 'start' | 'end' | null = null
	let dragOrigin: { x: number; seconds: number; moved: boolean } | null = null
	let wavePeaks: number[] = []
	const selectedDuration = $derived(Math.max(0, trimEnd - trimStart))
	const hasTrim = $derived(trimStart > 0.01 || trimEnd < trimDuration - 0.01)

	let stream: MediaStream | null = null
	let audioCtx: AudioContext | null = null
	let analyser: AnalyserNode | null = null
	let rafId = 0
	let recorder: MediaRecorder | null = null
	let chunks: Blob[] = []
	let take: StoredTake | null = null
	let seq = 0
	let segmentStartedAt = 0 // horodatage du dernier démarrage/reprise
	let elapsedBeforeSegment = 0
	let timerId: ReturnType<typeof setInterval> | null = null
	let clipUntil = 0
	let wakeLock: WakeLockSentinel | null = null
	let destroyed = false
	// Ce que la confirmation en cours abandonnerait : l'enregistrement qui vient de se
	// terminer, ou les prises non envoyées retrouvées.
	let confirming = $state<'result' | 'pending' | 'leave' | null>(null)
	let leaveTo: URL | null = null
	let leaving = false
	let resultAt = 0
	let finishEl = $state<HTMLButtonElement | null>(null)
	let backEl = $state<HTMLButtonElement | null>(null)

	// Le serveur n'en sait rien : il suppose que oui, sans quoi la page s'ouvrirait sur
	// « ce navigateur ne permet pas d'enregistrer » le temps que le script arrive.
	const supported =
		!browser || (!!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined')

	const busy = $derived(phase === 'starting' || phase === 'recording' || phase === 'paused' || phase === 'stopping')
	$effect(() => onbusychange?.(busy))

	onMount(async () => {
		try {
			pending = await findPendingTakes()
		} catch {
			// Pas de stockage local : rien à reprendre, l'enregistrement marchera sans secours.
		} finally {
			pendingLoaded = true
		}
		if (autoArm && supported && !pending.length && (await micAlreadyAllowed()) && !destroyed && phase === 'idle') arm()
	})

	/**
	 * Une navigation dans l'application démonte l'enregistreur, donc coupe la prise, sans
	 * passer par `beforeunload` : au téléphone, un onglet touché par mégarde y suffirait.
	 */
	beforeNavigate((navigation) => {
		if (!busy || leaving || navigation.willUnload || !navigation.to) return
		navigation.cancel()
		leaveTo = navigation.to.url
		confirming = 'leave'
	})

	function leaveAnyway() {
		confirming = null
		if (!leaveTo) return
		leaving = true
		goto(leaveTo)
	}

	onDestroy(() => {
		destroyed = true
		// Le rendu serveur exécute aussi ce hook : sans navigateur il n'y a rien à libérer,
		// et `cancelAnimationFrame` n'existe pas dans Node.
		if (typeof window === 'undefined') return
		if (recorder && recorder.state !== 'inactive') recorder.stop()
		releaseInput()
		stopTimer()
		releaseWakeLock()
		cancelAnimationFrame(previewRaf)
		if (previewUrl) URL.revokeObjectURL(previewUrl)
		window.removeEventListener('beforeunload', onBeforeUnload)
		document.removeEventListener('visibilitychange', onVisibility)
	})

	// ─── Entrée audio ──────────────────────────────────────────────────────

	async function micAlreadyAllowed(): Promise<boolean> {
		try {
			const status = await navigator.permissions.query({ name: 'microphone' as PermissionName })
			return status.state === 'granted'
		} catch {
			return false
		}
	}

	/**
	 * Les traitements pensés pour la visio (annulation d'écho, réduction de bruit,
	 * gain automatique) écrasent la dynamique et coupent les notes tenues : sur de la
	 * musique, ils sont toujours à couper.
	 */
	function constraints(id: string): MediaStreamConstraints {
		return {
			audio: {
				deviceId: id ? { exact: id } : undefined,
				echoCancellation: false,
				noiseSuppression: false,
				autoGainControl: false,
				channelCount: { ideal: 2 }
			}
		}
	}

	async function arm(id = deviceId) {
		error = null
		phase = 'arming'
		releaseInput()
		try {
			stream = await navigator.mediaDevices.getUserMedia(constraints(id))
		} catch (err) {
			if (destroyed) return
			phase = 'idle'
			const name = err instanceof DOMException ? err.name : ''
			error =
				name === 'NotAllowedError'
					? "Accès au micro refusé. Autorise-le dans les réglages du navigateur (icône à gauche de l'adresse), puis réessaie."
					: name === 'NotFoundError' || name === 'OverconstrainedError'
						? 'Aucune entrée audio trouvée. Branche un micro ou choisis une autre entrée.'
						: "Impossible d'ouvrir l'entrée audio."
			return
		}
		if (destroyed) {
			releaseInput()
			return
		}

		// Une erreur d'énumération ne doit pas bloquer le micro déjà ouvert.
		let all: MediaDeviceInfo[] = []
		try {
			all = await navigator.mediaDevices.enumerateDevices()
		} catch {
			// Le micro déjà autorisé suffit pour enregistrer.
		}
		if (destroyed) {
			releaseInput()
			return
		}
		if (!stream?.active) {
			phase = 'idle'
			error = "L'entrée audio n'est plus disponible. Réactive le micro."
			releaseInput()
			return
		}
		devices = all.filter((d) => d.kind === 'audioinput')
		deviceId = stream.getAudioTracks()[0]?.getSettings().deviceId ?? id

		stream.getAudioTracks()[0]?.addEventListener('ended', onInputLost)
		try {
			startMeter(stream)
		} catch {
			analyser = null
			audioCtx?.close().catch(() => {})
			audioCtx = null
			warning = "Le vumètre est indisponible, mais le micro peut enregistrer."
		}
		phase = 'armed'
	}

	function onInputLost() {
		if (phase === 'recording' || phase === 'paused') {
			error = "L'entrée audio a été débranchée : l'enregistrement s'est arrêté, ce qui a été capté est conservé."
			stop()
		} else if (phase === 'starting') {
			error = "L'entrée audio a été débranchée avant le début de l'enregistrement."
			phase = 'idle'
			releaseInput()
		} else if (phase === 'done') {
			// Le résultat reste : la prise suivante rouvrira l'entrée.
			releaseInput()
		} else {
			phase = 'idle'
			releaseInput()
		}
	}

	function releaseInput() {
		cancelAnimationFrame(rafId)
		stream?.getTracks().forEach((t) => t.stop())
		stream = null
		analyser = null
		audioCtx?.close().catch(() => {})
		audioCtx = null
		level = 0
		clipping = false
	}

	// ─── Vumètre ──────────────────────────────────────────────────────────

	function startMeter(s: MediaStream) {
		audioCtx = new AudioContext()
		// iOS crée le contexte suspendu même dans un geste utilisateur.
		audioCtx.resume().catch(() => {})
		analyser = audioCtx.createAnalyser()
		analyser.fftSize = 2048
		audioCtx.createMediaStreamSource(s).connect(analyser)
		const buf = new Float32Array(analyser.fftSize)

		const tick = () => {
			if (!analyser) return
			analyser.getFloatTimeDomainData(buf)
			let peak = 0
			for (let i = 0; i < buf.length; i++) {
				const v = Math.abs(buf[i])
				if (v > peak) peak = v
			}
			// Montée immédiate, descente lente : une crête doit rester lisible.
			level = peak > level ? peak : level * 0.92
			const now = performance.now()
			if (peak >= 0.98) clipUntil = now + 1500
			clipping = now < clipUntil
			if (phase === 'recording') {
				const bucket = Math.floor(currentElapsed() * 10)
				wavePeaks[bucket] = Math.max(wavePeaks[bucket] ?? 0, peak)
			}
			rafId = requestAnimationFrame(tick)
		}
		rafId = requestAnimationFrame(tick)
	}

	/** Position de la crête sur une échelle de −60 à 0 dBFS : c'est ce que l'oreille lit. */
	function meterPercent(peak: number): number {
		if (peak <= 0) return 0
		const db = 20 * Math.log10(peak)
		return Math.max(0, Math.min(100, ((db + 60) / 60) * 100))
	}

	// ─── Enregistrement ───────────────────────────────────────────────────

	/**
	 * Le premier format que le navigateur sait produire : Ogg/Opus sur Firefox, WebM/Opus sur
	 * Chrome, MP4/AAC sur Safari. Ogg d'abord : le WebM de Firefox n'a ni durée ni index, on
	 * ne peut pas s'y déplacer, et la préécoute du recadrage partait du début.
	 */
	function pickMimeType(): string {
		const candidates = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']
		return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
	}

	async function start() {
		notice = null
		if (!stream || phase !== 'armed' || pending.length) return
		phase = 'starting'
		error = null
		warning = null
		discardResult()
		// Micro ouvert à l'arrivée, hors de tout geste : iOS a laissé le vumètre suspendu.
		audioCtx?.resume().catch(() => {})

		const mimeType = pickMimeType()
		backupOk = true
		if (phase !== 'starting' || destroyed) return
		if (!stream?.active) {
			phase = 'idle'
			error = "L'entrée audio n'est plus disponible. Réactive le micro."
			releaseInput()
			return
		}
		try {
			const startedAt = Date.now()
			recorder = new MediaRecorder(stream, {
				...(mimeType ? { mimeType } : {}),
				audioBitsPerSecond: BITRATE
			})
			chunks = []
			wavePeaks = []
			seq = 0
			resetProgress()
			take = {
				id: startedAt,
				// Le type effectif, sans ses paramètres (`;codecs=opus`) : le serveur compare
				// le type exact à `audio_formats`.
				mimeType: baseMime(recorder.mimeType || mimeType || 'audio/webm'),
				startedAt,
				durationS: 0,
				sizeBytes: 0
			}

			if (backupOk) {
				try {
					await beginTake(take)
				} catch {
					backupOk = false
				}
			}
			if (phase !== 'starting' || destroyed || !stream?.active) {
				if (backupOk) deleteTakes([take.id]).catch(() => {})
				recorder = null
				take = null
				if (!destroyed && phase === 'starting') {
					phase = 'idle'
					error = "L'entrée audio n'est plus disponible. Réactive le micro."
					releaseInput()
				}
				return
			}

			recorder.ondataavailable = (e) => onChunk(e.data)
			recorder.onstop = onRecorderStop
			recorder.onerror = () => {
				error = "L'enregistrement s'est interrompu. Vérifie la prise avant de l'envoyer."
			}
			recorder.start(TIMESLICE_MS)
		} catch {
			if (take) deleteTakes([take.id]).catch(() => {})
			recorder = null
			take = null
			phase = stream ? 'armed' : 'idle'
			error = "Impossible de démarrer l'enregistrement audio."
			return
		}

		segmentStartedAt = performance.now()
		phase = 'recording'
		startTimer()
		acquireWakeLock()
		window.addEventListener('beforeunload', onBeforeUnload)
		document.addEventListener('visibilitychange', onVisibility)
	}

	function onChunk(data: Blob) {
		if (!data.size || !take) return
		chunks.push(data)
		sizeBytes += data.size
		take = { ...take, sizeBytes, durationS: Math.round(currentElapsed()) }
		if (backupOk) {
			appendChunk(take, seq, data).catch(() => (backupOk = false))
		}
		seq++

		if (sizeBytes >= MAX_BYTES && recorder?.state !== 'inactive') {
			warning = 'Taille maximale atteinte (200 Mo) : l\'enregistrement s\'est arrêté.'
			stop()
		} else if (sizeBytes >= WARN_BYTES) {
			warning = "Bientôt la taille maximale d'envoi (200 Mo) : l'enregistrement s'arrêtera seul."
		}
	}

	function pause() {
		if (recorder?.state !== 'recording') return
		recorder.pause()
		elapsedBeforeSegment = currentElapsed()
		phase = 'paused'
	}

	function resume() {
		if (recorder?.state !== 'paused') return
		recorder.resume()
		segmentStartedAt = performance.now()
		phase = 'recording'
	}

	function stop() {
		if (!recorder || (phase !== 'recording' && phase !== 'paused')) return
		if (phase === 'recording') elapsedBeforeSegment = currentElapsed()
		// Le dernier bloc arrive par `dataavailable` juste avant `stop`.
		if (recorder.state !== 'inactive') recorder.stop()
		phase = 'stopping'
		stopTimer()
	}

	/**
	 * Jeter ce qu'on vient d'enregistrer et rendre le micro prêt à repartir — pas quitter
	 * l'écran. Pendant la prise il n'y a pas d'« Annuler » : « Terminer » puis ce geste
	 * disent la même chose, sans un troisième bouton à côté de ceux qu'on touche en direct.
	 * Ça ne doit pas tenir à un clic de travers : au-delà de quelques secondes, la
	 * confirmation le nomme.
	 */
	function requestCancel() {
		if (elapsedS >= CONFIRM_CANCEL_ABOVE_S) confirming = 'result'
		else restart()
	}

	function resetProgress() {
		elapsedBeforeSegment = 0
		elapsedS = 0
		sizeBytes = 0
		warning = null
	}

	function onRecorderStop() {
		// Page quittée en pleine prise : le dernier bloc est dans la copie de secours, et il
		// n'y a plus d'écran à qui remettre le résultat.
		if (destroyed) return
		if ((phase === 'recording' || phase === 'paused') && !error) {
			error = "L'enregistrement s'est arrêté de façon inattendue. Vérifie la prise avant de l'envoyer."
		}
		if (phase === 'recording') elapsedBeforeSegment = currentElapsed()
		stopTimer()
		releaseWakeLock()
		window.removeEventListener('beforeunload', onBeforeUnload)
		document.removeEventListener('visibilitychange', onVisibility)
		elapsedS = elapsedBeforeSegment
		if (!take || chunks.length === 0) {
			if (take) deleteTakes([take.id]).catch(() => {})
			take = null
			phase = stream ? 'armed' : 'idle'
			if (!error) error = 'Aucun son n’a été enregistré. Réessaie.'
			return
		}
		setResult(new Blob(chunks, { type: take.mimeType }), take, elapsedBeforeSegment)
		chunks = []
	}

	function currentElapsed(): number {
		if (phase === 'recording') {
			return elapsedBeforeSegment + (performance.now() - segmentStartedAt) / 1000
		}
		return elapsedBeforeSegment
	}

	function startTimer() {
		stopTimer()
		timerId = setInterval(() => (elapsedS = currentElapsed()), 250)
	}

	function stopTimer() {
		if (timerId) clearInterval(timerId)
		timerId = null
	}

	// ─── Résultat ─────────────────────────────────────────────────────────

	function setResult(blob: Blob, t: StoredTake, durationS: number) {
		if (previewUrl) URL.revokeObjectURL(previewUrl)
		previewUrl = URL.createObjectURL(blob)
		// Daté du début de la captation, pas de sa relecture : une copie de secours
		// reprise le lendemain doit encore se classer dans la session de la veille.
		resultFile = new File([blob], fileName(t), { type: t.mimeType, lastModified: t.startedAt })
		resultTake = t
		trimDuration = durationS
		trimStart = 0
		trimEnd = durationS
		trimOpen = false
		waveBars = makeWaveBars(wavePeaks)
		ontrimchange?.(null)
		sizeBytes = blob.size
		elapsedS = durationS
		resultAt = performance.now()
		phase = 'done'
		// Le micro n'a plus à rester ouvert, et le voyant d'enregistrement du système
		// s'éteint — sauf en série, où la prise suivante doit partir d'un toucher.
		if (!onkeep) releaseInput()
		onchange(resultFile, durationS)
	}

	function discardResult() {
		stopPreview()
		if (previewUrl) URL.revokeObjectURL(previewUrl)
		previewUrl = null
		resultFile = null
		resultTake = null
		trimOpen = false
		collapsed = false
		ontrimchange?.(null)
		onchange(null, 0)
	}

	async function restart() {
		if (phase !== 'done') return
		confirming = null
		const discarded = resultTake
		discardResult()
		resetProgress()
		if (discarded) deleteTakes([discarded.id]).catch(() => {})
		notice = 'Enregistrement jeté. Le micro reste ouvert : tu peux repartir.'
		if (stream?.active) phase = 'armed'
		else await arm()
	}

	/**
	 * La prise rejoint la série et le micro reste ouvert, prêt à repartir : la suivante ne
	 * démarre qu'au toucher de « Enregistrer » — on se place, on s'accorde, puis on lance. La
	 * copie de secours de la prise confiée reste, jusqu'à son envoi.
	 */
	async function keepAndNext() {
		if (phase !== 'done' || !resultFile || !resultTake || !onkeep || isDoubleTap()) return
		stopPreview()
		onkeep({
			id: resultTake.id,
			file: resultFile,
			durationS: trimDuration,
			trim: hasTrim ? { startS: trimStart, endS: trimEnd } : null
		})
		// Elle n'est plus à nous : la jeter d'ici ne doit plus effacer sa copie.
		resultTake = null
		discardResult()
		resetProgress()
		if (stream?.active) phase = 'armed'
		else {
			await arm()
			// `arm()` a changé la phase pendant l'attente : TypeScript ne le voit pas.
			if ((phase as Phase) !== 'armed') return
		}
	}

	function isDoubleTap(): boolean {
		return performance.now() - resultAt < DOUBLE_TAP_MS
	}

	async function finish() {
		if (phase !== 'done' || isDoubleTap()) return
		stopPreview()
		collapsed = true
		// Le bouton touché disparaît : le focus suit, juste avant le formulaire qui s'ouvre.
		await tick()
		backEl?.focus()
	}

	async function expand() {
		collapsed = false
		await tick()
		finishEl?.focus()
	}

	/** Pour la page : retirer la prise affichée passe par la même confirmation que « Recommencer ». */
	export function requestDiscard() {
		if (phase === 'done') requestCancel()
	}

	async function recoverPending() {
		if (!pending.length || pendingBusy) return
		if (pending.length > 1 && !onkeep) return
		pendingBusy = true
		try {
			if (pending.length === 1) {
				const [t] = pending
				const blob = await assembleTake(t)
				if (!blob.size) throw new Error('vide')
				pending = []
				setResult(blob, t, t.durationS)
				return
			}
			// Une série interrompue : chaque prise retrouve sa place dans la liste, dans
			// l'ordre où elle a été jouée. Une prise illisible reste conservée.
			const unreadable: StoredTake[] = []
			for (const t of pending) {
				const blob = await assembleTake(t).catch(() => null)
				if (!blob?.size) { unreadable.push(t); continue }
				onkeep?.({
					id: t.id,
					file: new File([blob], fileName(t), { type: t.mimeType, lastModified: t.startedAt }),
					durationS: t.durationS,
					trim: null
				})
			}
			pending = unreadable
			if (unreadable.length) error = "Une partie des enregistrements conservés n'a pas pu être relue : elle reste proposée ci-dessous."
		} catch {
			error = "L'enregistrement conservé n'a pas pu être relu."
		} finally {
			pendingBusy = false
		}
	}

	function requestDropPending() {
		if (pendingDurationS >= CONFIRM_CANCEL_ABOVE_S) confirming = 'pending'
		else dropPending()
	}

	async function dropPending() {
		confirming = null
		if (pendingBusy) return
		pendingBusy = true
		const ids = pending.map((t) => t.id)
		pending = []
		await deleteTakes(ids).catch(() => {})
		pendingBusy = false
	}

	function baseMime(type: string): string {
		return type.split(';')[0].trim().toLowerCase()
	}

	function fileName(t: StoredTake): string {
		const d = new Date(t.startedAt)
		const pad = (n: number) => String(n).padStart(2, '0')
		const ext = t.mimeType.includes('mp4') ? 'm4a' : t.mimeType.includes('ogg') ? 'ogg' : 'webm'
		return `enregistrement-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}h${pad(d.getMinutes())}.${ext}`
	}

	// ─── Écran allumé ─────────────────────────────────────────────────────

	// Sur téléphone, l'écran qui se verrouille coupe le micro : on le garde allumé.
	async function acquireWakeLock() {
		if (!('wakeLock' in navigator)) {
			wakeLockOk = false
			return
		}
		try {
			wakeLock = await navigator.wakeLock.request('screen')
			wakeLockOk = true
		} catch {
			wakeLockOk = false
		}
	}

	function releaseWakeLock() {
		wakeLock?.release().catch(() => {})
		wakeLock = null
	}

	// Le verrou tombe dès que l'onglet passe en arrière-plan : on le reprend au retour.
	function onVisibility() {
		if (document.visibilityState === 'visible' && busy) acquireWakeLock()
	}

	function onBeforeUnload(e: BeforeUnloadEvent) {
		e.preventDefault()
	}

	// ─── Affichage ────────────────────────────────────────────────────────

	function formatElapsed(s: number): string {
		const total = Math.floor(s)
		const h = Math.floor(total / 3600)
		const m = Math.floor((total % 3600) / 60)
		const sec = total % 60
		const mm = String(m).padStart(h ? 2 : 1, '0')
		return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`
	}

	function formatSize(bytes: number): string {
		return `${(bytes / 1024 / 1024).toFixed(1)} Mo`
	}

	function formatWhen(ts: number): string {
		return new Date(ts).toLocaleString('fr-FR', {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		})
	}

	function makeWaveBars(peaks: number[]): number[] {
		if (!peaks.length) return []
		const count = 80
		return Array.from({ length: count }, (_, i) => {
			const from = Math.floor(i * peaks.length / count)
			const to = Math.max(from + 1, Math.ceil((i + 1) * peaks.length / count))
			let max = 0
			for (let j = from; j < to; j++) max = Math.max(max, peaks[j] ?? 0)
			return Math.max(6, Math.min(100, Math.sqrt(max) * 100))
		})
	}

	function formatTrimTime(seconds: number): string {
		const whole = Math.floor(seconds)
		return `${formatElapsed(whole)}.${Math.floor((seconds - whole) * 10)}`
	}

	function endPreview() {
		previewing = false
		cancelAnimationFrame(previewRaf)
		previewRaf = 0
		playheadS = null
		if (audioEl) {
			audioEl.playbackRate = 1
			audioEl.muted = false
		}
	}

	function stopPreview() {
		endPreview()
		audioEl?.pause()
	}

	function emitTrim() {
		ontrimchange?.(hasTrim ? { startS: trimStart, endS: trimEnd } : null)
	}

	function setTrim(edge: 'start' | 'end', seconds: number) {
		if (disabled || trimDuration < MIN_TRIM_S) return
		const rounded = Math.round(seconds * 100) / 100
		if (edge === 'start') trimStart = Math.max(0, Math.min(rounded, trimEnd - MIN_TRIM_S))
		else trimEnd = Math.min(trimDuration, Math.max(rounded, trimStart + MIN_TRIM_S))
		stopPreview()
		emitTrim()
	}

	function resetTrim() {
		trimStart = 0
		trimEnd = trimDuration
		stopPreview()
		emitTrim()
	}

	/** Refermer revient à tout garder : un recadrage ne reste jamais actif hors de la vue. */
	function closeTrim() {
		resetTrim()
		trimOpen = false
	}

	/**
	 * Seules les poignées se saisissent. Une forme d'onde se touche pour se repérer ou en
	 * faisant défiler la page, et ce geste-là coupait l'enregistrement à l'insu de son auteur.
	 */
	function startDrag(event: PointerEvent) {
		if (disabled || !timelineEl || trimDuration < MIN_TRIM_S) return
		const edge = event.target instanceof Element ? event.target.closest('[data-edge]')?.getAttribute('data-edge') : null
		if (edge !== 'start' && edge !== 'end') return
		dragging = edge
		dragOrigin = { x: event.clientX, seconds: edge === 'start' ? trimStart : trimEnd, moved: false }
		timelineEl.setPointerCapture(event.pointerId)
	}

	// La poignée suit le déplacement du doigt, pas sa position : saisie par son bord, elle
	// sauterait de plusieurs secondes sur un long enregistrement.
	function moveDrag(event: PointerEvent) {
		if (!dragging || !dragOrigin || !timelineEl) return
		const deltaX = event.clientX - dragOrigin.x
		if (!dragOrigin.moved && Math.abs(deltaX) < DRAG_THRESHOLD_PX) return
		dragOrigin.moved = true
		setTrim(dragging, dragOrigin.seconds + deltaX / timelineEl.getBoundingClientRect().width * trimDuration)
	}

	function endDrag(event: PointerEvent) {
		if (!dragging) return
		dragging = null
		dragOrigin = null
		if (timelineEl?.hasPointerCapture(event.pointerId)) timelineEl.releasePointerCapture(event.pointerId)
	}

	/** Le navigateur a repris le geste pour faire défiler la page : il n'a rien recadré. */
	function cancelDrag(event: PointerEvent) {
		if (dragging && dragOrigin?.moved) setTrim(dragging, dragOrigin.seconds)
		endDrag(event)
	}

	function moveByKey(event: KeyboardEvent, edge: 'start' | 'end') {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
		event.preventDefault()
		setTrim(edge, (edge === 'start' ? trimStart : trimEnd) + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 1 : 0.1))
	}

	function applyAudioDuration() {
		const duration = audioEl?.duration
		if (!duration || !Number.isFinite(duration)) return
		const wasFull = !hasTrim
		trimDuration = duration
		trimEnd = wasFull ? duration : Math.min(trimEnd, duration)
		trimStart = Math.min(trimStart, Math.max(0, trimEnd - MIN_TRIM_S))
		emitTrim()
	}

	/**
	 * Un WebM de MediaRecorder (Chrome, Android) n'annonce ni durée ni index : le navigateur
	 * ignore alors une demande de position et rejoue depuis 0. L'envoyer au bout du fichier
	 * l'oblige à le parcourir une fois, après quoi la durée est connue et les positions
	 * atteignables.
	 */
	function revealDuration(el: HTMLAudioElement): Promise<void> {
		return new Promise((resolve) => {
			const done = () => {
				el.removeEventListener('durationchange', check)
				clearTimeout(timer)
				el.currentTime = 0
				resolve()
			}
			const check = () => { if (Number.isFinite(el.duration)) done() }
			const timer = setTimeout(done, 5000)
			el.addEventListener('durationchange', check)
			el.currentTime = 1e101
		})
	}

	async function onAudioMetadata() {
		if (audioEl && !previewing && !Number.isFinite(audioEl.duration)) {
			revealing = true
			await revealDuration(audioEl)
			revealing = false
		}
		applyAudioDuration()
	}

	/** Ne lance la lecture qu'une fois la position atteinte, pas seulement demandée. */
	function seekTo(el: HTMLAudioElement, seconds: number): Promise<void> {
		return new Promise((resolve) => {
			if (Math.abs(el.currentTime - seconds) < 0.01) return resolve()
			const done = () => {
				el.removeEventListener('seeked', done)
				clearTimeout(timer)
				resolve()
			}
			const timer = setTimeout(done, 3000)
			el.addEventListener('seeked', done)
			el.currentTime = seconds
		})
	}

	/** Le navigateur sait-il se déplacer jusque-là ? Un fichier sans index ne le permet pas. */
	function canSeekTo(el: HTMLAudioElement, seconds: number): boolean {
		const ranges = el.seekable
		for (let i = 0; i < ranges.length; i++) {
			if (ranges.start(i) <= seconds && seconds <= ranges.end(i)) return true
		}
		return false
	}

	// Chaque écoute a son numéro : un clic précédent encore en attente de son déplacement ne
	// doit pas rendre le son au milieu d'une écoute suivante, ailleurs dans le fichier.
	let previewRun = 0

	async function playSelection() {
		const el = audioEl
		if (!el) return
		if (previewing) { stopPreview(); return }
		const run = ++previewRun
		previewing = true
		playheadS = trimStart
		// `play()` part dans le clic même : iOS refuse une lecture lancée après une attente,
		// et ne charge rien avant. Le son reste coupé hors de la sélection : c'est
		// `followPreview` qui le rend, une fois la position vraiment atteinte.
		el.muted = true
		// Sans index, on ne revient pas en arrière : repartir du début, `followPreview` avancera.
		const seekable = canSeekTo(el, trimStart)
		if (!seekable && el.currentTime > trimStart) el.load()
		try {
			await el.play()
			if (seekable) await seekTo(el, trimStart)
		} catch {
			if (run === previewRun) endPreview()
			return
		}
		if (run !== previewRun) return
		if (!previewing) { el.pause(); return }
		followPreview()
	}

	// `timeupdate` ne passe que toutes les ~250 ms : on déborderait d'autant après la fin
	// de la sélection. Suivi à chaque image, la coupure tombe là où le serveur coupera.
	function followPreview() {
		const el = audioEl
		if (!el || !previewing) return
		// Pas encore dans la sélection : le déplacement n'a pas pris (fichier sans index).
		// On y va en accéléré, son coupé, plutôt que de faire entendre ce qui précède, et en
		// ralentissant à l'approche pour ne pas manquer le début de la sélection.
		const remaining = trimStart - el.currentTime
		const early = remaining > 0.05
		el.muted = early
		el.playbackRate = early ? Math.min(16, Math.max(1, remaining * 8)) : 1
		playheadS = early ? trimStart : el.currentTime
		if (el.currentTime >= trimEnd) { stopPreview(); return }
		previewRaf = requestAnimationFrame(followPreview)
	}
</script>

<div class="recorder" data-capturing={busy || undefined}>
	{#if !supported}
		<p class="message-error">
			Ce navigateur ne permet pas d'enregistrer. Utilise un navigateur récent (Chrome, Firefox,
			Safari 14.3+), sur une page en HTTPS.
		</p>
	{:else}
		{#if pending.length && phase !== 'recording' && phase !== 'paused'}
			<div class="pending">
				{#if pending.length === 1}
					<p>
						Un enregistrement du <strong>{formatWhen(pending[0].startedAt)}</strong>
						({formatElapsed(pending[0].durationS)}, {formatSize(pending[0].sizeBytes)}) n'a pas été envoyé.
					</p>
				{:else}
					<p>
						<strong>{pending.length} prises</strong> enregistrées à partir du
						<strong>{formatWhen(pending[0].startedAt)}</strong>
						({formatElapsed(pendingDurationS)}, {formatSize(pendingSizeBytes)}) n'ont pas été envoyées.
					</p>
					{#if !onkeep}
						<!-- Seule la page « Enregistrer », dans un groupe, sait envoyer une série. -->
						<p class="hint">Récupère-les depuis <a href="/record">Enregistrer</a>, dans le groupe où elles ont été jouées.</p>
					{/if}
				{/if}
				<div class="row">
					{#if pending.length === 1 || onkeep}
						<button type="button" class="btn btn-primary btn-sm" onclick={recoverPending} disabled={disabled || pendingBusy}>
							{pending.length > 1 ? 'Les récupérer' : 'Récupérer'}
						</button>
					{/if}
					<button type="button" class="btn btn-danger btn-sm" onclick={requestDropPending} disabled={disabled || pendingBusy}>
						Supprimer
					</button>
				</div>
			</div>
		{/if}

		{#if error}
			<p class="message-error">{error}</p>
		{/if}

		{#if phase === 'done'}
			<div class="result">
				<div class="result-head">
					<p class="summary">
						<Icon name="check" />
						Enregistrement prêt — {formatElapsed(elapsedS)}{collapsed ? '' : ` · ${formatSize(sizeBytes)}`}
					</p>
					{#if collapsed}
						<button type="button" class="btn btn-ghost btn-sm" bind:this={backEl} onclick={expand} {disabled}>Retour</button>
					{/if}
				</div>
				<!-- Masqué et non retiré : le recadrage en cours et son lecteur doivent survivre au repli. -->
				<div class="result-body" hidden={collapsed}>
					{#if previewUrl}
						<!-- Pas de contrôles natifs : leur ▶ rejouait tout le fichier, sélection ignorée,
						     sur une barre de progression sans rapport avec les poignées. -->
						<audio bind:this={audioEl} src={previewUrl} preload="metadata" onloadedmetadata={onAudioMetadata} onpause={endPreview} onended={endPreview}></audio>
						<div class="trim-area" class:trim-editor={trimOpen}>
							{#if trimOpen}
								<div class="trim-heading">
									<strong>Recadrer l'audio</strong>
									<span>Glisse une poignée pour écarter le début ou la fin : seul le passage entre les deux sera envoyé.</span>
								</div>
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div
									class="trim-timeline"
									bind:this={timelineEl}
									onpointerdown={startDrag}
									onpointermove={moveDrag}
									onpointerup={endDrag}
									onpointercancel={cancelDrag}
								>
									<div class="waveform" aria-hidden="true">
										{#if waveBars.length}
											{#each waveBars as bar}
												<span style:height={`${bar}%`}></span>
											{/each}
										{:else}
											<div class="waveform-fallback"></div>
										{/if}
									</div>
									<div class="trim-shade left" style:width={`${trimDuration ? trimStart / trimDuration * 100 : 0}%`}></div>
									<div class="trim-shade right" style:width={`${trimDuration ? (trimDuration - trimEnd) / trimDuration * 100 : 0}%`}></div>
									{#if playheadS !== null && trimDuration}
										<div class="trim-playhead" style:left={`${Math.min(100, playheadS / trimDuration * 100)}%`}></div>
									{/if}
									<button type="button" class="trim-handle" data-edge="start" style:left={`${trimDuration ? trimStart / trimDuration * 100 : 0}%`} aria-label={`Début de la sélection : ${formatTrimTime(trimStart)}`} title="Début de la sélection" onkeydown={(e) => moveByKey(e, 'start')} {disabled}></button>
									<button type="button" class="trim-handle" data-edge="end" style:left={`${trimDuration ? trimEnd / trimDuration * 100 : 100}%`} aria-label={`Fin de la sélection : ${formatTrimTime(trimEnd)}`} title="Fin de la sélection" onkeydown={(e) => moveByKey(e, 'end')} {disabled}></button>
								</div>
								<div class="trim-times">
									<span>Début <strong>{formatTrimTime(trimStart)}</strong></span>
									<span>{formatTrimTime(selectedDuration)} conservées</span>
									<span>Fin <strong>{formatTrimTime(trimEnd)}</strong></span>
								</div>
								<TrimNotice trim={hasTrim ? { startS: trimStart, endS: trimEnd } : null} durationS={trimDuration} />
							{/if}
							<div class="trim-actions">
								<button type="button" class="btn btn-secondary btn-sm" onclick={playSelection} disabled={disabled || revealing}>
									<Icon name={previewing ? 'stop' : 'play'} />
									{#if previewing}Arrêter · {formatTrimTime(playheadS ?? trimStart)}{:else if hasTrim}Écouter la sélection{:else}Écouter{/if}
								</button>
								{#if trimOpen}
									<button type="button" class="btn btn-secondary btn-sm" onclick={closeTrim} {disabled}>{hasTrim ? 'Tout garder' : 'Fermer'}</button>
								{:else}
									<button type="button" class="btn btn-secondary btn-sm" onclick={() => (trimOpen = true)} {disabled}>
										<Icon name="scissors" /> Recadrer
									</button>
								{/if}
							</div>
						</div>
					{/if}

					{#if onkeep || finishLabel}
						<div class="result-actions">
							{#if onkeep}
								<!-- Entre deux morceaux, le geste attendu, à égalité avec celui qui conclut. -->
								<button type="button" class="btn btn-secondary" onclick={keepAndNext} {disabled}>
									<span class="rec-dot"></span> Prise suivante
								</button>
							{/if}
							{#if finishLabel}
								<button type="button" class="btn btn-primary" bind:this={finishEl} onclick={finish} {disabled}>{finishLabel}</button>
							{/if}
						</div>
					{/if}
					{#if onkeep}
						<p class="hint">Prise suivante : celle-ci attend dans la série, et le micro reste ouvert.</p>
					{/if}

					<!-- En dernier et à l'écart : c'est le seul geste qui perd la prise. -->
					<button type="button" class="btn btn-danger btn-sm discard-btn" onclick={() => requestCancel()} {disabled}>
						Jeter et recommencer
					</button>
				</div>
			</div>
		{:else}
			<!-- Une seule ossature pour tous les états : le bouton principal reste sous le pouce. -->
			<div class="stage" class:live={phase === 'recording'} class:paused={phase === 'paused'}>
				<p class="status" role="status">
					{#if phase === 'recording'}<span class="dot"></span>{:else if phase === 'paused'}<Icon name="pause" />{/if}
					{STATUS[phase]}
				</p>
				<span class="clock">{formatElapsed(elapsedS)}</span>

				<div class="meter" aria-hidden="true">
					<div class="meter-fill" class:hot={meterPercent(level) > 80} class:clip={clipping} style="width: {meterPercent(level)}%"></div>
				</div>
				<p class="meter-legend" aria-live="polite">
					{#if clipping}
						<span class="clip-text">Saturation — éloigne le micro ou baisse le gain</span>
					{:else}
						<span>Niveau d'entrée</span>
					{/if}
					{#if busy}<span class="size">{formatSize(sizeBytes)}</span>{/if}
				</p>

				<div class="buttons">
					{#if phase === 'idle' || phase === 'arming'}
						{#if pending.length}
							<p class="hint">Récupère ou supprime d'abord l'enregistrement ci-dessus pour en lancer un nouveau.</p>
						{:else}
							<button
								type="button"
								class="btn btn-primary"
								onclick={() => arm()}
								disabled={disabled || phase === 'arming' || !pendingLoaded}
							>
								<Icon name="mic" /> Activer le micro
							</button>
						{/if}
					{:else if phase === 'armed' || phase === 'starting'}
						<button type="button" class="btn btn-record" onclick={start} disabled={disabled || phase === 'starting'}>
							<span class="rec-dot"></span> Enregistrer
						</button>
					{:else}
						{#if phase === 'paused'}
							<button type="button" class="btn btn-secondary" onclick={resume} {disabled}>
								<span class="rec-dot"></span> Reprendre
							</button>
						{:else}
							<button type="button" class="btn btn-secondary" onclick={pause} disabled={disabled || phase === 'stopping'}>
								<Icon name="pause" /> Pause
							</button>
						{/if}
						<button type="button" class="btn btn-primary" onclick={stop} disabled={disabled || phase === 'stopping'}>
							<Icon name="stop" /> Terminer
						</button>
					{/if}
				</div>
			</div>

			{#if devices.length > 1 && (phase === 'armed' || phase === 'arming')}
				<label class="form-label">
					Entrée audio
					<select
						class="form-input"
						bind:value={deviceId}
						onchange={() => arm(deviceId)}
						disabled={disabled || phase === 'arming'}
					>
						{#each devices as d, i}
							<option value={d.deviceId}>{d.label || `Entrée ${i + 1}`}</option>
						{/each}
					</select>
				</label>
			{/if}

			{#if (phase === 'idle' || phase === 'arming') && !pending.length}
				<p class="hint">
					Micro de l'appareil, casque ou interface audio branchée. Le son est capté tel quel,
					sans les corrections automatiques des appels vidéo.
				</p>
			{/if}
			{#if warning}
				<p class="message-error">{warning}</p>
			{/if}
			{#if notice && phase === 'armed'}
				<p class="hint" role="status">{notice}</p>
			{/if}
			{#if busy}
				<p class="hint">
					Garde cette page ouverte et l'écran allumé : changer d'application ou verrouiller le
					téléphone peut couper le micro.
					{#if !wakeLockOk}
						<strong>Ce navigateur ne peut pas empêcher la mise en veille : désactive-la le temps de l'enregistrement.</strong>
					{/if}
					{#if !backupOk}
						<strong>Pas de copie de secours sur cet appareil (navigation privée ?) : un plantage de l'onglet perdrait l'enregistrement.</strong>
					{/if}
				</p>
			{/if}
		{/if}
	{/if}
</div>

<ConfirmDialog
	open={confirming !== null}
	level="warning"
	title={confirming === 'result' ? 'Jeter et recommencer ?' : confirming === 'leave' ? 'Arrêter l’enregistrement ?' : 'Supprimer ?'}
	message={confirming === 'result'
		? `L'enregistrement de ${formatElapsed(elapsedS)} sera perdu, et le micro rouvert pour un nouveau.`
		: confirming === 'leave'
			? backupOk
				? `Quitter cette page arrête l'enregistrement de ${formatElapsed(elapsedS)}. Il restera à récupérer depuis « Enregistrer ».`
				: `Quitter cette page arrête l'enregistrement de ${formatElapsed(elapsedS)}, et il sera perdu : pas de copie de secours sur cet appareil.`
			: pending.length > 1
				? `Les ${pending.length} prises non envoyées (${formatElapsed(pendingDurationS)}) seront perdues.`
				: `L'enregistrement non envoyé de ${formatElapsed(pendingDurationS)} sera perdu.`}
	confirmLabel={confirming === 'result' ? 'Jeter' : confirming === 'leave' ? 'Arrêter et quitter' : 'Supprimer'}
	cancelLabel={confirming === 'leave' ? 'Continuer' : 'Garder'}
	onConfirm={() => (confirming === 'result' ? restart() : confirming === 'leave' ? leaveAnyway() : dropPending())}
	onCancel={() => (confirming = null)}
/>

<style>
	.recorder {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.hint {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		margin: 0;
	}

	.hint strong { display: block; margin-top: 0.3rem; color: var(--color-text-secondary); }

	.pending {
		border: 1px solid var(--color-border);
		background: var(--color-bg-subtle);
		border-radius: var(--radius-md);
		padding: 0.6rem 0.75rem;
		font-size: var(--text-sm);
	}

	.pending p { margin: 0 0 0.5rem; }

	.row { display: flex; gap: 0.5rem; flex-wrap: wrap; }

	.stage {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.9rem;
		border: 1px solid transparent;
		border-radius: var(--radius-xl);
		background: var(--color-bg-subtle);
	}

	.stage.live { background: var(--color-danger-bg); border-color: var(--color-record); }
	.stage.paused { background: var(--color-warning-bg); border-color: var(--color-warning-border); }

	.status {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 700;
		color: var(--color-text-secondary);
	}

	.live .status { color: var(--color-record); }
	.paused .status { color: var(--color-warning-text); }

	.clock {
		text-align: center;
		font-variant-numeric: tabular-nums;
		font-size: var(--text-clock);
		font-weight: 600;
		line-height: 1.1;
	}

	.meter {
		height: 10px;
		background: var(--color-bg-muted);
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	/* Le niveau reste lisible pour se replacer, sans laisser croire qu'on capte encore. */
	.paused .meter { opacity: var(--disabled-opacity); }

	.meter-fill {
		height: 100%;
		background: var(--color-green);
		transition: width 60ms linear;
	}

	/* Au-delà de −12 dBFS, la marge avant saturation s'amenuise. */
	.meter-fill.hot { background: var(--color-accent); }

	.meter-fill.clip { background: var(--color-error); }

	.meter-legend {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		margin: -0.3rem 0 0;
	}

	.clip-text { color: var(--color-error); font-weight: 600; }

	.size { flex: none; font-variant-numeric: tabular-nums; }

	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--color-record);
		animation: blink 1.2s ease-in-out infinite;
	}

	@keyframes blink { 50% { opacity: 0.25; } }

	@media (prefers-reduced-motion: reduce) {
		.dot { animation: none; }
	}

	.rec-dot {
		width: 0.7em;
		height: 0.7em;
		border-radius: 50%;
		background: var(--color-record);
		flex-shrink: 0;
	}

	.btn-record .rec-dot { background: #fff; }

	.buttons, .result-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem; }

	/* Les gestes de la page, souvent au doigt en répétition : ils se trouvent sans chercher. */
	.buttons .btn, .result-actions .btn {
		flex: 1 1 8rem;
		max-width: 22rem;
		min-height: 48px;
		font-size: var(--text-base);
		font-weight: 600;
	}

	/* Assez larges pour tenir côte à côte à l'ordinateur, l'une sous l'autre au téléphone. */
	.result-actions .btn { flex-basis: 13rem; }

	.buttons .hint { text-align: center; }

	.result, .result-body { display: flex; flex-direction: column; gap: 0.6rem; }
	.result-body[hidden] { display: none; }
	.result-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
	.result audio { width: 100%; }
	.discard-btn { align-self: center; margin-top: 0.25rem; }

	.trim-area { display: flex; flex-direction: column; gap: 0.45rem; }
	.trim-editor { padding: 0.75rem; border: 1px solid var(--color-border); border-radius: var(--radius-md); }
	.trim-heading { display: flex; flex-direction: column; gap: 0.1rem; font-size: var(--text-sm); }
	.trim-heading span { color: var(--color-text-muted); font-size: var(--text-xs); }
	.trim-timeline { position: relative; height: 78px; margin: 0 12px; border-radius: var(--radius-sm); background: var(--color-bg-muted); touch-action: pan-y; user-select: none; }
	.waveform { position: absolute; inset: 10px 0; display: flex; align-items: center; gap: 1px; overflow: hidden; pointer-events: none; }
	.waveform span { flex: 1; min-width: 0; border-radius: 2px; background: var(--color-accent); }
	.waveform-fallback { width: 100%; height: 3px; background: var(--color-accent); }
	.trim-shade { position: absolute; top: 0; bottom: 0; background: rgba(0, 0, 0, 0.48); pointer-events: none; }
	.trim-shade.left { left: 0; }
	.trim-shade.right { right: 0; }
	.trim-playhead { position: absolute; z-index: 2; top: 0; bottom: 0; width: 2px; transform: translateX(-50%); background: var(--color-text); pointer-events: none; }
	.trim-handle { position: absolute; z-index: 1; top: 0; bottom: 0; width: 24px; transform: translateX(-50%); border: 0; border-left: 3px solid var(--color-accent); border-right: 3px solid var(--color-accent); border-radius: var(--radius-md); background: rgba(255, 255, 255, 0.22); cursor: ew-resize; touch-action: pan-y; }
	.trim-handle::before { content: ''; position: absolute; inset: 0 -10px; }
	.trim-handle:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px; }
	.trim-times { display: flex; justify-content: space-between; gap: 0.5rem; font-size: var(--text-xs); font-variant-numeric: tabular-nums; color: var(--color-text-muted); }
	.trim-times strong { color: var(--color-text); }
	.trim-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.trim-actions .btn { flex: 1 1 8rem; }

	@media (max-width: 640px) {
		.pending .btn, .result .btn-sm { min-height: 44px; }
		.discard-btn { padding-inline: 1rem; }
	}

	.summary {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 600;
	}
</style>
