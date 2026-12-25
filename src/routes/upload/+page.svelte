<script lang="ts">
	import { SESSION_TYPES, sessionTypeLabel, type SessionType } from '$lib/types'
	import type { PageData } from './$types'
	import { onDestroy } from 'svelte'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { backLinkFrom, type BackLink } from '$lib/back-link'
	import { activityOfDay, formatDateOnly, localDateOnly, nearDayLabel } from '$lib/date'
	import SongDetails from '$lib/components/SongDetails.svelte'
	import LocationInput from '$lib/components/LocationInput.svelte'
	import type { Coords } from '$lib/places'
	import YouTubePlayer from '$lib/components/YouTubePlayer.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import JourneySteps from '$lib/components/JourneySteps.svelte'
	import TakeRecognition from '$lib/components/TakeRecognition.svelte'
	import SongSelect from '$lib/components/SongSelect.svelte'
	import PendingImports from '$lib/components/PendingImports.svelte'
	import UploadBatch from '$lib/components/UploadBatch.svelte'
	import PublishDialog, { type PublishAudio } from '$lib/components/PublishDialog.svelte'
	import { sortedWithSong } from '$lib/songs'
	import { songFromFileName } from '$lib/song-match'
	import { parseYouTubeVideoId } from '$lib/youtube'
	import {
		batchItemSettled,
		createSession,
		DuplicateError,
		nameBatchItemsLater,
		sendAudioFile,
		sendBatchItems,
		type BatchItem,
		type DuplicateInfo
	} from '$lib/upload-client'

	let { data }: { data: PageData } = $props()

	// `audio/*` est mal interprété par certains sélecteurs de fichiers iOS et peut
	// rendre les M4A inaccessibles. Les extensions explicites évitent ce filtre
	// défaillant, tandis que les MIME couvrent les autres navigateurs.
	const acceptedAudioFiles =
		'.mp3,.wav,.flac,.aac,.m4a,.ogg,.oga,.opus,.webm,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/flac,audio/x-flac,audio/aac,audio/mp4,audio/m4a,audio/x-m4a,audio/ogg,audio/opus,audio/webm,video/webm'

	import { activityKey, activityLabel, type AudioActivity as SessionRow } from '$lib/activity'
	type SongRow = { id: number; title: string; lyrics: string | null; music_notes: string | null; cover_version: number | null }

	const sessions = $derived(data.sessions as unknown as SessionRow[])
	// $derived inscriptible : un morceau créé depuis le sélecteur s'y ajoute sur place.
	let songs = $derived(data.songs as unknown as SongRow[])
	const selectedSongData = $derived(songs.find((song) => String(song.id) === selectedSong) ?? null)
	const requestedSessionId = $derived(data.selectedSessionId)
	const requestedSongId = $derived(data.selectedSongId)

	// Venu d'ailleurs dans l'application, on y revient ; ouvert directement avec une
	// session choisie, on rejoint cette session.
	let back = $state<BackLink>({ href: '/', label: 'Tableau de bord', fromHistory: false })
	afterNavigate(({ from }) => {
		back = backLinkFrom(
			from?.url,
			requestedSessionId.startsWith('event:')
				? { href: '/agenda', label: 'Agenda' }
				: requestedSessionId
				? { href: `/sessions/${requestedSessionId}`, label: 'Session' }
				: { href: '/', label: 'Tableau de bord' }
		)
	})

	// L'identifiant est validé dans le load serveur. On le garde aussi synchronisé
	// lorsqu'une navigation client change seulement la query string de /upload.
	function initialSelectedSession() {
		return requestedSessionId
	}

	let selectedSession = $state<string>(initialSelectedSession())
	let selectedSessionContext = $state(initialSelectedSession())
	function initialSelectedSong() {
		return requestedSongId
	}

	let selectedSong = $state<string>(initialSelectedSong())
	let selectedSongContext = $state(initialSelectedSong())
	$effect(() => {
		if (requestedSessionId !== selectedSessionContext) {
			selectedSession = requestedSessionId
			selectedSessionContext = requestedSessionId
		}
		if (requestedSongId !== selectedSongContext) {
			selectedSong = requestedSongId
			selectedSongContext = requestedSongId
		}
	})
	let newDate = $state('')
	let newType = $state('repetition')
	let newTitle = $state('')
	let newLocation = $state('')
	let newCoords = $state<Coords | null>(null)
	let file = $state<File | null>(null)

	// Une répétition enregistrée d'un bloc contient plusieurs morceaux : le fichier part
	// alors en zone de transit, et c'est l'écran de découpe qui en tire les prises.
	// Le morceau ne se choisit donc pas ici, mais segment par segment.
	let multiTake = $state(false)

	// Une prise peut aussi être une vidéo YouTube (un live en ligne) : une vidéo, un morceau.
	// Rien n'est envoyé ni converti, seul l'identifiant de la vidéo est enregistré.
	let source = $state<'audio' | 'youtube'>('audio')
	let videoUrl = $state('')
	const videoId = $derived(parseYouTubeVideoId(videoUrl))
	// Remontée par le lecteur d'aperçu : YouTube ne la donne pas au serveur sans clé d'API.
	let videoDurationS = $state(0)

	// Plusieurs fichiers choisis d'un coup : chacun devient une prise de la session, avec
	// son propre morceau. Une répétition enregistrée morceau par morceau au téléphone se
	// verse ainsi en une fois, au lieu d'un aller-retour par fichier.
	let batch = $state<BatchItem[]>([])
	let nextBatchKey = 0
	const isBatch = $derived(source === 'audio' && batch.length > 0)
	const batchPending = $derived(batch.filter((item) => !batchItemSettled(item)))
	const batchUnassigned = $derived(batchPending.filter((item) => !item.songId).length)
	const batchFailed = $derived(batch.filter((item) => item.status === 'error').length)
	const batchDone = $derived(batch.filter((item) => item.status === 'done').length)
	const batchDuplicates = $derived(batch.filter((item) => item.status === 'duplicate').length)
	const batchSent = $derived(batch.some(batchItemSettled) || batchFailed > 0)
	// Session de la série : celle des prises déjà créées, pour que les suivantes et les
	// nouveaux essais les y rejoignent.
	let batchSessionId = $state<number | null>(null)
	let batchRun = $state({ done: 0, total: 0 })
	// La page quittée pendant l'envoi, les fichiers restants partent quand même : seule la
	// redirection finale n'a plus lieu d'être.
	let destroyed = false
	onDestroy(() => (destroyed = true))

	const isSplit = $derived(source === 'audio' && multiTake && !isBatch)
	const sourceReady = $derived(source === 'audio' ? !!file || batchPending.length > 0 : !!videoId)

	let uploading = $state(false)
	let progress = $state(0)
	let error = $state<string | null>(null)

	// Aucune session ne convient (une idée jouée seul, une vidéo repérée) : on publie dans le
	// groupe sans en inventer une. Un fichier, une vidéo ; ni lot ni découpe.
	const groupName = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id)?.name ?? null)
	const canPublishInstead = $derived(
		!!groupName && !isBatch && !isSplit && (source === 'audio' ? !!file : !!videoId)
	)
	let publishOpen = $state(false)
	let publishAudio = $state<PublishAudio | null>(null)

	function openPublish() {
		publishAudio =
			source === 'audio' && file
				? { file, recorded: false, trim: null, durationS: 0, title: file.name.replace(/\.[^.]+$/, '') }
				: null
		publishOpen = true
	}
	let duplicate = $state<DuplicateInfo | null>(null)

	// Session proposée d'après la date du fichier : tant qu'on n'y a pas touché, un autre
	// fichier peut la remplacer ; un choix fait à la main, lui, ne se défait pas.
	let proposedSession = $state('')
	// Même règle pour le morceau, deviné d'après le nom du fichier.
	let proposedSong = $state('')
	let completeness = $state('')
	let recognizing = $state(false)
	let manualSong = $state(false)
	let fromAudio = $state(false)

	/**
	 * Un fichier enregistré le jour d'une session en est presque toujours une prise :
	 * la date du fichier (celle de l'enregistrement sur un téléphone) désigne la session.
	 * Son nom, quand on l'a renommé, désigne souvent le morceau.
	 */
	function pickFile(input: HTMLInputElement) {
		const picked = Array.from(input.files ?? [])
		if (picked.length > 1) { pickBatch(picked); return }
		batch = []
		batchSessionId = null
		completeness = ''
		file = picked[0] ?? null
		if (!file) return
		proposeSession(new Date(file.lastModified))
		if (selectedSong === '' || (!manualSong && selectedSong === proposedSong)) {
			manualSong = false
			fromAudio = false
			const named = songFromFileName(file.name, songs)
			selectedSong = proposedSong = named ? String(named.id) : ''
		}
	}

	function proposeSession(recordedAt: Date) {
		if (!newDate) newDate = localDateOnly(recordedAt)
		if (selectedSession === '' || selectedSession === proposedSession) {
			const match = activityOfDay(sessions, recordedAt)
			selectedSession = proposedSession = match && match !== 'ambiguous' ? activityKey(match) : ''
			sessionEditing = false
		}
	}

	// Une session déjà désignée (proposée d'après le fichier, ou venue de l'URL) se résume en
	// une ligne, comme sur /record : le seul champ qui reste à remplir est le morceau.
	// « Modifier » rouvre le sélecteur, et un choix fait à la main y reste ouvert.
	let sessionEditing = $state(false)

	function sessionLabel(s: SessionRow): string {
		const date = nearDayLabel(s.date) ?? formatDate(s.date)
		const detail = activityLabel(s)
		return detail ? `${date} — ${detail}` : date
	}

	const sessionSummary = $derived.by(() => {
		const session = sessions.find((s) => activityKey(s) === selectedSession)
		return session ? sessionLabel(session) : ''
	})

	// Le feuillet de la session : à côté de la pochette du morceau, on ne confond pas les deux champs.
	const sessionVisual = $derived.by(() => {
		if (selectedSession === 'new') return newDate ? { date: newDate, type: newType as SessionType } : null
		const session = sessions.find((s) => activityKey(s) === selectedSession)
		return session ? { date: session.date, type: session.type as SessionType } : null
	})

	// Le repère du parcours : la découpe ne s'annonce que si on l'a choisie.
	const journeySteps = $derived(['Fichier', 'Classer', ...(isSplit ? ['Découper'] : []), 'Réécouter'])
	const journeyStep = $derived(sourceReady ? 1 : 0)

	function fileSize(f: File) {
		return `${(f.size / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
	}

	/**
	 * Une nouvelle sélection remplace la précédente, comme le champ fichier lui-même.
	 * Rangés par date d'enregistrement : deux fichiers du même morceau se numérotent
	 * dans l'ordre où ils ont été joués, pas dans celui du sélecteur de fichiers.
	 */
	function pickBatch(picked: File[]) {
		file = null
		batchSessionId = null
		const ordered = [...picked].sort((a, b) => a.lastModified - b.lastModified)
		batch = ordered.map((f) => {
			const named = songFromFileName(f.name, songs)
			const songId = named ? String(named.id) : ''
			return { key: nextBatchKey++, file: f, songId, proposedSong: songId, proposedFrom: 'file', status: 'pending', progress: 0 }
		})
		// Le premier fichier date le début de la répétition.
		proposeSession(new Date(ordered[0].lastModified))
	}

	/** Revenu à un seul fichier avant tout envoi, on retrouve le formulaire simple. */
	function removeBatchItem(key: number) {
		batch = batch.filter((item) => item.key !== key)
		if (batch.length === 1 && !batchSent) {
			const [last] = batch
			file = last.file
			completeness = last.completeness ?? ''
			selectedSong = last.songId
			proposedSong = last.proposedSong
			manualSong = !!last.manual
			fromAudio = last.proposedFrom === 'audio'
			batch = []
		}
	}

	let naming = $state(false)
	async function nameBatchLater() {
		if (naming) return
		naming = true
		error = null
		try {
			error = await nameBatchItemsLater(
				batchPending,
				songs.map((s) => s.title),
				(song) => (songs = sortedWithSong(songs, song))
			)
		} finally {
			naming = false
		}
	}

	async function submitBatch() {
		if (batchUnassigned > 0) { error = 'Chaque fichier doit être rattaché à un morceau.'; return }

		uploading = true
		let sessionId: number | null = batchSessionId
		try {
			sessionId ??= await resolveSessionId()
			if (sessionId === null) return
			batchSessionId = sessionId

			const queue = [...batchPending]
			batchRun = { done: 0, total: queue.length }
			await sendBatchItems(queue, sessionId, () => batchRun.done++)
		} finally {
			uploading = false
		}

		// Tout est passé : la session montre les prises rangées par morceau. Sinon on reste,
		// pour lire ce qui a échoué ou existait déjà.
		if (!destroyed && batch.every((item) => item.status === 'done')) await goto(`/sessions/${sessionId}`)
	}

	function formatDate(d: string | Date) {
		return formatDateOnly(d, {
			day: '2-digit',
			month: 'short',
			year: 'numeric'
		})
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault()
		if (uploading) return
		error = null
		duplicate = null
		progress = 0

		if (isBatch) { await submitBatch(); return }

		if (!isSplit && !selectedSong) { error = 'Sélectionne un morceau.'; return }
		if (source === 'audio' && !file) { error = 'Sélectionne un fichier audio.'; return }
		if (source === 'youtube' && !videoId) { error = 'Colle un lien YouTube valide.'; return }

		uploading = true

		try {
			const sessionId = await resolveSessionId()
			if (sessionId === null) return

			if (source === 'youtube') {
				// Avec sa piste audio, la vidéo suit le chemin d'un upload normal (conversion,
				// doublon, waveform) ; seule, elle ne transporte aucun fichier.
				const result = file
					? await sendFile<{ id: number }>('/api/upload', sessionId, selectedSong, { youtube_url: videoId ?? '' })
					: await addYouTubeVideo(sessionId)
				await goto(`/recording/${result.id}`)
				return
			}

			if (multiTake) {
				const audioImport = await sendFile<{ id: string }>('/api/imports', sessionId)
				await goto(`/decoupe/${audioImport.id}`)
				return
			}

			const result = await sendFile<{ id: number }>('/api/upload', sessionId, selectedSong, { completeness_manual: completeness })
			// Juste après l'ajout, c'est le moment de commenter la prise : on ouvre le lecteur.
			await goto(`/recording/${result.id}`)
		} catch (err) {
			if (err instanceof DuplicateError) {
				duplicate = err.duplicate
			} else {
				error = err instanceof Error ? err.message : 'Erreur inattendue.'
			}
		} finally {
			uploading = false
		}
	}

	/** Session existante, ou création à la volée. `null` = l'erreur est déjà affichée. */
	async function resolveSessionId(): Promise<number | null> {
		if (selectedSession.startsWith('event:')) {
			const id = await createSession({ link_event_id: Number(selectedSession.slice(6)) })
			await invalidateAll()
			selectedSession = String(id)
			return id
		}
		if (selectedSession !== 'new') {
			const sessionId = parseInt(selectedSession)
			if (isNaN(sessionId)) { error = 'Session invalide.'; return null }
			return sessionId
		}

		if (!newDate) { error = 'Saisis la date de la session.'; return null }

		try {
			const sessionId = await createSession({
				date: newDate,
				type: newType,
				title: newTitle.trim() || undefined,
				location: newLocation.trim() || undefined,
				location_coords: newLocation.trim() ? newCoords : null
			})
			// La session existe désormais : un nouvel essai après un échec doit la reprendre,
			// pas en créer une seconde.
			await invalidateAll()
			selectedSession = String(sessionId)
			return sessionId
		} catch (err) {
			error = err instanceof Error ? err.message : 'Erreur création session.'
			return null
		}
	}

	async function addYouTubeVideo(sessionId: number): Promise<{ id: number }> {
		const res = await fetch('/api/youtube', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				session_id: sessionId,
				song_id: parseInt(selectedSong),
				video_url: videoId,
				duration_s: videoDurationS || null
			})
		})
		const json = await res.json().catch(() => ({}))
		if (res.status === 409 && json.duplicate) throw new DuplicateError(json.duplicate)
		if (!res.ok) throw new Error(json.error ?? `Erreur ${res.status}`)
		return json
	}

	function sendFile<T>(
		url: string,
		sessionId: number,
		songId?: string,
		extraFields: Record<string, string> = {}
	): Promise<T> {
		const fields: Record<string, string> = { session_id: String(sessionId), ...extraFields }
		if (songId) fields.song_id = songId
		return sendAudioFile<T>(url, file as File, fields, (p) => (progress = p))
	}
</script>

<svelte:head>
	<title>Envoyer un fichier</title>
</svelte:head>

<!-- Un onglet fermé coupe l'envoi en cours ; une navigation dans l'application, non. -->
<svelte:window onbeforeunload={(e) => { if (uploading) e.preventDefault() }} />

{#if publishOpen && groupName}
	<PublishDialog
		{groupName}
		recordings={[]}
		initialType={publishAudio ? 'recording' : 'youtube'}
		initialAudio={publishAudio}
		initialVideoUrl={publishAudio ? '' : videoUrl.trim()}
		onClose={() => (publishOpen = false)}
		onPublished={(postId) => { publishOpen = false; goto(`/posts/${postId}`) }}
	/>
{/if}

<!-- Le champ fichier natif est invisible et couvre la zone : un clic l'ouvre, un fichier
     lâché dessus le remplit. Son bouton (« Choose Files » dans un navigateur anglais)
     n'a plus à s'afficher dans la langue du navigateur. -->
{#snippet filePicker(multiple: boolean, compact: boolean)}
	<label class="dropzone" class:compact class:filled={!!file || isBatch}>
		<input
			type="file"
			accept={acceptedAudioFiles}
			{multiple}
			disabled={uploading}
			onchange={(e) => pickFile(e.currentTarget as HTMLInputElement)}
		/>
		<span class="drop-icon" aria-hidden="true"><Icon name={file || isBatch ? 'check' : 'upload'} size="1.3rem" /></span>
		<span class="drop-text">
			{#if file}
				<strong class="drop-name" title={file.name}>{file.name}</strong>
				<span class="drop-meta">{fileSize(file)} · enregistré {formatDate(new Date(file.lastModified))} · <span class="drop-change">Changer</span></span>
				{#if recognizing && source === 'audio'}
					<span class="drop-busy"><span class="spinner" aria-hidden="true"></span> Reconnaissance du morceau en cours…</span>
				{/if}
			{:else if isBatch}
				<strong>{batch.length} fichiers choisis</strong>
				<span class="drop-meta">Rangés par date d'enregistrement · <span class="drop-change">Changer</span></span>
			{:else}
				<strong>{multiple ? 'Choisir des fichiers audio' : 'Choisir un fichier audio'}</strong>
				<span class="drop-meta">ou les glisser ici · mp3, wav, m4a, ogg… · 200 Mo au plus</span>
			{/if}
		</span>
	</label>
{/snippet}

{#snippet sessionTile()}
	{#if sessionVisual}
		<span class="session-tile"><SessionCover date={sessionVisual.date} type={sessionVisual.type} /></span>
	{:else}
		<span class="session-tile empty" aria-hidden="true"><Icon name="calendar" size="1.4rem" /></span>
	{/if}
{/snippet}

<main class="page page-narrow">
	<nav class="breadcrumb">
		<a href={back.href} onclick={(e) => { if (back.fromHistory) { e.preventDefault(); history.back() } }}>{back.label}</a> /
		<span>Envoyer un fichier</span>
	</nav>
	<div class="page-header title">
		<h1>Envoyer un fichier</h1>
	</div>

	<JourneySteps steps={journeySteps} current={journeyStep} />

	{#if duplicate}
		<div class="message-error notice">
			{source === 'youtube'
				? (file ? 'Ce fichier ou cette vidéo existe déjà' : 'Cette vidéo a déjà été ajoutée')
				: 'Ce fichier a déjà été envoyé'} : <strong>{duplicate.song_title}</strong>,
			prise #{duplicate.take} ({formatDate(duplicate.session_date)}).
			<a href="/recording/{duplicate.id}">Voir la prise</a>
		</div>
	{/if}

	{#if error}
		<p class="message-error notice">{error}</p>
	{/if}

	<form onsubmit={handleSubmit}>
		<!-- La source d'abord : la date du fichier propose la session, son nom le morceau. -->
		<section class="panel">
			<div class="segmented" role="radiogroup" aria-label="Source de la prise">
				<label>
					<input type="radio" name="source" value="audio" bind:group={source} disabled={uploading} />
					<span><Icon name="upload" /> Fichier audio</span>
				</label>
				<label>
					<input type="radio" name="source" value="youtube" bind:group={source} disabled={uploading} />
					<span><Icon name="video" /> Vidéo YouTube</span>
				</label>
			</div>

			{#if source === 'youtube'}
				<label class="form-label">
					Lien de la vidéo
					<input
						class="form-input"
						type="text"
						inputmode="url"
						placeholder="https://www.youtube.com/watch?v=…"
						bind:value={videoUrl}
						disabled={uploading}
					/>
				</label>
				{#if videoUrl.trim() && !videoId}
					<p class="message-error">Lien YouTube non reconnu.</p>
				{/if}
				<p class="hint">
					Une vidéo = un morceau. Rien n'est téléchargé : la vidéo reste sur YouTube et doit être
					publique ou non répertoriée.
				</p>
				{#if videoId}
					<!-- Aperçu : vérifier que c'est la bonne vidéo, et récupérer sa durée. -->
					{#key videoId}
						<YouTubePlayer
							{videoId}
							onStateChange={(state) => {
								// Zéro compris : un autre lien ne garde pas la durée du précédent.
								videoDurationS = state.duration
							}}
						/>
					{/key}
					{#if !videoDurationS}
						<p class="hint">Lance l'aperçu pour vérifier la vidéo : sa durée s'enregistrera avec la prise.</p>
					{/if}
				{/if}

				<div class="field">
					<span class="form-label">Piste audio <span class="hint">(facultatif)</span></span>
					{@render filePicker(false, true)}
					{#if file}
						<button type="button" class="btn-link btn-link-muted link-remove" onclick={() => (file = null)} disabled={uploading}>Retirer la piste audio</button>
					{/if}
					<p class="hint">
						Le son de la même vidéo, en fichier : la prise se lit alors aussi dans le lecteur audio
						et peut entrer dans une playlist. Sans lui, la vidéo se regarde seulement sur sa page.
					</p>
				</div>
			{:else}
				{@render filePicker(!multiTake, false)}
				{#if !multiTake}
					<p class="hint">
						{#if !file && !isBatch}Plusieurs fichiers d'un coup : chacun devient une prise de la session.{/if}
						Les fichiers partent dès la sélection pour reconnaître les titres ; seule la validation crée les prises.
					</p>
				{/if}

				{#if !isBatch}
					<fieldset class="choice">
						<legend class="form-label">Contenu</legend>
						<div class="segmented">
							<label>
								<input type="radio" name="content" value={false} bind:group={multiTake} disabled={uploading} />
								<span>Un seul morceau</span>
							</label>
							<label>
								<input type="radio" name="content" value={true} bind:group={multiTake} disabled={uploading} />
								<span>Découper et reconnaître les morceaux</span>
							</label>
						</div>
						{#if multiTake}
							<p class="hint">
								Les passages musicaux sont comparés aux prises du groupe. Écoute les extraits et
								ajuste les titres et les coupures avant de valider.
							</p>
						{/if}
					</fieldset>
				{/if}
			{/if}
		</section>

		<section class="panel">
			<h2>Classer</h2>

			<!-- Des prises de la série y sont déjà : les suivantes les rejoignent. -->
			{#if sessionSummary && (!sessionEditing || batchDone > 0)}
				<div class="session-summary">
					{@render sessionTile()}
					<div class="session-text">
						<span class="form-label">Session</span>
						<span class="session-value">{sessionSummary}</span>
						{#if file && selectedSession === proposedSession}
							<span class="hint">Tenue le jour où le fichier a été enregistré.</span>
						{/if}
					</div>
					{#if batchDone === 0}
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => (sessionEditing = true)} disabled={uploading}>Modifier</button>
					{/if}
				</div>
			{:else}
				<label class="form-label">
					Session
					<span class="session-picked">
						{@render sessionTile()}
						<select
							class="form-input"
							bind:value={() => selectedSession, (v) => { selectedSession = v; sessionEditing = true }}
							required
							disabled={uploading || batchDone > 0}
						>
							<option value="" disabled>— Choisir une activité —</option>
							<option value="new">+ Nouvelle session</option>
							{#each sessions as s}
								<option value={activityKey(s)}>{sessionLabel(s)}</option>
							{/each}
						</select>
					</span>
				</label>

				{#if selectedSession === 'new'}
					<div class="new-session-fields">
						<label class="form-label">
							Type
							<select class="form-input" bind:value={newType} disabled={uploading}>
								{#each SESSION_TYPES as value}
									<option {value}>{sessionTypeLabel(value)}</option>
								{/each}
							</select>
						</label>
						<label class="form-label">
							Date <span class="required">*</span>
							<input class="form-input" type="date" bind:value={newDate} required disabled={uploading} />
						</label>
						<label class="form-label wide">
							Titre <span class="hint">(optionnel)</span>
							<input class="form-input" type="text" bind:value={newTitle} placeholder="ex : Répète avant Ducasse" disabled={uploading} />
						</label>
						<div class="wide">
							<LocationInput bind:value={newLocation} bind:coords={newCoords} disabled={uploading} />
						</div>
					</div>
				{/if}
			{/if}
			{#if canPublishInstead}
				<p class="hint">
					Aucune session ne convient ?
					<button type="button" class="btn-link" onclick={openPublish} disabled={uploading}>Publier dans le groupe</button>
				</p>
			{/if}

			<!-- Morceau — en découpe, il se choisit segment par segment ; en lot, fichier par fichier -->
			{#if isSplit}
				<p class="hint">Chaque segment détecté recevra son propre morceau à l'écran suivant.</p>
			{:else if isBatch}
				<UploadBatch
					recognize
					bind:items={batch}
					{songs}
					oncreate={(song) => (songs = sortedWithSong(songs, song))}
					onremove={removeBatchItem}
					disabled={uploading || naming}
					covers
				/>
				{#if batchUnassigned > 0}
					<div class="batch-unassigned">
						<p class="hint">
							{batchUnassigned} fichier{batchUnassigned > 1 ? 's' : ''} sans morceau — choisis-le ou retire le fichier.
						</p>
						<button type="button" class="btn btn-secondary btn-sm" onclick={nameBatchLater} disabled={naming || uploading}>
							{naming ? 'Création…' : 'Nommer plus tard'}
						</button>
					</div>
				{/if}
			{:else}
				<SongSelect
					{songs}
					bind:value={() => selectedSong, (id) => { selectedSong = id; manualSong = true }}
					oncreate={(song) => (songs = sortedWithSong(songs, song))}
					label="Morceau"
					placeholderAt={file ? new Date(file.lastModified) : null}
					required
					disabled={uploading}
					cover
				/>
				{#if file && source === 'audio'}
					{#key file}
						<TakeRecognition bind:completeness bind:busy={recognizing} {file} {songs} preview disabled={uploading} value={selectedSong}
							automatic={!manualSong && (!selectedSong || selectedSong === proposedSong)}
							apply={(id) => { selectedSong = proposedSong = id; fromAudio = true }} />
					{/key}
				{/if}
				{#if file && !fromAudio && proposedSong !== '' && selectedSong === proposedSong}
					<p class="hint">Proposé d'après le nom du fichier.</p>
				{/if}
				{#if selectedSongData}
					<SongDetails
						lyrics={selectedSongData.lyrics}
						musicNotes={selectedSongData.music_notes}
						compact
					/>
				{/if}
			{/if}

			<!-- Progression -->
			{#if uploading && file}
				<div class="progress-bar">
					<div class="progress-bar-fill" style="width: {progress}%"></div>
				</div>
				<p class="hint center">
					{#if progress < 100}
						Envoi en cours… {progress}%
					{:else if isSplit}
						Préparation du fichier avant analyse…
					{:else}
						Conversion audio en cours…
					{/if}
				</p>
			{/if}

			{#if isBatch && batchSent && !uploading}
				<p class="batch-summary" role="status">
					{[
						batchDone ? `${batchDone} prise${batchDone > 1 ? 's' : ''} ajoutée${batchDone > 1 ? 's' : ''}` : null,
						batchDuplicates ? `${batchDuplicates} déjà présente${batchDuplicates > 1 ? 's' : ''}` : null,
						batchFailed ? `${batchFailed} en échec` : null
					].filter(Boolean).join(' · ')}.
					{#if batchSessionId && batchDone > 0}<a href="/sessions/{batchSessionId}">Voir la session</a>{/if}
				</p>
			{/if}

			<div class="send-bar">
				{#if isBatch && batchPending.length === 0}
					{#if batchSessionId}
						<a class="btn btn-primary btn-lg submit-btn" href="/sessions/{batchSessionId}">Voir la session</a>
					{/if}
				{:else}
					<!-- Un bouton grisé sans motif laisse chercher ce qui manque. -->
					{#if !uploading}
						{#if !sourceReady}
							<p class="hint" role="status">{source === 'youtube' ? 'Colle le lien de la vidéo pour l’ajouter.' : 'Choisis un fichier pour l’envoyer.'}</p>
						{:else if !selectedSession}
							<p class="hint" role="status">Choisis une session pour envoyer.</p>
						{:else if isBatch && batchUnassigned > 0}
							<p class="hint" role="status">Donne un morceau à chaque fichier pour envoyer.</p>
						{:else if !isBatch && !isSplit && !selectedSong}
							<p class="hint" role="status">Choisis le morceau de cette prise pour envoyer.</p>
						{/if}
					{/if}
					{#if isBatch}
						<button
							type="submit"
							class="btn btn-primary btn-lg submit-btn"
							disabled={uploading || naming || !selectedSession || batchUnassigned > 0}
						>
							{#if uploading}
								Envoi {batchRun.done + 1} / {batchRun.total}…
							{:else if batchFailed > 0}
								Réessayer {batchPending.length} fichier{batchPending.length > 1 ? 's' : ''}
							{:else}
								Envoyer {batchPending.length} fichier{batchPending.length > 1 ? 's' : ''}
							{/if}
						</button>
					{:else}
						<button
							type="submit"
							class="btn btn-primary btn-lg submit-btn"
							disabled={uploading || !sourceReady || !selectedSession || (!isSplit && !selectedSong)}
						>
							{#if uploading}
								{source === 'youtube' ? 'Ajout en cours…' : 'Envoi en cours…'}
							{:else if source === 'youtube'}
								Ajouter la vidéo
							{:else if multiTake}
								Envoyer et découper
							{:else}
								Envoyer la prise
							{/if}
						</button>
					{/if}
				{/if}
			</div>
		</section>
	</form>

	<a href="/record" class="record-link">
		<Icon name="mic" /> Pas encore de fichier ? <strong>Enregistrer maintenant</strong>
	</a>

	<!-- Fichiers longs encore conservés : reprendre une découpe sans renvoyer l'original -->
	<PendingImports imports={data.imports} disabled={uploading} />
</main>

<style>
	h1 { font-size: var(--text-xl); margin: 0; }

	h2 {
		font-size: var(--text-sm);
		font-weight: 700;
		text-transform: uppercase;
		color: var(--color-text-secondary);
		margin: 0;
	}

	/* Au téléphone, le fil d'Ariane et les étapes nomment déjà la page, comme sur /record. */
	@media (max-width: 640px) {
		.title {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}

	.notice { margin: 1rem 0 0; }

	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-top: 1.25rem;
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		/* Ne rétrécit pas de lui-même sous son contenu : un long titre de session dans le
		   sélecteur élargissait la page au téléphone. */
		min-width: 0;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		padding: 1rem;
	}

	/* Zone de dépôt : la cible est le champ fichier lui-même, étiré et invisible. */
	.dropzone {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.9rem;
		min-width: 0;
		padding: 1.4rem 1.1rem;
		border: 1.5px dashed var(--color-border-input);
		border-radius: var(--radius-card);
		background: var(--color-bg-subtle);
		cursor: pointer;
		transition: border-color var(--motion-fast), background-color var(--motion-fast);
	}

	.dropzone.compact { padding: 0.8rem 0.9rem; }
	.dropzone:hover, .dropzone:has(input:focus-visible) { border-color: var(--color-accent); background: var(--color-accent-light); }
	.dropzone:has(input:focus-visible) { outline: 2px solid var(--color-accent); outline-offset: 2px; }
	.dropzone.filled { border-style: solid; border-color: var(--color-border-light); background: var(--color-bg); }
	.dropzone:has(input:disabled) { opacity: var(--disabled-opacity); cursor: not-allowed; }

	.dropzone input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: inherit;
	}

	.drop-icon {
		flex: none;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: var(--color-accent-light);
		color: var(--color-accent-dark);
	}

	.compact .drop-icon { width: 36px; height: 36px; }
	.filled .drop-icon { background: var(--color-success-bg); color: var(--color-success-text); }

	.drop-text { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; font-size: var(--text-sm); }
	.drop-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.drop-meta { font-size: var(--text-xs); color: var(--color-text-secondary); }
	.drop-change { color: var(--color-accent-dark); font-weight: 600; }
	.drop-busy { display: inline-flex; align-items: center; gap: 0.4rem; margin-top: 0.15rem; font-size: var(--text-xs); font-weight: 600; color: var(--color-accent-dark); }
	.dropzone:hover .drop-change { text-decoration: underline; }

	.field { display: flex; flex-direction: column; gap: 0.4rem; }
	.link-remove { align-self: flex-start; }

	/* Choix à deux branches, comme « Destination » et « Contenu » sur /record. */
	.choice {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		min-width: 0;
	}

	.choice legend { padding: 0; margin-bottom: 0.25rem; }

	.segmented {
		display: grid;
		grid-template-columns: 1fr 1fr;
		border: 1px solid var(--color-border-input);
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	.segmented label {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		min-width: 0;
		padding: 0.3rem 0.5rem;
		font-size: var(--text-sm);
		text-align: center;
		cursor: pointer;
	}

	.segmented label + label { border-left: 1px solid var(--color-border-input); }
	.segmented span { display: inline-flex; align-items: center; gap: 0.4rem; overflow-wrap: anywhere; }
	.segmented input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: inherit; }
	.segmented label:has(input:checked) { background: var(--color-primary); color: #fff; font-weight: 600; }
	.segmented label:has(input:disabled) { opacity: var(--disabled-opacity); cursor: not-allowed; }
	.segmented label:has(input:focus-visible) { outline: 2px solid var(--color-accent); outline-offset: -2px; }

	.session-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.session-text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
	.session-value { margin-top: 0.15rem; font-size: var(--text-sm); }

	.session-picked { display: flex; align-items: center; gap: 0.6rem; min-width: 0; }
	.session-picked select { flex: 1; min-width: 0; }

	.session-tile {
		flex: none;
		display: block;
		width: 48px;
		height: 48px;
		overflow: hidden;
		border-radius: var(--radius-lg);
	}

	.session-tile.empty {
		display: grid;
		place-items: center;
		border: 1px dashed var(--color-border-input);
		color: var(--color-text-muted);
	}

	.new-session-fields {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	.new-session-fields .wide { grid-column: 1 / -1; }

	.required { color: var(--color-error); }

	.hint {
		font-size: var(--text-xs);
		font-weight: 400;
		color: var(--color-text-muted);
		margin: 0;
	}

	.hint.center { text-align: center; }

	.progress-bar {
		height: 8px;
		background: var(--color-border);
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	.progress-bar-fill {
		height: 100%;
		background: var(--color-primary);
		transition: width 0.2s;
	}

	.submit-btn { align-self: flex-start; }

	/* Le formulaire est plus haut qu'un écran de téléphone : l'envoi reste à portée. */
	.send-bar {
		position: sticky;
		bottom: calc(var(--footer-actions-h) + var(--mini-player-h));
		z-index: 5;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin: 0 -1rem -1rem;
		padding: 0.6rem 1rem;
		background: var(--color-bg);
		border-top: 1px solid var(--color-border-light);
		border-radius: 0 0 var(--radius-card) var(--radius-card);
	}

	.batch-unassigned {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.batch-summary {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.record-link {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		margin: 1rem 0 0;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
		text-decoration: none;
	}

	.record-link strong { color: var(--color-accent-dark); }
	.record-link:hover strong { text-decoration: underline; }

	@media (max-width: 640px) {
		.submit-btn { align-self: stretch; }
		.batch-unassigned .btn, .session-summary .btn { min-height: 44px; }
		.new-session-fields { grid-template-columns: 1fr; }
	}
</style>
