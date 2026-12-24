<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { formatDateOnly } from '$lib/date'
	import type { CoverSong } from '$lib/songs'
	import PlaylistQueue from '$lib/components/PlaylistQueue.svelte'
	import SongDetails from '$lib/components/SongDetails.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import PlaylistSleeve from '$lib/components/PlaylistSleeve.svelte'
	import PlaylistTrackRow from '$lib/components/PlaylistTrackRow.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import { canDeleteGroupContent, formatDurationLong } from '$lib/types'
	import { afterNavigate, goto } from '$app/navigation'

	let { data }: { data: PageData } = $props()

	type Item = {
		id: number; position: number; note: string | null
		recording_id: number; take: number; duration_s: number | null
		completeness_manual?: import('$lib/completeness').Completeness | null
		completeness_auto?: import('$lib/completeness').Completeness | null
		recording_status: string | null; file_path: string
		song_id: number; song_title: string; song_status: string | null; song_composer: string | null
		cover_version: number | null
		song_lyrics: string | null; song_music_notes: string | null
		session_id: number; session_date: string; session_location: string | null
	}
	type Playlist = {
		id: number; name: string; description: string | null
		created_by: string; created_by_user_id: number | null
		created_at: string; updated_at: string | null
	}
	type AvailableRecording = {
		recording_id: number; take: number; duration_s: number | null
		completeness_manual?: import('$lib/completeness').Completeness | null
		completeness_auto?: import('$lib/completeness').Completeness | null
		recording_status: string | null; file_path: string
		song_id: number; song_title: string; song_status: string | null; song_composer: string | null
		cover_version: number | null
		song_lyrics: string | null; song_music_notes: string | null
		session_id: number; session_date: string; session_location: string | null
		in_playlist: boolean
	}

	const playlist = $derived(data.playlist as unknown as Playlist)
	const canDelete = $derived(
		canDeleteGroupContent(data.user, data.user?.current_group_id, playlist.created_by_user_id)
	)
	// $derived inscriptibles : ajouts, retraits et déplacements se voient tout de suite, et
	// un rechargement des données les remplace.
	let items = $derived(data.items as unknown as Item[])
	let availableRecordings = $derived(data.availableRecordings as unknown as AvailableRecording[])

	// La vue par défaut se lit et s'écoute ; réordonner, retirer et ajouter des prises
	// se fait en mode édition, pour qu'un geste de lecture ne déplace rien par mégarde.
	let editMode = $state(false)

	// La lecture passe par le mini-lecteur, comme pour une session : il enchaîne la
	// playlist depuis la piste choisie, et survit à la navigation.
	const tracks = $derived<RecordingTrack[]>(items.map((item) => ({
		recordingId: item.recording_id,
		songId: item.song_id,
		songTitle: item.song_title,
		take: item.take,
		sessionDate: item.session_date,
		durationS: item.duration_s,
		coverVersion: item.cover_version
	})))
	const currentIdx = $derived(items.findIndex((item) => player.isRecording(item.recording_id)))
	const currentItem = $derived(currentIdx >= 0 ? items[currentIdx] : null)

	const nowPlaying = $derived(currentItem ? `${currentItem.song_title} · prise ${currentItem.take}` : '')

	// Les morceaux de la playlist, chacun une fois : la mosaïque et les paroles.
	const songs = $derived(items.filter((item, i) => items.findIndex((other) => other.song_id === item.song_id) === i))
	const covers = $derived<CoverSong[]>(songs.map((s) => ({ id: s.song_id, title: s.song_title, cover_version: s.cover_version })))
	const songsWithText = $derived(songs.filter((s) => s.song_lyrics || s.song_music_notes))

	let tab = $state<'Pistes' | 'Paroles' | 'Infos'>('Pistes')
	let displayedId: number | undefined
	afterNavigate(() => {
		if (displayedId === playlist.id) return
		displayedId = playlist.id
		tab = 'Pistes'
		editMode = false
	})

	function playFrom(idx: number) {
		if (idx === currentIdx) player.toggle()
		else player.playAll(tracks.slice(idx))
	}

	function formatDate(d: string | Date) {
		return formatDateOnly(d, {
			day: 'numeric', month: 'short', year: 'numeric'
		})
	}

	let saveError = $state<string | null>(null)
	let showAddModal = $state(false)
	let addQuery = $state('')
	let addingRecordingId = $state<number | null>(null)
	let addError = $state<string | null>(null)
	const selectableRecordings = $derived(availableRecordings.filter((recording) => {
		if (recording.in_playlist) return false
		const query = addQuery.trim().toLocaleLowerCase('fr-FR')
		return !query || `${recording.song_title} ${recording.session_date} ${recording.take}`
			.toLocaleLowerCase('fr-FR').includes(query)
	}))

	function openAddModal() {
		showAddModal = true
		addQuery = ''
		addError = null
	}

	async function addRecording(recording: AvailableRecording) {
		addingRecordingId = recording.recording_id
		addError = null
		try {
			const res = await fetch(`/api/playlists/${playlist.id}/items`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ recording_id: recording.recording_id })
			})
			const body = await res.json().catch(() => ({})) as { id?: number; position?: number; note?: string | null; code?: string; error?: string }
			if (body.code === 'already_added') {
				availableRecordings = availableRecordings.map((candidate) => candidate.recording_id === recording.recording_id
					? { ...candidate, in_playlist: true }
					: candidate)
				return
			}
			if (!res.ok || body.id === undefined || body.position === undefined) {
				addError = body.error ?? 'Impossible d’ajouter la prise.'
				return
			}
			items = [...items, {
				id: body.id,
				position: body.position,
				note: body.note ?? null,
				recording_id: recording.recording_id,
				take: recording.take,
				duration_s: recording.duration_s,
				recording_status: recording.recording_status,
				completeness_auto: recording.completeness_auto, completeness_manual: recording.completeness_manual,
				file_path: recording.file_path,
				song_id: recording.song_id,
				song_title: recording.song_title,
				song_status: recording.song_status,
				song_composer: recording.song_composer,
				cover_version: recording.cover_version,
				song_lyrics: recording.song_lyrics,
				song_music_notes: recording.song_music_notes,
				session_id: recording.session_id,
				session_date: recording.session_date,
				session_location: recording.session_location
			}]
			availableRecordings = availableRecordings.map((candidate) => candidate.recording_id === recording.recording_id
				? { ...candidate, in_playlist: true }
				: candidate)
		} catch {
			addError = 'Erreur réseau.'
		} finally {
			addingRecordingId = null
		}
	}

	async function reorderItems(fromIdx: number, toIdx: number) {
		const newItems = [...items]
		const [moved] = newItems.splice(fromIdx, 1)
		newItems.splice(toIdx, 0, moved)

		items = newItems
		await savePositions()
	}

	async function savePositions() {
		saveError = null
		const payload = items.map((item, i) => ({ id: item.id, position: i + 1 }))
		const res = await fetch(`/api/playlists/${playlist.id}/items`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		})
		if (!res.ok) {
			const data = await res.json().catch(() => ({}))
			saveError = (data as { error?: string }).error ?? `Erreur ${res.status}`
		}
	}

	// Retirer une prise se rattrape en la rajoutant, sauf la note qu'on lui avait mise
	// dans cette playlist : seule celle-là demande confirmation.
	let pendingRemove = $state<(typeof items)[number] | null>(null)

	function requestRemove(itemId: number) {
		const item = items.find((i) => i.id === itemId)
		if (!item) return
		if (item.note) pendingRemove = item
		else void removeItem(itemId)
	}

	async function removeItem(itemId: number) {
		pendingRemove = null
		saveError = null
		try {
			const res = await fetch(`/api/playlists/${playlist.id}/items/${itemId}`, { method: 'DELETE' })
			if (!res.ok) {
				const data = await res.json().catch(() => ({}))
				saveError = (data as { error?: string }).error ?? `Erreur ${res.status}`
				return
			}
		} catch {
			saveError = 'Erreur réseau : la prise n’a pas été retirée.'
			return
		}
		items = items.filter((i) => i.id !== itemId)
		if (items.length === 0) editMode = false
	}

	// ─── Suppression ───────────────────────────────────────────────────────
	let confirmDeleteOpen = $state(false)
	let deleting = $state(false)
	let deleteError = $state<string | null>(null)

	const deleteMessage = $derived.by(() => {
		const notes = items.filter((i) => i.note).length
		const kept = items.length > 0
			? ` Ses ${items.length} prise${items.length > 1 ? 's' : ''} restent dans leurs sessions ; seuls l'ordre${notes > 0 ? ` et ${notes > 1 ? `les ${notes} notes` : 'la note'} de playlist` : ''} sont perdus.`
			: ''
		return `La playlist « ${playlist.name} » sera définitivement supprimée.${kept}`
	})

	async function deletePlaylist() {
		deleting = true
		deleteError = null
		try {
			const res = await fetch(`/api/playlists/${playlist.id}`, { method: 'DELETE' })
			if (!res.ok) {
				const body = await res.json().catch(() => ({}))
				deleteError = (body as { error?: string }).error ?? `Erreur ${res.status}`
				return
			}
			await goto('/playlists')
		} catch {
			deleteError = 'Erreur réseau : la playlist n’a pas été supprimée.'
		} finally {
			deleting = false
			confirmDeleteOpen = false
		}
	}

	// Une setlist depuis cette playlist : une prise de moins, ou un morceau de moins, ne se
	// devine pas à l'arrivée — la confirmation dit ce que la setlist contiendra.
	let confirmSetlistOpen = $state(false)
	let creatingSetlist = $state(false)
	let setlistError = $state<string | null>(null)

	const programmableItems = $derived(items.filter((i) => i.song_status !== 'abandonne'))
	const setlistSongCount = $derived(new Set(programmableItems.map((i) => i.song_id)).size)

	const setlistMessage = $derived.by(() => {
		const n = setlistSongCount
		const merged = programmableItems.length > n ? ' Plusieurs prises d’un même morceau n’en font qu’un.' : ''
		const skipped = programmableItems.length < items.length ? ' Les morceaux abandonnés ne sont pas repris.' : ''
		return `Une setlist « ${playlist.name} » de ${n} morceau${n > 1 ? 'x' : ''} sera créée, dans l’ordre de la playlist.${merged}${skipped} La playlist reste telle quelle.`
	})

	async function createSetlist() {
		creatingSetlist = true
		setlistError = null
		try {
			const res = await fetch('/api/setlists', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: playlist.name, description: playlist.description, playlist_id: playlist.id })
			})
			const body = await res.json().catch(() => ({}))
			if (!res.ok) {
				setlistError = (body as { error?: string }).error ?? `Erreur ${res.status}`
				return
			}
			await goto(`/setlists/${(body as { id: number }).id}`)
		} catch {
			setlistError = 'Erreur réseau : la setlist n’a pas été créée.'
		} finally {
			creatingSetlist = false
			confirmSetlistOpen = false
		}
	}

	const totalDurationS = $derived(items.reduce((n, i) => n + (i.duration_s ?? 0), 0))
	const facts = $derived([
		`${items.length} prise${items.length > 1 ? 's' : ''}`,
		totalDurationS > 0 ? formatDurationLong(totalDurationS) : null
	].filter(Boolean).join(' · '))
	const longDate = (d: string) => formatDateOnly(d, { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<svelte:head>
	<title>{playlist.name}</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/playlists">Playlists</a> / <span>{playlist.name}</span>
	</nav>

	<PlaylistSleeve id={playlist.id} name={playlist.name} description={playlist.description} {facts} songs={covers}>
		{#snippet actions()}
			{#if items.length > 0}
				<PlayAllButton full {tracks} label="Écouter la playlist" />
				<span class="sleeve-now">{nowPlaying}</span>
				{#if !editMode && setlistSongCount > 0}
					<button
						class="btn btn-ghost mh-secondary"
						title="Créer une setlist depuis cette playlist"
						onclick={() => (confirmSetlistOpen = true)}
					>
						<Icon name="list" size="0.9rem" />
						<span class="mh-label">Créer une setlist</span>
					</button>
				{/if}
				<button
					class="btn btn-ghost mh-secondary"
					title={editMode ? 'Terminer' : "Modifier l'ordre, retirer des prises"}
					aria-pressed={editMode}
					onclick={() => { editMode = !editMode; tab = 'Pistes' }}
				>
					<Icon name={editMode ? 'check' : 'pencil'} size="0.9rem" />
					<span class="mh-label">{editMode ? 'Terminer' : 'Modifier'}</span>
				</button>
			{/if}
		{/snippet}
	</PlaylistSleeve>

	{#if setlistError}<p class="message-error">{setlistError}</p>{/if}

	{#if !editMode && items.length > 0}
		<PageTabs label="Rubriques de la playlist" bind:value={tab} tabs={[
			{ name: 'Pistes', count: items.length },
			{ name: 'Paroles', dot: currentItem && (currentItem.song_lyrics || currentItem.song_music_notes) ? 'Le morceau en cours a des paroles ou des accords' : null },
			{ name: 'Infos' }
		]} />
	{/if}

	{#if items.length === 0}
		<EmptyState
			icon="playlist"
			title="Cette playlist est vide"
			text="Cherche des prises par morceau ou par date, ou ajoute-les depuis une session ou un morceau."
		>
			<button class="btn btn-primary" onclick={openAddModal}><Icon name="plus" /> Ajouter des prises</button>
		</EmptyState>
	{:else if editMode}
		<!-- Mode édition : glisser pour réordonner, × pour retirer. Toucher une piste la
		     lance quand même — on réécoute souvent pour décider de l'ordre. -->
		<div class="edit-bar">
			<p class="edit-hint">Change l'ordre en glissant une prise, ou avec les flèches.</p>
			<button class="btn btn-primary btn-sm" onclick={() => (editMode = false)}><Icon name="check" /> Terminer</button>
		</div>
		<PlaylistQueue
			{items}
			currentIndex={currentIdx}
			error={saveError}
			onSelect={playFrom}
			onReorder={reorderItems}
			onRemove={requestRemove}
		/>
		{@render addRow()}
	{:else if tab === 'Paroles'}
		<!-- Dans l'ordre de la playlist, le morceau qu'on écoute déplié : on répète dessus. -->
		{#each songsWithText as item (item.song_id)}
			{@const playing = item.song_id === currentItem?.song_id}
			<section class="lyrics" class:playing>
				<h2><a href="/songs/{item.song_id}">{item.song_title}</a>{#if playing}<span class="playing-label">En cours</span>{/if}</h2>
				<SongDetails lyrics={item.song_lyrics} musicNotes={item.song_music_notes} compact open={playing} />
			</section>
		{:else}
			<p class="empty">Aucun morceau de cette playlist n'a de paroles ni d'accords sur sa fiche.</p>
		{/each}
	{:else if tab === 'Infos'}
		{#if playlist.description}<p class="description">{playlist.description}</p>{/if}
		<dl class="facts-list">
			<dt>Créée par</dt><dd>{playlist.created_by}</dd>
			<dt>Créée le</dt><dd>{longDate(playlist.created_at)}</dd>
			{#if playlist.updated_at}<dt>Modifiée le</dt><dd>{longDate(playlist.updated_at)}</dd>{/if}
			<dt>Contenu</dt><dd>{items.length} prise{items.length > 1 ? 's' : ''} de {songs.length} morceau{songs.length > 1 ? 'x' : ''}</dd>
			{#if totalDurationS > 0}<dt>Durée</dt><dd>{formatDurationLong(totalDurationS)}</dd>{/if}
		</dl>
	{:else}
		<div class="tracklist">
			{#each items as item, i (item.id)}
				<PlaylistTrackRow {item} position={i + 1} track={tracks[i]} following={tracks.slice(i)} />
			{/each}
		</div>
		{@render addRow()}
	{/if}

	{#snippet addRow()}
		<button type="button" class="list-add-row" onclick={openAddModal}>
			<span class="list-add-slot"><Icon name="plus" /></span> Ajouter des prises à cette playlist
		</button>
	{/snippet}

	{#if showAddModal}
		<Modal title="Ajouter des prises" onClose={() => (showAddModal = false)}>
			<div class="add-modal-content">
				<p class="modal-hint">Seules les prises avec une piste audio peuvent être lues dans une playlist.</p>
				<input class="recording-search" bind:value={addQuery} placeholder="Rechercher un morceau ou une date…" />
				{#if addError}<p class="modal-error" role="alert">{addError}</p>{/if}
				{#if selectableRecordings.length === 0}
					<p class="modal-hint">{availableRecordings.some((recording) => !recording.in_playlist) ? 'Aucune prise ne correspond à cette recherche.' : 'Toutes les prises audio sont déjà dans cette playlist.'}</p>
				{:else}
					<ul class="recording-options">
						{#each selectableRecordings as recording (recording.recording_id)}
							<li>
								<button onclick={() => addRecording(recording)} disabled={addingRecordingId !== null}>
									<span><strong>{recording.song_title}</strong> · prise #{recording.take}</span>
									<span class="recording-option-meta">{formatDate(recording.session_date)}{#if addingRecordingId === recording.recording_id} · Ajout…{/if}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</Modal>
	{/if}
	<!-- Comme pour une prise, la suppression ne se propose qu'en édition : un geste
	     d'écoute ne doit pas tomber dessus. Une playlist vide n'a pas de mode édition. -->
	{#if canDelete && (editMode || items.length === 0)}
		<div class="danger-row">
			<button class="btn btn-danger btn-sm" disabled={deleting} onclick={() => (confirmDeleteOpen = true)}>
				{deleting ? 'Suppression…' : 'Supprimer la playlist'}
			</button>
		</div>
		{#if deleteError}<p class="message-error">{deleteError}</p>{/if}
	{/if}

	<ConfirmDialog
		open={confirmDeleteOpen}
		level="danger"
		title="Supprimer cette playlist ?"
		message={deleteMessage}
		confirmLabel="Supprimer la playlist"
		busy={deleting}
		onConfirm={deletePlaylist}
		onCancel={() => (confirmDeleteOpen = false)}
	/>

	<ConfirmDialog
		open={confirmSetlistOpen}
		level="info"
		title="Créer une setlist ?"
		message={setlistMessage}
		confirmLabel="Créer la setlist"
		busy={creatingSetlist}
		onConfirm={createSetlist}
		onCancel={() => (confirmSetlistOpen = false)}
	/>

	<ConfirmDialog
		open={pendingRemove !== null}
		level="warning"
		title="Retirer cette prise ?"
		message={pendingRemove
			? `« ${pendingRemove.song_title} », prise ${pendingRemove.take}, quitte la playlist avec sa note : « ${pendingRemove.note} ». La prise elle-même reste dans sa session.`
			: ''}
		confirmLabel="Retirer la prise"
		onConfirm={() => { if (pendingRemove) removeItem(pendingRemove.id) }}
		onCancel={() => (pendingRemove = null)}
	/>
</main>

<style>
	.lyrics { padding: .5rem 0; border-bottom: 1px solid var(--color-border-light); }
	.lyrics h2 { display: flex; align-items: center; gap: .6rem; margin: .4rem 0 0; font-size: var(--text-lg); }
	.lyrics h2 a { color: inherit; text-decoration: none; }
	.lyrics h2 a:hover, .playing h2 a { color: var(--color-accent-dark); }
	.playing-label {
		padding: .1rem .5rem; border-radius: var(--radius-pill); background: var(--color-accent-light);
		color: var(--color-accent-dark); font-size: var(--text-xs);
	}
	.description { white-space: pre-wrap; overflow-wrap: anywhere; }

	.edit-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		margin: 1.1rem 0 0.75rem;
	}

	.danger-row { display: flex; justify-content: flex-end; margin-top: 1.5rem; }
	.edit-hint { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }

	.add-modal-content { padding: 0.9rem 1.25rem 1.25rem; }
	.modal-hint, .modal-error { font-size: var(--text-sm); margin: 0 0 0.75rem; }
	.modal-hint { color: var(--color-text-muted); }
	.modal-error { color: var(--color-error); }
	.recording-search { box-sizing: border-box; width: 100%; margin-bottom: 0.5rem; }
	.recording-options { list-style: none; padding: 0; margin: 0; max-height: min(55vh, 25rem); overflow-y: auto; }
	.recording-options button { width: 100%; padding: 0.7rem 0.15rem; border: 0; border-top: 1px solid var(--color-border-light); background: transparent; color: inherit; text-align: left; font: inherit; cursor: pointer; display: flex; justify-content: space-between; gap: 1rem; }
	.recording-options button:hover:not(:disabled) { color: var(--color-accent-dark); }
	.recording-options button:disabled { cursor: wait; opacity: var(--disabled-opacity); }
	.recording-option-meta { color: var(--color-text-muted); font-size: var(--text-xs); white-space: nowrap; }

	/* ─── Responsive ───────────────────── */
	@media (max-width: 640px) {

		.recording-options button { align-items: flex-start; flex-direction: column; gap: 0.2rem; }
	}
</style>
