<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { onMount } from 'svelte'
	import { goto } from '$app/navigation'
	import { page } from '$app/state'
	import { formatDateOnly } from '$lib/date'
	import { formatBytes } from '$lib/types'
	import AudioRecorder from '$lib/components/AudioRecorder.svelte'
	import TrimNotice from '$lib/components/TrimNotice.svelte'
	import PublishDialog from '$lib/components/PublishDialog.svelte'
	import ClassifyDialog from '$lib/components/ClassifyDialog.svelte'
	import PendingImports from '$lib/components/PendingImports.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import { player, type PersonalTrack } from '$lib/player.svelte'
	import { deleteTakes, takeIdOf } from '$lib/recording-store'
	import { sendAudioFile, splitUrl, trimFields } from '$lib/upload-client'
	import type { AudioTrim } from '$lib/types'
	import { formatDurationLong, type PostType } from '$lib/types'

	let { data }: { data: PageData } = $props()

	type Publication = { post_id: number; group_id: number; group_name: string }
	type Row = {
		id: number
		title: string
		notes: string | null
		file_path: string | null
		youtube_video_id: string | null
		duration_s: number | null
		created_at: string
		publications: Publication[]
		comment_count: number
	}

	const recordings = $derived(data.recordings as unknown as Row[])
	const currentGroup = $derived(data.currentGroup)

	// ─── Ajout ─────────────────────────────────────────────────────────────
	type Source = 'file' | 'record' | 'youtube'
	let source = $state<Source>('file')
	let file = $state<File | null>(null)
	let audioTrim = $state<AudioTrim | null>(null)
	let recordedDurationS = $state(0)
	let recorderBusy = $state(false)
	let title = $state('')
	let notes = $state('')
	let videoUrl = $state('')
	let sending = $state(false)
	let progress = $state(0)
	let addError = $state<string | null>(null)

	// Plusieurs idées jouées d'affilée : le fichier part en découpe, et chaque passage
	// devient un enregistrement de l'espace. Titre et note se donnent alors passage par
	// passage, sur l'écran de découpe.
	let multiPart = $state(false)
	// Au-delà, c'est une séance captée d'un bloc plutôt qu'une idée isolée — comme sur /record.
	const SPLIT_BY_DEFAULT_ABOVE_S = 10 * 60
	const splitting = $derived(source !== 'youtube' && multiPart)

	function selectSource(next: Source) {
		if (sending || recorderBusy) return
		source = next
		file = null
		audioTrim = null
		multiPart = false
		addError = null
	}

	/** Un enregistrement fait sur place porte la date du jour : c'est ce qui le distingue. */
	function onRecorded(recorded: File | null, durationS: number) {
		recordedDurationS = durationS
		file = recorded
		audioTrim = null
		addError = null
		if (!recorded) return
		if (!title.trim()) {
			title = `Enregistrement du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
		}
		multiPart = durationS >= SPLIT_BY_DEFAULT_ABOVE_S
	}

	async function submitAdd(event: SubmitEvent) {
		event.preventDefault()
		if (sending) return
		addError = null
		progress = 0
		sending = true
		try {
			if (source === 'youtube') {
				if (!videoUrl.trim()) { addError = 'Colle le lien de la vidéo.'; return }
				const res = await fetch('/api/personal/youtube', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ title: title.trim() || null, notes: notes.trim() || null, video_url: videoUrl.trim() })
				})
				const json = await res.json().catch(() => ({}))
				if (!res.ok) { addError = json.error ?? `Erreur ${res.status}`; return }
				await goto(`/perso/${json.id}`)
				return
			}

			if (!file) { addError = source === 'record' ? 'Enregistre d’abord quelque chose.' : 'Choisis un fichier.'; return }

			if (splitting) {
				const audioImport = await sendAudioFile<{ id: string }>(
					'/api/imports',
					file,
					{ destination: 'perso', ...(source === 'record' ? trimFields(audioTrim) : {}) },
					(p) => (progress = p)
				)
				if (source === 'record') await deleteTakes([takeIdOf(file)]).catch(() => {})
				await goto(splitUrl(audioImport.id, title))
				return
			}

			const created = await sendAudioFile<{ id: number }>(
				'/api/personal',
				file,
				{ title: title.trim(), notes: notes.trim(), ...(source === 'record' ? trimFields(audioTrim) : {}) },
				(p) => (progress = p)
			)
			// Le serveur a le fichier : la copie de secours de l'enregistreur n'a plus lieu d'être.
			if (source === 'record') await deleteTakes([takeIdOf(file)]).catch(() => {})
			// Ce qu'on vient d'enregistrer est presque toujours à classer : `?classer`
			// ouvre la question tout de suite, sans l'imposer.
			await goto(source === 'record' && currentGroup ? `/perso/${created.id}?classer` : `/perso/${created.id}`)
		} catch (err) {
			addError = err instanceof Error ? err.message : 'Erreur inattendue.'
		} finally {
			sending = false
		}
	}

	// ─── Classement dans une session ───────────────────────────────────────
	let classifying = $state<Row | null>(null)

	// ─── Publication ───────────────────────────────────────────────────────
	let publishOpen = $state(false)
	let publishType = $state<PostType>('recording')
	let publishRecordingId = $state<number | null>(null)

	function openPublish(type: PostType = 'recording', recordingId: number | null = null) {
		publishType = type
		publishRecordingId = recordingId
		publishOpen = true
	}

	// `/perso?publier` ouvre le formulaire d'emblée (le tableau de bord, lui, mène à `/fil?publier`).
	onMount(() => {
		if (page.url.searchParams.has('publier') && currentGroup) openPublish()
	})

	const publishChoices = $derived(
		recordings.map((r) => ({
			id: r.id,
			title: r.title,
			published_here: r.publications.some((p) => p.group_id === currentGroup?.id),
			has_audio: r.file_path !== null
		}))
	)

	// Lecture par la barre du bas, comme les prises d'une session : elle enchaîne la liste
	// et survit à la navigation. Une vidéo seule n'a rien à y jouer.
	function trackOf(r: Row): PersonalTrack {
		return { personal: true, recordingId: r.id, title: r.title, durationS: r.duration_s }
	}
	const tracks = $derived(recordings.filter((r) => r.file_path !== null).map(trackOf))

	function playFrom(r: Row) {
		const track = trackOf(r)
		if (player.isCurrent(track)) {
			player.toggle()
			return
		}
		// Depuis ce morceau jusqu'à la fin de la liste : le ▶ d'une ligne enchaîne la suite.
		const index = tracks.findIndex((t) => t.recordingId === r.id)
		player.playAll(tracks.slice(index))
	}

	function formatDate(value: string) {
		return formatDateOnly(value, { day: 'numeric', month: 'short', year: 'numeric' })
	}
</script>

<svelte:head>
	<title>Mon espace perso</title>
</svelte:head>

<main class="page">
	<div class="page-header">
		<div>
			<h1>Mon espace perso</h1>
			<p class="lede">Visible par toi seul. Tu choisis ce que tu publies dans un groupe.</p>
		</div>
		{#if currentGroup}
			<button class="btn btn-primary" onclick={() => openPublish()}>
				<Icon name="send" /> Publier dans « {currentGroup.name} »
			</button>
		{/if}
	</div>

	<form class="form-section add" onsubmit={submitAdd}>
		<h2>Ajouter</h2>
		<div class="source-tabs" role="tablist" aria-label="Source">
			<button type="button" role="tab" aria-selected={source === 'file'} class:active={source === 'file'} onclick={() => selectSource('file')}>
				<Icon name="upload" size="0.85rem" /> Fichier
			</button>
			<button type="button" role="tab" aria-selected={source === 'record'} class:active={source === 'record'} onclick={() => selectSource('record')}>
				<Icon name="mic" size="0.85rem" /> Enregistrer
			</button>
			<button type="button" role="tab" aria-selected={source === 'youtube'} class:active={source === 'youtube'} onclick={() => selectSource('youtube')}>
				<Icon name="video" size="0.85rem" /> Vidéo YouTube
			</button>
		</div>

		{#if source === 'file'}
			<label class="form-label">
				Fichier audio
				<input
					class="form-input"
					type="file"
					accept="audio/*"
					disabled={sending}
					onchange={(e) => (file = (e.currentTarget as HTMLInputElement).files?.[0] ?? null)}
				/>
			</label>
		{:else if source === 'record'}
			<AudioRecorder disabled={sending} onchange={onRecorded} ontrimchange={(trim) => (audioTrim = trim)} onbusychange={(busy) => (recorderBusy = busy)} />
		{:else}
			<label class="form-label">
				Lien de la vidéo
				<input class="form-input" type="url" bind:value={videoUrl} placeholder="https://youtu.be/…" disabled={sending} />
			</label>
		{/if}

		{#if source !== 'youtube'}
			<fieldset class="content-choice">
				<legend class="form-label">Contenu</legend>
				<label class="check-label">
					<input type="radio" name="content" value={false} bind:group={multiPart} disabled={sending} />
					<span>D'un seul tenant</span>
				</label>
				<label class="check-label">
					<input type="radio" name="content" value={true} bind:group={multiPart} disabled={sending} />
					<span>
						À découper sur les blancs
						<span class="optional block">
							Les blancs sont repérés et chaque passage devient un enregistrement de ton espace perso.
						</span>
					</span>
				</label>
			</fieldset>
		{/if}

		<!-- Découpé, le titre devient le titre commun des passages, numéroté sur l'écran de
		     découpe ; une note n'y a pas d'équivalent, elle se donne après. -->
		<label class="form-label">
			{splitting ? 'Titre commun' : 'Titre'}
			<span class="optional">
				{#if splitting}(numéroté par passage{source === 'file' ? ' ; par défaut : le nom du fichier' : ''})
				{:else}{source === 'record' ? '' : source === 'file' ? '(par défaut : le nom du fichier)' : '(par défaut : celui de la vidéo)'}{/if}
			</span>
			<input class="form-input" type="text" bind:value={title} maxlength={splitting ? 180 : 200} disabled={sending} />
		</label>
		{#if !splitting}
			<label class="form-label">
				Note <span class="optional">(pour toi seul, même une fois publié)</span>
				<textarea class="form-input" rows="2" bind:value={notes} maxlength="2000" disabled={sending}></textarea>
			</label>
		{/if}

		{#if source === 'record'}<TrimNotice trim={audioTrim} durationS={recordedDurationS} fate={splitting ? 'split' : 'kept'} />{/if}
		{#if addError}<p class="message-error" role="alert">{addError}</p>{/if}

		<div class="add-actions">
			<button type="submit" class="btn btn-primary" disabled={sending || recorderBusy}>
				{#if sending}{source === 'youtube' ? 'Ajout…' : progress < 100 ? `Envoi… ${progress} %` : splitting ? 'Préparation…' : 'Conversion…'}{:else if splitting}Envoyer et découper{:else}Ajouter à mon espace perso{/if}
			</button>
		</div>
	</form>

	<PendingImports imports={data.imports} disabled={sending} />

	<section class="list">
		<div class="list-header">
			<h2>Mes enregistrements ({recordings.length})</h2>
			<PlayAllButton {tracks} label="Tout écouter" />
			{#if data.audioBytes > 0}
				<span class="usage" title="{data.audioBytes.toLocaleString('fr-FR')} octets">
					{formatBytes(data.audioBytes)} sur le disque
				</span>
			{/if}
		</div>
		{#if recordings.length === 0}
			<EmptyState
				icon="mic"
				title="Rien pour l'instant"
				text="Une idée, une partie travaillée seul : c'est ici qu'elle attend, sans que le groupe l'entende."
			/>
		{:else}
			<ul>
				{#each recordings as r (r.id)}
					{@const publishedHere = r.publications.some((p) => p.group_id === currentGroup?.id)}
					{@const isCurrent = player.isCurrent(trackOf(r))}
					<li class="card">
						<div class="card-lead">
						{#if r.file_path}
							<button
								class="btn btn-secondary btn-sm btn-icon"
								onclick={() => playFrom(r)}
								title={isCurrent && player.isPlaying ? 'Mettre en pause' : 'Écouter dans le mini-lecteur persistant'}
								aria-label={isCurrent && player.isPlaying ? 'Mettre en pause' : 'Écouter dans le mini-lecteur persistant'}
							><Icon name={isCurrent && player.isPlaying ? 'pause' : 'play'} /></button>
						{/if}
						<div class="card-main">
							<a href="/perso/{r.id}" class="card-title">
								{#if r.file_path}<Icon name="waveform" size="0.85rem" />{/if}
								{#if r.youtube_video_id}<Icon name="video" size="0.85rem" />{/if}
								{r.title}
							</a>
							<div class="card-meta">
								{formatDate(r.created_at)}
								{#if r.duration_s}· {formatDurationLong(r.duration_s)}{/if}
								{#if r.notes}· <span class="card-notes" title={r.notes}>{r.notes}</span>{/if}
							</div>
							{#if r.publications.length > 0}
								<div class="pubs">
									{#each r.publications as p (p.post_id)}
										<!-- La publication vit dans son groupe : le lien y bascule s'il le faut. -->
										<a class="pub-chip" href="/posts/{p.post_id}" title="Voir la publication">
											<Icon name="send" size="0.7rem" /> {p.group_name}
										</a>
									{/each}
								</div>
							{/if}
						</div>
						</div>
						{#if currentGroup}
							<div class="card-actions">
								{#if !publishedHere}
									<button class="btn btn-secondary btn-sm" onclick={() => openPublish('recording', r.id)}>Publier</button>
								{/if}
								<!-- Classer sans ouvrir chaque page : une série d'idées se range d'affilée. -->
								<button class="btn btn-ghost btn-sm" onclick={() => (classifying = r)}>Classer</button>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	{#if classifying && currentGroup}
		<ClassifyDialog
			recording={classifying}
			groupName={currentGroup.name}
			onclose={() => (classifying = null)}
			onclassified={(recordingId) => goto(`/recording/${recordingId}`)}
		/>
	{/if}

	{#if publishOpen && currentGroup}
		<PublishDialog
			groupName={currentGroup.name}
			recordings={publishChoices}
			initialType={publishType}
			initialRecordingId={publishRecordingId}
			onClose={() => (publishOpen = false)}
			onPublished={(postId) => { publishOpen = false; goto(`/posts/${postId}`) }}
		/>
	{/if}
</main>

<style>
	h1 { font-size: var(--text-xl); margin: 0 0 0.2rem; }
	.lede { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.list-header { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
	.usage { font-size: var(--text-sm); color: var(--color-text-secondary); }
	h2 { font-size: var(--text-sm); font-weight: 700; text-transform: uppercase; color: var(--color-text-secondary); margin: 0; }

	.source-tabs { display: flex; flex-wrap: wrap; gap: 0.4rem; }
	.source-tabs button {
		display: inline-flex; align-items: center; gap: 0.35rem;
		padding: 0.35rem 0.75rem; border: 1px solid var(--color-border-input); border-radius: var(--radius-pill);
		background: var(--color-bg); color: inherit; font: inherit; font-size: var(--text-sm); cursor: pointer;
	}
	.source-tabs button.active { border-color: var(--color-primary); background: var(--color-bg-muted); font-weight: 600; }

	.optional { font-weight: 400; color: var(--color-text-muted); }
	.optional.block { display: block; font-size: var(--text-xs); margin-top: 0.15rem; }

	.content-choice { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.4rem; }
	.content-choice legend { padding: 0; margin-bottom: 0.25rem; }
	.check-label { display: flex; align-items: flex-start; gap: 0.5rem; font-size: var(--text-sm); cursor: pointer; }
	.check-label input { margin-top: 0.15rem; }
	textarea { resize: vertical; }
	.add-actions { display: flex; justify-content: flex-end; }

	.list { margin-top: var(--space-8); }
	.list ul { list-style: none; padding: 0; margin: 0.75rem 0 0; display: flex; flex-direction: column; gap: 0.5rem; }
	.card {
		display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
		border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); padding: 0.7rem 0.9rem;
	}
	.card-lead { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
	.card-main { min-width: 0; display: flex; flex-direction: column; gap: 0.2rem; }
	.card-title { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 600; color: inherit; text-decoration: none; }
	.card-title:hover { color: var(--color-accent); }
	.card-meta { font-size: var(--text-xs); color: var(--color-text-muted); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.pubs { display: flex; flex-wrap: wrap; gap: 0.3rem; }
	.card-actions { display: flex; gap: 0.35rem; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }

	.pub-chip {
		display: inline-flex; align-items: center; gap: 0.25rem; font-size: var(--text-xs);
		padding: 0.1rem 0.5rem; border-radius: var(--radius-pill); background: var(--color-green-light);
		color: var(--color-success-text); text-decoration: none;
	}

	@media (max-width: 640px) {
		.card { flex-direction: column; align-items: stretch; }
	}
</style>
