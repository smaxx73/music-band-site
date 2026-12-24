<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { onMount, untrack } from 'svelte'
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
	import Cassette from '$lib/components/Cassette.svelte'
	import Menu from '$lib/components/Menu.svelte'
	import PersonalSleeve from '$lib/components/PersonalSleeve.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import TrackRow from '$lib/components/TrackRow.svelte'
	import { formatTimecode } from '$lib/youtube'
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

	// Le formulaire ne s'ouvre qu'à la demande : on vient ici réécouter ses bandes bien plus
	// souvent qu'en ajouter, et il les repoussait sous l'écran. Espace vide, il est ouvert.
	// `/perso?ajouter` : l'entrée du menu Ajouter, sans groupe actif.
	let adding = $state(untrack(() => data.recordings.length === 0) || page.url.searchParams.has('ajouter'))
	let menuFor = $state<number | null>(null)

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

	/** Depuis cet enregistrement jusqu'à la fin de la liste : le ▶ d'une ligne enchaîne la suite. */
	const from = (r: Row) => tracks.slice(tracks.findIndex((t) => t.recordingId === r.id))
	const current = $derived(tracks.find((t) => player.isCurrent(t)) ?? null)
	const totalS = $derived(recordings.reduce((n, r) => n + (r.duration_s ?? 0), 0))
	const facts = $derived([
		`${recordings.length} enregistrement${recordings.length > 1 ? 's' : ''}`,
		totalS > 0 ? formatDurationLong(totalS) : null,
		data.audioBytes > 0 ? formatBytes(data.audioBytes) : null
	].filter(Boolean).join(' · '))

	function formatDate(value: string) {
		return formatDateOnly(value, { day: 'numeric', month: 'short', year: 'numeric' })
	}
</script>

<svelte:head>
	<title>Mon espace perso</title>
</svelte:head>

<main class="page page-wide">
	<PersonalSleeve kicker="Visible par toi seul" title="Mon espace perso" seed={3} label={current?.title ?? ''} playing={!!current && player.isPlaying}>
		{#snippet meta()}
			<span class="lede">Tes idées, tes essais. Tu choisis ce que tu publies dans un groupe.</span>
			<span>{facts}</span>
		{/snippet}
		{#snippet actions()}
			<PlayAllButton full {tracks} label="Tout écouter" />
			<button type="button" class="sleeve-btn" aria-expanded={adding} aria-controls="ajouter" disabled={sending || recorderBusy} onclick={() => (adding = !adding)}>
				<Icon name={adding ? 'close' : 'plus'} size="0.95rem" /> {adding ? 'Fermer' : 'Ajouter'}
			</button>
			{#if currentGroup}
				<button type="button" class="sleeve-btn" onclick={() => openPublish()}><Icon name="send" size="0.9rem" /> Publier dans {currentGroup.name}</button>
			{/if}
		{/snippet}
	</PersonalSleeve>

	{#if adding}
	<form class="form-section add reveal" id="ajouter" onsubmit={submitAdd}>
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
	{/if}

	<PendingImports imports={data.imports} disabled={sending} />

	<section class="list">
		{#if recordings.length === 0}
			<EmptyState
				icon="mic"
				title="Rien pour l'instant"
				text="Une idée, une partie travaillée seul : c'est ici qu'elle attend, sans que le groupe l'entende."
			/>
		{:else}
			{#each recordings as r (r.id)}
				{@const publishedHere = r.publications.some((p) => p.group_id === currentGroup?.id)}
				{@const track = trackOf(r)}
				<TrackRow current={player.isCurrent(track)}>
					{#snippet lead()}<span class="tape" data-visual="perso-{r.id}"><Cassette seed={r.id} playing={player.isCurrent(track) && player.isPlaying} /></span>{/snippet}
					{#snippet title()}
						{#if r.youtube_video_id}<Icon name="video" size="0.85rem" label="Vidéo" />{/if}
						<a class="row-link" href="/perso/{r.id}">{r.title}</a>
					{/snippet}
					{#snippet meta()}{#if r.duration_s}<span class="narrow">{formatTimecode(r.duration_s)}{' · '}</span>{/if}{formatDate(r.created_at)}{#if r.notes}{' · '}<span title={r.notes}>{r.notes}</span>{/if}{/snippet}
					{#snippet tags()}
						{#each r.publications as p (p.post_id)}
							<!-- La publication vit dans son groupe : le lien y bascule s'il le faut. -->
							<a class="pub-chip" href="/posts/{p.post_id}" title="Voir la publication"><Icon name="send" size="0.7rem" /> {p.group_name}</a>
						{/each}
					{/snippet}
					{#snippet actions()}
						{#if currentGroup}
							<span class="wide">
								{#if !publishedHere}
									<button class="btn btn-ghost btn-sm" onclick={() => openPublish('recording', r.id)}>Publier</button>
								{/if}
								<!-- Classer sans ouvrir chaque page : une série d'idées se range d'affilée. -->
								<button class="btn btn-ghost btn-sm" onclick={() => (classifying = r)}>Classer</button>
							</span>
							<span class="narrow">
								<Menu bind:open={() => menuFor === r.id, (open) => (menuFor = open ? r.id : null)}>
									{#snippet trigger(menu)}
										<button {...menu} type="button" class="btn btn-ghost btn-icon" aria-label="Actions sur {r.title}"><Icon name="more" /></button>
									{/snippet}
									{#if !publishedHere}
										<button type="button" class="menu-item" role="menuitem" onclick={() => { menuFor = null; openPublish('recording', r.id) }}><Icon name="send" /> Publier dans {currentGroup.name}</button>
									{/if}
									<button type="button" class="menu-item" role="menuitem" onclick={() => { menuFor = null; classifying = r }}><Icon name="calendar" /> Classer dans une session</button>
								</Menu>
							</span>
						{/if}
						{#if r.file_path}<PlayAllButton quiet tracks={from(r)} follow={[track]} label="Écouter {r.title}, puis la suite" />{/if}
					{/snippet}
					{#snippet aside()}{#if r.duration_s}<span class="wide">{formatTimecode(r.duration_s)}</span>{/if}{/snippet}
				</TrackRow>
			{/each}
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
	.lede { display: block; margin-bottom: .25rem; font-size: var(--text-sm); }
	.add { max-width: 45rem; margin-top: 1.25rem; }
	h2 { font-size: var(--text-lg); margin: 0; }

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

	.list { margin-top: 1.25rem; }
	.tape { display: block; width: 58px; }
	.wide { display: flex; }
	.narrow { display: none; }

	.pub-chip {
		display: inline-flex; align-items: center; gap: 0.25rem; font-size: var(--text-xs);
		padding: 0.1rem 0.5rem; border-radius: var(--radius-pill); background: var(--color-green-light);
		color: var(--color-success-text); text-decoration: none;
	}

	@media (max-width: 640px) {
		.wide { display: none; }
		.narrow { display: inline-flex; white-space: pre; }
		.tape { width: 50px; }
	}
</style>
