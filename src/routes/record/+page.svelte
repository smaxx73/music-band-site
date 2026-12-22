<script lang="ts">
	import type { PageData } from './$types'
	import { onDestroy, untrack } from 'svelte'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { backLinkFrom, type BackLink } from '$lib/back-link'
	import Icon from '$lib/components/Icon.svelte'
	import { activityOfDay, formatDateOnly, localDateOnly, nearDayLabel } from '$lib/date'
	import AudioRecorder from '$lib/components/AudioRecorder.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import TrimNotice from '$lib/components/TrimNotice.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import TakeRecognition from '$lib/components/TakeRecognition.svelte'
	import SongSelect from '$lib/components/SongSelect.svelte'
	import JourneySteps from '$lib/components/JourneySteps.svelte'
	import UploadBatch from '$lib/components/UploadBatch.svelte'
	import LocationInput from '$lib/components/LocationInput.svelte'
	import PublishDialog, { type PublishAudio } from '$lib/components/PublishDialog.svelte'
	import type { Coords } from '$lib/places'
	import { SESSION_TYPES, sessionTypeLabel, type AudioTrim, type SessionType } from '$lib/types'
	import { sortedWithSong } from '$lib/songs'
	import { deleteTakes, takeIdOf, type RecordedTake } from '$lib/recording-store'
	import {
		batchItemSettled,
		createSession,
		DuplicateError,
		nameBatchItemsLater,
		sendAudioFile,
		sendBatchItems,
		splitUrl,
		trimFields,
		type BatchItem,
		type DuplicateInfo
	} from '$lib/upload-client'

	/**
	 * Enregistrer d'abord, classer ensuite : en répétition, on lance le micro sans
	 * remplir de formulaire. Session et morceau ne se demandent qu'une fois
	 * l'enregistrement terminé — la copie de secours couvre ce délai.
	 */
	let { data }: { data: PageData } = $props()

	let back = $state<BackLink>({ href: '/', label: 'Tableau de bord', fromHistory: false })
	afterNavigate(({ from }) => {
		back = backLinkFrom(from?.url, { href: '/', label: 'Tableau de bord' })
	})

	import { activityKey, activityLabel, type AudioActivity as SessionRow } from '$lib/activity'
	type SongRow = { id: number; title: string; cover_version?: number | null }

	const sessions = $derived(data.sessions as unknown as SessionRow[])
	// $derived inscriptible : un morceau créé depuis le sélecteur s'y ajoute sur place.
	let songs = $derived(data.songs as unknown as SongRow[])

	// Au-delà, c'est une répétition captée d'un bloc plutôt qu'un morceau isolé.
	const SPLIT_BY_DEFAULT_ABOVE_S = 10 * 60

	let file = $state<File | null>(null)
	let audioTrim = $state<AudioTrim | null>(null)
	let recordedDurationS = $state(0)
	// Date le titre provisoire d'un morceau créé à la volée : c'est l'heure de la prise
	// qui aide à la reconnaître plus tard, pas celle du classement.
	let recordedAt = $state<Date | null>(null)
	let recording = $state(false)
	// L'enregistreur est replié sur une ligne : on classe. Avant, l'écran de fin ne porte
	// que des décisions, et le formulaire ne les noie pas.
	let classifying = $state(false)

	let selectedSession = $state('')
	// La session proposée est presque toujours la bonne : elle se résume, et se change à la demande.
	let sessionEditing = $state(false)
	let newDate = $state(localDateOnly())
	let newType = $state('repetition')
	let newTitle = $state('')
	let newLocation = $state('')
	let newCoords = $state<Coords | null>(null)

	let multiTake = $state(false)
	let selectedSong = $state('')
	let recognize = $state(false)
	let completeness = $state('')

	// Où va l'enregistrement. Le groupe d'abord — c'est la répétition qu'on capte le plus
	// souvent —, mais une idée jouée seul n'a rien à y faire tant qu'on ne l'a pas décidé :
	// l'espace perso l'accueille, et elle se classera en prise plus tard si elle le mérite.
	// Valeur de départ seulement : le choix appartient ensuite au membre, et changer de
	// groupe depuis la page n'a pas à le défaire.
	let destination = $state<'group' | 'perso'>(untrack(() => (data.currentGroup ? 'group' : 'perso')))
	let persoTitle = $state('')
	let persoNotes = $state('')

	// Aucune session ne convient (une idée jouée seul, un essai chez soi) : on publie dans le
	// groupe sans en inventer une. Le fichier passe par l'espace perso, comme toute publication.
	let publishing = $state<PublishAudio | null>(null)

	function openPublish() {
		if (!file || !recordedAt) return
		publishing = {
			file,
			recorded: true,
			trim: audioTrim,
			durationS: recordedDurationS,
			title: persoTitle.trim() || `Enregistrement du ${recordedAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
		}
	}

	let uploading = $state(false)
	let progress = $state(0)
	let error = $state<string | null>(null)
	let duplicate = $state<DuplicateInfo | null>(null)

	/**
	 * Mode série : plusieurs prises enregistrées d'affilée, « Prise suivante » entre deux
	 * morceaux. Chacune attend ici son morceau, et tout part à la fin dans la même session,
	 * comme un envoi par lots de `/upload`. Dans le groupe seulement : une idée jouée seule
	 * va dans l'espace perso une à une, ou se découpe.
	 */
	let series = $state<BatchItem[]>([])
	// La prise affichée par l'enregistreur. Dès qu'une série existe, elle en fait partie :
	// on la classe avec les autres sans attendre d'enregistrer la suivante.
	let currentKey: number | null = null
	let recorderRef = $state<ReturnType<typeof AudioRecorder> | null>(null)
	let seriesSessionId = $state<number | null>(null)
	let seriesRun = $state({ done: 0, total: 0 })
	let naming = $state(false)
	let removing = $state<BatchItem | null>(null)

	const seriesPending = $derived(series.filter((item) => !batchItemSettled(item)))
	const seriesUnassigned = $derived(seriesPending.filter((item) => !item.songId).length)
	const seriesDone = $derived(series.filter((item) => item.status === 'done').length)
	const seriesDuplicates = $derived(series.filter((item) => item.status === 'duplicate').length)
	const seriesFailed = $derived(series.filter((item) => item.status === 'error').length)
	const seriesSent = $derived(seriesDone + seriesDuplicates + seriesFailed > 0)

	let destroyed = false
	onDestroy(() => {
		destroyed = true
		for (const item of series) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
	})

	function timeLabel(file: File) {
		return new Date(file.lastModified).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
	}

	/**
	 * La prise suivante est le plus souvent le même morceau, rejoué : on le propose. La
	 * première d'une série garde le morceau déjà choisi dans le formulaire simple.
	 */
	function addToSeries(take: RecordedTake, songId?: string) {
		const previous = series.at(-1)?.songId ?? ''
		series.push({
			key: take.id,
			file: take.file,
			songId: songId ?? previous,
			completeness: songId === undefined ? '' : completeness,
			proposedSong: songId === undefined ? previous : '',
			proposedFrom: 'previous',
			label: `Enregistrée à ${timeLabel(take.file)}`,
			durationS: take.durationS,
			trim: take.trim,
			previewUrl: URL.createObjectURL(take.file),
			status: 'pending',
			progress: 0
		})
	}

	function removeFromSeries(key: number) {
		const item = series.find((i) => i.key === key)
		if (!item || batchItemSettled(item)) return
		if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
		series = series.filter((i) => i.key !== key)
	}

	/** « Prise suivante » : l'enregistreur confie la prise terminée et rouvre le micro, sans démarrer. */
	function keepTake(take: RecordedTake) {
		const existing = series.find((item) => item.key === take.id)
		if (existing) {
			existing.trim = take.trim
			existing.durationS = take.durationS
		} else {
			// Une série récupérée après un plantage n'est pas passée par le formulaire
			// simple : sa session se propose comme pour une prise seule.
			if (!series.length && !selectedSession) proposeSession(new Date(take.file.lastModified))
			addToSeries(take, series.length ? undefined : selectedSong)
		}
		currentKey = null
	}

	function onTrimChange(trim: AudioTrim | null) {
		audioTrim = trim
		const item = currentKey === null ? undefined : series.find((i) => i.key === currentKey)
		if (item && !batchItemSettled(item)) item.trim = trim
	}

	/**
	 * Retirer la prise affichée par l'enregistreur passe par son « Recommencer » ; une
	 * autre n'existe plus que dans ce navigateur, d'où la confirmation.
	 */
	function requestRemove(key: number) {
		if (key === currentKey) { recorderRef?.requestDiscard(); return }
		const item = series.find((i) => i.key === key)
		if (item) removing = item
	}

	function confirmRemove() {
		if (!removing) return
		const key = removing.key
		removing = null
		removeFromSeries(key)
		deleteTakes([key]).catch(() => {})
	}

	async function nameSeriesLater() {
		if (naming) return
		naming = true
		error = null
		try {
			error = await nameBatchItemsLater(
				seriesPending,
				songs.map((s) => s.title),
				(song) => (songs = sortedWithSong(songs, song))
			)
		} finally {
			naming = false
		}
	}

	async function submitSeries(e: SubmitEvent) {
		e.preventDefault()
		if (uploading || recording) return
		error = null
		if (!selectedSession) { error = 'Choisis une session.'; return }
		if (seriesUnassigned > 0) { error = 'Chaque prise doit être rattachée à un morceau.'; return }

		uploading = true
		let sessionId = seriesSessionId
		try {
			sessionId ??= await resolveSessionId()
			seriesSessionId = sessionId
			const queue = [...seriesPending]
			seriesRun = { done: 0, total: queue.length }
			await sendBatchItems(queue, sessionId, (item) => {
				seriesRun.done++
				// Le serveur a la prise : sa copie de secours n'a plus lieu d'être.
				if (batchItemSettled(item)) deleteTakes([item.key]).catch(() => {})
			})
		} catch (err) {
			error = err instanceof Error ? err.message : 'Erreur inattendue.'
		} finally {
			uploading = false
		}

		// Tout est passé : la session montre les prises rangées par morceau. Sinon on reste,
		// pour lire ce qui a échoué ou existait déjà.
		if (!destroyed && sessionId && series.every((item) => item.status === 'done')) {
			await goto(`/sessions/${sessionId}`)
		}
	}

	/**
	 * À chaque enregistrement terminé, on propose le classement le plus probable :
	 * la session du jour de l'enregistrement si elle existe (sinon une nouvelle, datée
	 * de ce jour), et
	 * la découpe dès que l'enregistrement est long.
	 */
	function onRecorded(recorded: File | null, durationS: number) {
		recordedDurationS = durationS
		file = recorded
		completeness = ''
		audioTrim = null
		duplicate = null
		if (!recorded) {
			// Prise jetée (« Recommencer ») : elle quitte aussi la série. Confiée par
			// « Prise suivante », `currentKey` est déjà retombé et rien ne part.
			if (currentKey !== null) removeFromSeries(currentKey)
			currentKey = null
			return
		}
		error = null
		currentKey = takeIdOf(recorded)
		// L'enregistreur date le fichier du début de la captation, copie de secours
		// reprise plus tard comprise.
		recordedAt = new Date(recorded.lastModified)
		if (series.length) {
			// La session de la série est déjà choisie : la prise la rejoint.
			addToSeries({ id: currentKey, file: recorded, durationS, trim: null })
			return
		}
		if (!persoTitle.trim()) {
			persoTitle = `Enregistrement du ${recordedAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
		}
		proposeSession(recordedAt)
		multiTake = durationS >= SPLIT_BY_DEFAULT_ABOVE_S
	}

	function proposeSession(at: Date) {
		const match = activityOfDay(sessions, at)
		selectedSession = data.selectedSessionId || (match === 'ambiguous' ? '' : match ? activityKey(match) : 'new')
		newDate = localDateOnly(at)
		sessionEditing = false
	}

	function sessionLabel(s: SessionRow): string {
		const date = nearDayLabel(s.date) ?? formatDateOnly(s.date, { day: '2-digit', month: 'short', year: 'numeric' })
		const detail = activityLabel(s)
		return detail ? `${date} — ${detail}` : date
	}

	const sessionSummary = $derived.by(() => {
		if (selectedSession === 'new') {
			const near = nearDayLabel(newDate)
			const day = near ? near.toLowerCase() : `le ${formatDateOnly(newDate, { day: 'numeric', month: 'long' })}`
			return `Nouvelle session — ${sessionTypeLabel(newType)}, ${day}`
		}
		const session = sessions.find((s) => activityKey(s) === selectedSession)
		return session ? sessionLabel(session) : ''
	})

	// Le feuillet de la session : à côté de la pochette du morceau, on ne confond pas les deux champs.
	const sessionVisual = $derived.by(() => {
		if (selectedSession === 'new') return newDate ? { date: newDate, type: newType as SessionType } : null
		const session = sessions.find((s) => activityKey(s) === selectedSession)
		return session ? { date: session.date, type: session.type as SessionType } : null
	})

	async function resolveSessionId(): Promise<number> {
		if (selectedSession.startsWith('event:')) {
			const id = await createSession({ link_event_id: Number(selectedSession.slice(6)) })
			await invalidateAll()
			selectedSession = String(id)
			return id
		}
		if (selectedSession !== 'new') {
			const id = parseInt(selectedSession)
			if (isNaN(id)) throw new Error('Session invalide.')
			return id
		}
		if (!newDate) throw new Error('Saisis la date de la session.')
		const id = await createSession({
			date: newDate,
			type: newType,
			title: newTitle.trim() || undefined,
			location: newLocation.trim() || undefined,
			location_coords: newLocation.trim() ? newCoords : null
		})
		// La session existe désormais : un nouvel essai (doublon, réseau) ne doit pas
		// en créer une seconde.
		await invalidateAll()
		selectedSession = String(id)
		return id
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault()
		if (uploading || !file) return
		error = null
		duplicate = null
		progress = 0

		if (destination === 'group') {
			if (!selectedSession) { error = 'Choisis une session.'; return }
			if (!multiTake && !selectedSong) { error = 'Choisis le morceau joué.'; return }
		}

		uploading = true
		const sentTake = takeIdOf(file)
		try {
			const onProgress = (p: number) => (progress = p)

			// Rien à classer : l'enregistrement rejoint l'espace perso comme s'il avait été
			// déposé depuis /perso — même route, et même découpe s'il contient plusieurs idées.
			if (destination === 'perso' && multiTake) {
				const audioImport = await sendAudioFile<{ id: string }>(
					'/api/imports',
					file,
					{ destination: 'perso', ...trimFields(audioTrim) },
					onProgress
				)
				await deleteTakes([sentTake]).catch(() => {})
				await goto(splitUrl(audioImport.id, persoTitle))
				return
			}
			if (destination === 'perso') {
				const created = await sendAudioFile<{ id: number }>(
					'/api/personal',
					file,
					{ title: persoTitle.trim(), notes: persoNotes.trim(), ...trimFields(audioTrim) },
					onProgress
				)
				await deleteTakes([sentTake]).catch(() => {})
				await goto(`/perso/${created.id}`)
				return
			}

			const sessionId = await resolveSessionId()

			if (multiTake) {
				const audioImport = await sendAudioFile<{ id: string }>(
					'/api/imports',
					file,
					{ session_id: String(sessionId), ...trimFields(audioTrim) },
					onProgress
				)
				// Le serveur a le fichier : la copie de secours n'a plus lieu d'être.
				await deleteTakes([sentTake]).catch(() => {})
				await goto(`/decoupe/${audioImport.id}`)
				return
			}

			const result = await sendAudioFile<{ id: number }>(
				'/api/upload',
				file,
				{ session_id: String(sessionId), song_id: selectedSong, completeness_manual: completeness, ...trimFields(audioTrim) },
				onProgress
			)
			await deleteTakes([sentTake]).catch(() => {})
			await goto(`/recording/${result.id}`)
		} catch (err) {
			if (err instanceof DuplicateError) duplicate = err.duplicate
			else error = err instanceof Error ? err.message : 'Erreur inattendue.'
		} finally {
			uploading = false
		}
	}

	// Le repère du parcours. La découpe ne s'annonce que si on l'a choisie : une série de
	// prises, elle, n'en passe jamais par là.
	const journeySteps = $derived([
		'Enregistrer',
		'Classer',
		...(multiTake && !series.length ? ['Découper'] : []),
		'Réécouter'
	])
	const journeyStep = $derived(classifying || uploading || seriesSent ? 1 : 0)
</script>

<svelte:head>
	<title>Enregistrer</title>
</svelte:head>

<main class="page page-narrow">
	<nav class="breadcrumb">
		<a href={back.href} onclick={(e) => { if (back.fromHistory) { e.preventDefault(); history.back() } }}>{back.label}</a> /
		<span>Enregistrer</span>
	</nav>
	<div class="page-header title">
		<h1>Enregistrer</h1>
	</div>

	<JourneySteps steps={journeySteps} current={journeyStep} />

	<section class="panel">
		<AudioRecorder
			bind:this={recorderRef}
			disabled={uploading}
			onchange={onRecorded}
			ontrimchange={onTrimChange}
			onbusychange={(busy) => (recording = busy)}
			onkeep={data.currentGroup && (destination === 'group' || series.length) ? keepTake : undefined}
			finishLabel="Classer et envoyer"
			bind:collapsed={classifying}
			autoArm
		/>
	</section>

	{#if !file && !recording && !series.length}
		<a href="/upload" class="upload-link">
			<Icon name="upload" /> Un fichier déjà prêt ? <strong>Envoyer un fichier</strong>
		</a>
	{/if}

	{#snippet sessionTile()}
		{#if sessionVisual}
			<span class="session-tile"><SessionCover date={sessionVisual.date} type={sessionVisual.type} /></span>
		{:else}
			<span class="session-tile empty" aria-hidden="true"><Icon name="calendar" size="1.4rem" /></span>
		{/if}
	{/snippet}

	{#snippet sessionFields(locked: boolean)}
		{#if sessionSummary && (!sessionEditing || locked)}
			<div class="session-summary">
				{@render sessionTile()}
				<div class="session-text">
					<span class="form-label">Session</span>
					<span class="session-value">{sessionSummary}</span>
				</div>
				{#if !locked}
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => (sessionEditing = true)} disabled={uploading}>Modifier</button>
				{/if}
			</div>
		{:else}
		<label class="form-label">
			Session
			<span class="session-picked">
				{@render sessionTile()}
				<select class="form-input" bind:value={selectedSession} disabled={uploading || locked} required>
					<option value="" disabled>— Choisir une activité —</option>
					<option value="new">+ Nouvelle session</option>
					{#each sessions as s}
						<option value={activityKey(s)}>{sessionLabel(s)}</option>
					{/each}
				</select>
			</span>
		</label>

		{#if selectedSession === 'new'}
			<div class="new-session">
				<label class="form-label">
					Type
					<select class="form-input" bind:value={newType} disabled={uploading}>
						{#each SESSION_TYPES as value}
							<option {value}>{sessionTypeLabel(value)}</option>
						{/each}
					</select>
				</label>
				<label class="form-label">
					Date
					<input class="form-input" type="date" bind:value={newDate} required disabled={uploading} />
				</label>
				<label class="form-label wide">
					Titre <span class="hint">(optionnel)</span>
					<input class="form-input" type="text" bind:value={newTitle} placeholder="ex : Répète avant Ducasse" disabled={uploading} />
				</label>
				<div class="wide">
					<LocationInput bind:value={newLocation} bind:coords={newCoords} optional disabled={uploading} />
				</div>
			</div>
		{/if}
		{/if}
	{/snippet}

	{#snippet recognitionChoice()}
		<label class="form-label">
			<span><input type="checkbox" bind:checked={recognize} disabled={uploading || naming} />
				Reconnaître les titres de cette séance</span>
			<span class="hint">Les prises sont envoyées temporairement pour analyse. Seule la validation les ajoute au groupe.</span>
		</label>
	{/snippet}
	{#if series.length}
		<!-- Visible pendant l'enregistrement de la suivante : on nomme les prises entre deux morceaux. -->
		<form onsubmit={submitSeries}>
			<h2>Série — {series.length} prise{series.length > 1 ? 's' : ''}</h2>
			<p class="hint">
				Chaque prise devient une prise de la session dans « {data.currentGroup?.name} », avec son
				propre morceau.
			</p>

			{#if error}
				<p class="message-error">{error}</p>
			{/if}

			<!-- Des prises de la série y sont déjà : les suivantes les rejoignent. -->
			{@render sessionFields(seriesDone > 0)}

			{@render recognitionChoice()}
			<UploadBatch
				{recognize}
				bind:items={series}
				{songs}
				oncreate={(song) => (songs = sortedWithSong(songs, song))}
				onremove={requestRemove}
				disabled={uploading || naming}
				covers
			/>

			{#if seriesUnassigned > 0}
				<div class="series-unassigned">
					<p class="hint">
						{seriesUnassigned} prise{seriesUnassigned > 1 ? 's' : ''} sans morceau — choisis-le, ou nomme plus tard.
					</p>
					<button type="button" class="btn btn-secondary btn-sm" onclick={nameSeriesLater} disabled={naming || uploading}>
						{naming ? 'Création…' : 'Nommer plus tard'}
					</button>
				</div>
			{/if}

			{#if seriesSent && !uploading}
				<p class="hint" role="status">
					{[
						seriesDone ? `${seriesDone} prise${seriesDone > 1 ? 's' : ''} ajoutée${seriesDone > 1 ? 's' : ''}` : null,
						seriesDuplicates ? `${seriesDuplicates} déjà présente${seriesDuplicates > 1 ? 's' : ''}` : null,
						seriesFailed ? `${seriesFailed} en échec` : null
					].filter(Boolean).join(' · ')}.
					{#if seriesSessionId && seriesDone > 0}<a href="/sessions/{seriesSessionId}">Voir la session</a>{/if}
				</p>
			{/if}

			{#if recording && seriesPending.length}
				<p class="hint">Termine la prise en cours pour envoyer la série.</p>
			{:else if seriesPending.length && (classifying || !file)}
				<!-- Tant que l'écran de fin est déplié, c'est « Classer et envoyer » qui conclut :
				     deux actions principales côte à côte diraient moins bien laquelle suivre. -->
				<div class="send-bar">
					<button
						type="submit"
						class="btn btn-primary btn-lg submit-btn"
						disabled={uploading || naming || !selectedSession || seriesUnassigned > 0}
					>
						{#if uploading}
							Envoi {Math.min(seriesRun.done + 1, seriesRun.total)} / {seriesRun.total}…
						{:else if seriesFailed > 0}
							Réessayer {seriesPending.length} prise{seriesPending.length > 1 ? 's' : ''}
						{:else}
							Envoyer {seriesPending.length} prise{seriesPending.length > 1 ? 's' : ''}
						{/if}
					</button>
				</div>
			{:else if !seriesPending.length && seriesSessionId}
				<a class="btn btn-primary btn-lg submit-btn" href="/sessions/{seriesSessionId}">Voir la session</a>
			{/if}
		</form>
	{:else if file && !recording && classifying}
		<form onsubmit={handleSubmit}>
			<h2>Classer l'enregistrement</h2>

			{#if duplicate}
				<div class="message-error">
					Cet enregistrement a déjà été envoyé : <strong>{duplicate.song_title}</strong>,
					prise #{duplicate.take}.
					<a href="/recording/{duplicate.id}">Voir la prise</a>
				</div>
			{/if}
			{#if error}
				<p class="message-error">{error}</p>
			{/if}

			<fieldset class="choice">
				<legend class="form-label">Destination</legend>
				<div class="segmented">
					<label>
						<input type="radio" name="destination" value="group" bind:group={destination} disabled={uploading || !data.currentGroup} />
						<span>{data.currentGroup?.name ?? 'Groupe'}</span>
					</label>
					<label>
						<input type="radio" name="destination" value="perso" bind:group={destination} disabled={uploading} />
						<span>Espace perso</span>
					</label>
				</div>
				<p class="hint">
					{destination === 'perso'
						? 'Pour toi seul, sans session ni morceau à choisir. Se classe en prise plus tard.'
						: 'Une prise de session, écoutable par tout le groupe.'}
				</p>
			</fieldset>

			{#snippet contentChoice()}
				<fieldset class="choice">
					<legend class="form-label">Contenu</legend>
					<div class="segmented">
						<label>
							<input type="radio" name="content" value={false} bind:group={multiTake} disabled={uploading} />
							<span>D'un seul tenant</span>
						</label>
						<label>
							<input type="radio" name="content" value={true} bind:group={multiTake} disabled={uploading} />
							<span>{destination === 'perso' ? 'À découper sur les blancs' : 'Découper et reconnaître les morceaux'}</span>
						</label>
					</div>
					{#if multiTake}
						<p class="hint">
							{destination === 'perso'
								? 'Les blancs sont repérés et chaque passage devient un enregistrement de ton espace perso.'
								: 'Écoute les extraits et vérifie les morceaux proposés et les coupures avant de créer les prises.'}
						</p>
					{/if}
				</fieldset>
			{/snippet}

			{#if destination === 'perso'}
				{@render contentChoice()}
				<!-- Découpé, le titre devient le titre commun des passages, numéroté sur
				     l'écran de découpe ; une note n'y a pas d'équivalent, elle se donne après. -->
				<label class="form-label">
					{multiTake ? 'Titre commun' : 'Titre'}
					{#if multiTake}<span class="hint">(numéroté par passage)</span>{/if}
					<input class="form-input" type="text" bind:value={persoTitle} maxlength={multiTake ? 180 : 200} disabled={uploading} />
				</label>
				{#if !multiTake}
					<label class="form-label">
						Note <span class="hint">(optionnel)</span>
						<textarea class="form-input" rows="2" bind:value={persoNotes} disabled={uploading}></textarea>
					</label>
				{/if}
			{:else}
			{@render sessionFields(false)}
			{#if !multiTake}
				<p class="hint">
					Aucune session ne convient ?
					<button type="button" class="btn-link" onclick={openPublish} disabled={uploading}>Publier dans le groupe</button>
				</p>
			{/if}

			<!-- Avant « Contenu » : c'est le seul champ à remplir, il doit se voir sans défiler. -->
			{#if !multiTake}
				<SongSelect
					{songs}
					bind:value={selectedSong}
					oncreate={(song) => (songs = sortedWithSong(songs, song))}
					label="Morceau"
					placeholderAt={recordedAt}
					required
					disabled={uploading}
					cover
				/>
				{@render recognitionChoice()}
				{#if recognize}
					{#key file}
						<TakeRecognition bind:completeness {file} {songs} disabled={uploading} value={selectedSong}
							automatic={!selectedSong} apply={(id) => (selectedSong = id)} />
					{/key}
				{/if}
			{/if}

			{@render contentChoice()}

			{/if}

			{#if uploading}
				<div class="progress-bar">
					<div class="progress-bar-fill" style="width: {progress}%"></div>
				</div>
				<p class="hint center">
					{#if progress < 100}
						Envoi en cours… {progress}%
					{:else if multiTake}
						Préparation du fichier avant analyse…
					{:else}
						Conversion audio en cours…
					{/if}
				</p>
			{/if}

			<div class="send-bar">
				<!-- Un bouton grisé sans motif laisse chercher ce qui manque. -->
				{#if !uploading && destination === 'group' && !selectedSession}
					<p class="hint" role="status">Choisis une session pour envoyer.</p>
				{:else if !uploading && destination === 'group' && !multiTake && !selectedSong}
					<p class="hint" role="status">Choisis le morceau de cette prise pour envoyer.</p>
				{/if}

				<TrimNotice trim={audioTrim} durationS={recordedDurationS} fate={multiTake ? 'split' : 'kept'} />

				<button
					type="submit"
					class="btn btn-primary btn-lg submit-btn"
					disabled={uploading ||
						(destination === 'group' && (!selectedSession || (!multiTake && !selectedSong)))}
				>
					{#if uploading}
						Envoi en cours…
					{:else if multiTake}
						Envoyer et découper
					{:else if destination === 'perso'}
						Ajouter à mon espace perso
					{:else}
						Envoyer la prise
					{/if}
				</button>
			</div>
		</form>
	{/if}
</main>

<!-- Un onglet fermé coupe l'envoi en cours ; une navigation dans l'application, non. -->
<svelte:window onbeforeunload={(e) => { if (uploading) e.preventDefault() }} />

{#if publishing && data.currentGroup}
	<PublishDialog
		groupName={data.currentGroup.name}
		recordings={[]}
		initialAudio={publishing}
		onClose={() => (publishing = null)}
		onPublished={(postId) => { publishing = null; goto(`/posts/${postId}`) }}
	/>
{/if}

<!-- Une prise de la série n'existe encore que dans ce navigateur. -->
<ConfirmDialog
	open={removing !== null}
	level="warning"
	title="Retirer cette prise ?"
	message={removing
		? `La prise ${removing.label?.toLocaleLowerCase('fr') ?? ''} sera perdue : elle n'a pas encore été envoyée.`
		: ''}
	confirmLabel="Retirer la prise"
	cancelLabel="Garder"
	onConfirm={confirmRemove}
	onCancel={() => (removing = null)}
/>

<style>

	h1 { font-size: var(--text-xl); margin: 0; }

	h2 {
		font-size: var(--text-sm);
		font-weight: 700;
		text-transform: uppercase;
		color: var(--color-text-secondary);
		margin: 0;
	}

	/* Au téléphone, le fil d'Ariane et les étapes nomment déjà la page : le titre ne ferait
	   que repousser le bouton d'enregistrement. */
	@media (max-width: 640px) {
		.title {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}

	.upload-link {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		margin: 0.75rem 0 0;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
		text-decoration: none;
	}

	.upload-link strong { color: var(--color-accent-dark); }
	.upload-link:hover strong { text-decoration: underline; }

	.panel {
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		padding: 1rem;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-top: 1.25rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		padding: 1rem;
	}

	.new-session {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	.new-session .wide { grid-column: 1 / -1; }

	.session-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.session-text { flex: 1; min-width: 0; }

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

	.session-value { display: block; margin-top: 0.15rem; font-size: var(--text-sm); }

	.choice {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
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
	.segmented span { overflow-wrap: anywhere; }
	.segmented input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: inherit; }
	.segmented label:has(input:checked) { background: var(--color-primary); color: #fff; font-weight: 600; }
	.segmented label:has(input:disabled) { opacity: var(--disabled-opacity); cursor: not-allowed; }
	.segmented label:has(input:focus-visible) { outline: 2px solid var(--color-accent); outline-offset: -2px; }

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

	.series-unassigned {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	@media (max-width: 640px) {
		.submit-btn { align-self: stretch; }
		.series-unassigned .btn, .session-summary .btn { min-height: 44px; }
	}
</style>
