<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { tick, untrack } from 'svelte'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { formatDateOnly } from '$lib/date'
	import {
		canDeleteGroupContent,
		formatSetlistDuration,
		setlistDuration,
		type SetlistProgramItem,
		type SongStatus
	} from '$lib/types'
	import SetlistProgram from '$lib/components/SetlistProgram.svelte'
	import SetlistSleeve from '$lib/components/SetlistSleeve.svelte'
	import SetlistSongs from '$lib/components/SetlistSongs.svelte'
	import BannerPhotoAdd from '$lib/components/BannerPhotoAdd.svelte'
	import BannerPhotoField from '$lib/components/BannerPhotoField.svelte'
	import { SESSION_PHOTO_VEIL, setlistPhotoUrl } from '$lib/session-photo'
	import CommentsPanel from '$lib/components/CommentsPanel.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import type { MentionMember } from '$lib/components/MentionTextarea.svelte'
	import type { CommentWithReactions } from '$lib/types'

	let { data }: { data: PageData } = $props()

	type Setlist = {
		id: number
		name: string
		description: string | null
		created_by: string
		created_by_user_id: number | null
		created_at: string
		updated_at: string | null
		photo_version: number | null
		photo_veil: number | null
	}
	type AvailableSong = import('$lib/tempo').SongTempo & {
		id: number
		title: string
		composer: string | null
		key: string | null
		status: SongStatus
		reference_duration_s: number | null
		cover_version: number | null
		in_setlist: boolean
	}

	const setlist = $derived(data.setlist as unknown as Setlist)
	let items = $state(untrack(() => data.items as unknown as SetlistProgramItem[]))
	let availableSongs = $state(untrack(() => data.availableSongs as unknown as AvailableSong[]))
	// Hors édition, la page suit les données rechargées ; en édition, le brouillon prime.
	$effect(() => {
		const freshItems = data.items as unknown as SetlistProgramItem[]
		const freshSongs = data.availableSongs as unknown as AvailableSong[]
		if (untrack(() => editing)) return
		items = freshItems
		availableSongs = freshSongs
	})
	const groupName = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id)?.name ?? null)

	let tab = $state<'Programme' | 'Commentaires' | 'Infos'>('Programme')

	// Dérivé, pas figé : une notification cliquée sur la page déjà ouverte recharge les
	// données, et le commentaire qu'elle annonce doit y paraître.
	let comments = $derived(data.comments as unknown as CommentWithReactions[])
	const groupMembers = $derived(data.groupMembers as unknown as MentionMember[])

	// Le total est la somme des durées de référence connues : celles qui manquent sont
	// comptées à part, et le « ≈ » du libellé dit que le total est un plancher.
	const total = $derived(setlistDuration(items))

	const canDelete = $derived(
		canDeleteGroupContent(
			data.user,
			data.user?.current_group_id,
			setlist.created_by_user_id
		)
	)

	let saveError = $state<string | null>(null)
	let busy = $state(false)

	// ─── Nom et description ────────────────────────────────────────────────
	let editing = $state(false)
	let nameDraft = $state('')
	let descDraft = $state('')
	let savingInfo = $state(false)
	let infoError = $state<string | null>(null)
	// Le programme est un brouillon pendant l'édition : retirer ou déplacer un morceau ne
	// touche la base qu'au clic sur « Enregistrer ».
	let itemsBeforeEdit = $state<SetlistProgramItem[]>([])
	let songsBeforeEdit = $state<AvailableSong[]>([])
	let removedItemIds = $state<number[]>([])
	let pendingSongIds = $state<number[]>([])
	let confirmCancelOpen = $state(false)
	let confirmDeleteOpen = $state(false)

	// ─── Photo ─────────────────────────────────────────────────────────────
	const photoEndpoint = $derived(`/api/setlists/${setlist.id}/photo`)
	const savedPhotoUrl = $derived(setlist.photo_version !== null ? setlistPhotoUrl(setlist.id, setlist.photo_version) : null)
	const savedVeil = $derived(setlist.photo_veil ?? SESSION_PHOTO_VEIL.default)
	let photoFile = $state<File | null>(null)
	let photoRemoved = $state(false)
	let veilDraft = $state<number>(SESSION_PHOTO_VEIL.default)
	let photoAddError = $state<string | null>(null)

	// Aperçu d'une photo choisie mais pas encore envoyée.
	let pendingPhotoUrl = $state<string | null>(null)
	$effect(() => {
		if (!photoFile) return
		const url = URL.createObjectURL(photoFile)
		pendingPhotoUrl = url
		return () => {
			URL.revokeObjectURL(url)
			pendingPhotoUrl = null
		}
	})

	function resetPhotoDraft() {
		photoFile = null
		photoRemoved = false
		veilDraft = savedVeil
	}

	async function savePhoto(): Promise<boolean> {
		let init: RequestInit | null = null
		if (photoFile) {
			const body = new FormData()
			body.append('photo', photoFile)
			body.append('veil', String(veilDraft))
			init = { method: 'POST', body }
		} else if (photoRemoved && savedPhotoUrl) {
			init = { method: 'DELETE' }
		} else if (savedPhotoUrl && veilDraft !== savedVeil) {
			init = {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ veil: veilDraft })
			}
		}
		if (!init) return true
		const res = await fetch(photoEndpoint, init)
		if (!res.ok) {
			infoError = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Erreur ${res.status}.`
			return false
		}
		// Relue tout de suite : si la suite échoue, l'aperçu montre ce qui est en base, et un
		// second « Enregistrer » ne renvoie pas le fichier.
		await invalidateAll()
		photoFile = null
		photoRemoved = false
		return true
	}

	function startEdit() {
		nameDraft = setlist.name
		descDraft = setlist.description ?? ''
		infoError = null
		saveError = null
		itemsBeforeEdit = [...items]
		songsBeforeEdit = [...availableSongs]
		removedItemIds = []
		pendingSongIds = []
		resetPhotoDraft()
		photoAddError = null
		editing = true
	}

	function cancelEdit() {
		confirmCancelOpen = true
	}

	function discardEdit() {
		items = itemsBeforeEdit
		availableSongs = songsBeforeEdit
		removedItemIds = []
		pendingSongIds = []
		resetPhotoDraft()
		infoError = null
		saveError = null
		editing = false
		confirmCancelOpen = false
	}

	async function saveInfo(event: SubmitEvent) {
		event.preventDefault()
		if (!nameDraft.trim()) { infoError = 'Le nom est obligatoire.'; return }
		savingInfo = true
		infoError = null
		try {
			if (!await savePhoto()) return
			const res = await fetch(`/api/setlists/${setlist.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: nameDraft.trim(), description: descDraft.trim() || null })
			})
			const json = await res.json().catch(() => ({}))
			if (!res.ok) { infoError = json.error ?? 'Erreur.'; return }
			busy = true
			if (!await saveProgram()) return
			editing = false
			await invalidateAll()
		} catch {
			infoError = 'Erreur réseau.'
		} finally {
			busy = false
			savingInfo = false
		}
	}

	// ─── Programme ─────────────────────────────────────────────────────────
	async function savePositions(): Promise<boolean> {
		if (!editing) return false
		saveError = null
		const payload = items.map((item, i) => ({ id: item.id, position: i + 1 }))
		const res = await fetch(`/api/setlists/${setlist.id}/items`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		})
		if (!res.ok) {
			const body = await res.json().catch(() => ({}))
			saveError = (body as { error?: string }).error ?? `Erreur ${res.status}`
			return false
		}
		return true
	}

	async function saveProgram(): Promise<boolean> {
		for (const itemId of removedItemIds) {
			const res = await fetch(`/api/setlists/${setlist.id}/items/${itemId}`, { method: 'DELETE' })
			if (!res.ok) {
				const body = await res.json().catch(() => ({}))
				saveError = (body as { error?: string }).error ?? `Erreur ${res.status}`
				return false
			}
			// En cas d'échec plus loin, une nouvelle tentative ne doit pas supprimer à
			// nouveau cet item déjà confirmé. Le brouillon annulable suit donc aussi cet état.
			const removed = itemsBeforeEdit.find((item) => item.id === itemId)
			removedItemIds = removedItemIds.filter((id) => id !== itemId)
			itemsBeforeEdit = itemsBeforeEdit.filter((item) => item.id !== itemId)
			if (removed) {
				songsBeforeEdit = songsBeforeEdit.map((song) =>
					song.id === removed.song_id ? { ...song, in_setlist: false } : song
				)
			}
		}
		for (const songId of pendingSongIds) {
			const res = await fetch(`/api/setlists/${setlist.id}/items`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ song_id: songId })
			})
			const body = await res.json().catch(() => ({})) as { id?: number; position?: number; error?: string }
			if (!res.ok || body.id === undefined || body.position === undefined) {
				saveError = body.error ?? "Impossible d'ajouter le morceau."
				return false
			}
			const itemId = body.id
			const position = body.position
			items = items.map((item) => item.id === -songId
				? { ...item, id: itemId, position }
				: item)
		}
		// Une setlist vide n'a aucune position à réécrire. Envoyer [] négativerait toutes
		// les positions restantes côté API, ce qui n'est pas un état valide à conserver.
		if (items.length > 0 && !await savePositions()) return false
		removedItemIds = []
		pendingSongIds = []
		return true
	}

	function reorder(fromIdx: number, toIdx: number) {
		if (!editing) return
		if (toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return
		const next = [...items]
		const [moved] = next.splice(fromIdx, 1)
		next.splice(toIdx, 0, moved)
		items = next.map((item, i) => ({ ...item, position: i + 1 }))
	}

	function removeItem(itemId: number, idx: number) {
		if (!editing) return
		saveError = null
		const removed = items[idx]
		if (!removed || removed.id !== itemId) return
		if (itemId > 0) removedItemIds = [...removedItemIds, itemId]
		else pendingSongIds = pendingSongIds.filter((songId) => songId !== removed.song_id)
		items = items.filter((_, i) => i !== idx).map((item, i) => ({ ...item, position: i + 1 }))
		availableSongs = availableSongs.map((song) =>
			song.id === removed.song_id ? { ...song, in_setlist: false } : song
		)
	}

	// ─── Ajout de morceaux ─────────────────────────────────────────────────
	let showAddModal = $state(false)
	let addQuery = $state('')
	let addError = $state<string | null>(null)

	const selectableSongs = $derived(availableSongs.filter((song) => {
		if (song.in_setlist) return false
		const query = addQuery.trim().toLocaleLowerCase('fr-FR')
		return !query || `${song.title} ${song.composer ?? ''}`.toLocaleLowerCase('fr-FR').includes(query)
	}))

	function openAddModal() {
		if (!editing) return
		showAddModal = true
		addQuery = ''
		addError = null
	}

	function addSong(song: AvailableSong) {
		if (!editing) return
		addError = null
		const newItem = {
			id: -song.id,
			setlist_id: setlist.id,
			song_id: song.id,
			position: items.length + 1,
			song_title: song.title,
			song_composer: song.composer,
			song_key: song.key,
			song_status: song.status,
			reference_duration_s: song.reference_duration_s,
			tempo_kind: song.tempo_kind,
			tempo_bpm: song.tempo_bpm,
			tempo_count: song.tempo_count,
			cover_version: song.cover_version,
			has_sheet: false,
			attachment_count: 0
		} as SetlistProgramItem
		items = [...items, newItem]
		pendingSongIds = [...pendingSongIds, song.id]
		availableSongs = availableSongs.map((candidate) =>
			candidate.id === song.id ? { ...candidate, in_setlist: true } : candidate
		)
	}

	// Le « 🔗 » d'un commentaire produit `/setlists/3#comment-12` : la cible peut être
	// repliée parmi les plus anciens, et l'ancre du navigateur ne la trouverait pas.
	// La liste la déplie et la met en évidence, comme sur la page d'une prise.
	let highlightRequest = $state<{ id: number; token: number } | null>(null)

	// À chaque navigation, pas seulement au montage : une notification cliquée sur la
	// setlist déjà ouverte y revient avec une autre ancre.
	let highlightToken = 0
	let displayedId: number | undefined
	afterNavigate(async () => {
		if (displayedId !== setlist.id) {
			displayedId = setlist.id
			tab = 'Programme'
			editing = false
		}
		if (!location.hash.startsWith('#comment')) return
		// Les commentaires sont dans leur onglet : l'ouvrir avant d'y viser quoi que ce soit.
		tab = 'Commentaires'
		await tick()
		if (location.hash === '#commenter') {
			const form = document.getElementById('commenter')
			form?.scrollIntoView({ block: 'center' })
			form?.querySelector('textarea')?.focus()
			return
		}
		const targeted = location.hash.match(/^#comment-(\d+)$/)
		if (!targeted) return
		highlightToken += 1
		highlightRequest = { id: Number(targeted[1]), token: highlightToken }
	})

	// ─── Suppression ───────────────────────────────────────────────────────
	let deleting = $state(false)

	const longDate = (d: string) => formatDateOnly(d, { day: 'numeric', month: 'long', year: 'numeric' })

	async function deleteSetlist() {
		deleting = true
		try {
			const res = await fetch(`/api/setlists/${setlist.id}`, { method: 'DELETE' })
			if (!res.ok) {
				const body = await res.json().catch(() => ({}))
				saveError = (body as { error?: string }).error ?? `Erreur ${res.status}`
				return
			}
			await goto('/setlists')
		} finally {
			deleting = false
			confirmDeleteOpen = false
		}
	}
</script>

<svelte:head>
	<title>{setlist.name}</title>
</svelte:head>

<!-- Le programme et les informations forment un seul objet : en édition, ils tiennent
     dans la même boîte, et « Enregistrer » la referme d'un bloc. Sortis de la boîte,
     les morceaux se retouchaient sans que rien ne dise à quoi le bouton s'appliquait. -->
{#snippet programMeta()}
	<span class="program-meta">
		{items.length} morceau{items.length > 1 ? 'x' : ''}
		{#if items.length > 0}· {formatSetlistDuration(total)}{/if}
	</span>
{/snippet}

{#snippet durationHint()}
	{#if total.missing > 0}
		<p class="hint">
			{total.missing} morceau{total.missing > 1 ? 'x' : ''} sans durée de référence : les temps
			précédés de « ≈ » sont des minimums. La durée se renseigne sur la fiche du morceau.
		</p>
	{/if}
{/snippet}

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/setlists">Setlists</a> / <span>{setlist.name}</span>
	</nav>

	{#if editing}
		<!-- Le bandeau tel qu'il sera enregistré : nom, description, photo et voile. -->
		<div class="preview">
			<SetlistSleeve
				id={setlist.id}
				name={nameDraft.trim() || setlist.name}
				{groupName}
				description={descDraft.trim() || null}
				songCount={items.length}
				duration={items.length > 0 && total.total_s > 0 ? formatSetlistDuration(total) : null}
				photoUrl={pendingPhotoUrl ?? (photoRemoved ? null : savedPhotoUrl)}
				veil={veilDraft}
			/>
		</div>
		<form class="form-section editor" onsubmit={saveInfo}>
			{#if infoError}<p class="message-error">{infoError}</p>{/if}
			<label class="form-label">
				Nom
				<input class="form-input" type="text" bind:value={nameDraft} required disabled={savingInfo} />
			</label>
			<label class="form-label">
				Description
				<input class="form-input" type="text" bind:value={descDraft} disabled={savingInfo} />
			</label>
			<BannerPhotoField
				hasPhoto={savedPhotoUrl !== null}
				bind:file={photoFile}
				bind:removed={photoRemoved}
				bind:veil={veilDraft}
				disabled={savingInfo}
				hint="La photo est recadrée au centre, en large pour le bandeau et en hauteur pour l'affiche."
			/>

			<div class="program">
				<div class="program-head">
					<h2>Programme</h2>
					{@render programMeta()}
					<button type="button" class="btn btn-secondary btn-sm add-btn" onclick={openAddModal}>
						<Icon name="plus" /> Ajouter des morceaux
					</button>
				</div>
				{@render durationHint()}
				{#if items.length === 0}
					<EmptyState layout="row" icon="list" title="Cette setlist est vide" text="Choisis les morceaux dans l'ordre où vous les jouerez." />
				{:else}
					<SetlistSongs
						{items}
						error={saveError}
						{busy}
						onReorder={reorder}
						onRemove={removeItem}
					/>
				{/if}
			</div>

			<div class="form-actions">
				<button type="submit" class="btn btn-primary" disabled={savingInfo}>
					{savingInfo ? 'Enregistrement…' : 'Enregistrer'}
				</button>
				<button type="button" class="btn btn-ghost" disabled={savingInfo} onclick={cancelEdit}>
					Annuler
				</button>
			</div>
		</form>
	{:else}
		<SetlistSleeve
			id={setlist.id}
			name={setlist.name}
			{groupName}
			description={setlist.description}
			songCount={items.length}
			duration={items.length > 0 && total.total_s > 0 ? formatSetlistDuration(total) : null}
			photoUrl={savedPhotoUrl}
			veil={savedVeil}
		>
			{#snippet actions()}
				<button class="sleeve-btn" onclick={startEdit}><Icon name="pencil" size="0.9rem" /> Modifier</button>
				{#if !savedPhotoUrl}<BannerPhotoAdd endpoint={photoEndpoint} onError={(m) => (photoAddError = m)} />{/if}
			{/snippet}
		</SetlistSleeve>

		{#if photoAddError}<p class="message-error" role="alert">{photoAddError}</p>{/if}
		<!-- L'erreur possible hors édition vient de la suppression, dans « Infos ». -->
		{#if saveError}<p class="message-error">{saveError}</p>{/if}

		<PageTabs label="Rubriques de la setlist" bind:value={tab} tabs={[{ name: 'Programme', count: items.length }, { name: 'Commentaires', count: comments.length }, { name: 'Infos' }]} />

		{#if tab === 'Programme'}
			{#if items.length === 0}
				<EmptyState icon="list" title="Cette setlist est vide" text="Choisis les morceaux dans l'ordre où vous les jouerez.">
					<button type="button" class="btn btn-primary" onclick={() => { startEdit(); openAddModal() }}>
						<Icon name="plus" /> Ajouter des morceaux
					</button>
				</EmptyState>
			{:else}
				<SetlistProgram {items} />
				<button type="button" class="list-add-row" onclick={() => { startEdit(); openAddModal() }}>
					<span class="list-add-slot"><Icon name="plus" /></span> Ajouter des morceaux au programme
				</button>
				{@render durationHint()}
			{/if}
		{:else if tab === 'Infos'}
			{#if setlist.description}<p class="description">{setlist.description}</p>{/if}
			<dl class="facts-list">
				<dt>Créée par</dt><dd>{setlist.created_by}</dd>
				<dt>Créée le</dt><dd>{longDate(setlist.created_at)}</dd>
				{#if setlist.updated_at}<dt>Modifiée le</dt><dd>{longDate(setlist.updated_at)}</dd>{/if}
				<dt>Durée totale</dt><dd>{items.length ? formatSetlistDuration(total) : '—'}</dd>
				{#if total.missing > 0}
					<dt>Sans durée</dt>
					<dd class="missing">{#each items.filter((i) => i.reference_duration_s === null) as item, i}{#if i > 0}{', '}{/if}<a href="/songs/{item.song_id}">{item.song_title}</a>{/each}</dd>
				{/if}
			</dl>
			{#if canDelete}
				<button class="btn btn-danger" disabled={deleting} onclick={() => (confirmDeleteOpen = true)}>
					{deleting ? 'Suppression…' : 'Supprimer la setlist'}
				</button>
			{/if}
		{/if}
	{/if}

	<!-- Masqués plutôt que démontés : un commentaire entamé survit au changement d'onglet et
	     au mode édition, et le nombre affiché suit le sondage. -->
	<div hidden={editing || tab !== 'Commentaires'}>
		<CommentsPanel
			thread={{ kind: 'setlist', id: setlist.id }}
			{comments}
			members={groupMembers}
			{highlightRequest}
			onCommentsChange={(updated) => { comments = updated }}
		/>
	</div>

	<ConfirmDialog
		open={confirmCancelOpen}
		level="warning"
		title="Annuler les modifications ?"
		message="Les changements apportés au programme et aux informations de la setlist seront perdus."
		confirmLabel="Abandonner les modifications"
		onConfirm={discardEdit}
		onCancel={() => (confirmCancelOpen = false)}
	/>
	<ConfirmDialog
		open={confirmDeleteOpen}
		level="danger"
		title="Supprimer cette setlist ?"
		message={`La setlist « ${setlist.name} » et tous ses commentaires seront définitivement supprimés.`}
		confirmLabel="Supprimer la setlist"
		busy={deleting}
		onConfirm={deleteSetlist}
		onCancel={() => (confirmDeleteOpen = false)}
	/>

	{#if showAddModal}
		<Modal title="Ajouter des morceaux" onClose={() => (showAddModal = false)}>
			<div class="add-modal-content">
				<p class="modal-hint">Les morceaux abandonnés ne sont pas proposés.</p>
				<input class="song-search" bind:value={addQuery} placeholder="Rechercher un morceau…" />
				{#if addError}<p class="modal-error" role="alert">{addError}</p>{/if}
				{#if selectableSongs.length === 0}
					<p class="modal-hint">
						{availableSongs.some((song) => !song.in_setlist)
							? 'Aucun morceau ne correspond à cette recherche.'
							: 'Tous les morceaux du répertoire sont déjà dans cette setlist.'}
					</p>
				{:else}
					<ul class="song-options">
						{#each selectableSongs as song (song.id)}
							<li>
								<button onclick={() => addSong(song)}>
									<span><strong>{song.title}</strong>{#if song.composer} · {song.composer}{/if}</span>
									<span class="song-option-meta">
										{#if song.key}{song.key}{/if}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</Modal>
	{/if}
</main>

<style>
	.preview { margin-bottom: 1rem; }
	.hint { margin: .8rem 0; font-size: var(--text-xs); color: var(--color-text-muted); }
	.description { white-space: pre-wrap; overflow-wrap: anywhere; }
	.missing { font-weight: 400; }

	/* En édition, le programme est un bloc de la boîte : le filet du haut le détache
	   des champs sans lui donner un second cadre à l'intérieur du premier. */
	.editor .program { border-top: 1px solid var(--color-border-light); padding-top: var(--space-3); }

	.program-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.3rem 0.6rem; margin-bottom: 0.6rem; }
	.program-head h2 { font-size: var(--text-lg); margin: 0; }
	.program-meta { font-size: var(--text-xs); color: var(--color-text-muted); }
	/* Poussé à droite, l'ajout reste à hauteur du titre qu'il complète. */
	.add-btn { margin-left: auto; }

	.add-modal-content { padding: 0.9rem 1.25rem 1.25rem; }
	.modal-hint, .modal-error { font-size: var(--text-sm); margin: 0 0 0.75rem; }
	.modal-hint { color: var(--color-text-muted); }
	.modal-error { color: var(--color-error); }
	.song-search { box-sizing: border-box; width: 100%; margin-bottom: 0.5rem; }
	.song-options { list-style: none; padding: 0; margin: 0; max-height: min(55vh, 25rem); overflow-y: auto; }
	.song-options button {
		width: 100%; padding: 0.7rem 0.15rem; border: 0; border-top: 1px solid var(--color-border-light);
		background: transparent; color: inherit; text-align: left; font: inherit; cursor: pointer;
		display: flex; justify-content: space-between; gap: 1rem;
	}
	.song-options button:hover:not(:disabled) { color: var(--color-accent-dark); }
	.song-options button:disabled { cursor: wait; opacity: var(--disabled-opacity); }
	.song-option-meta { color: var(--color-text-muted); font-size: var(--text-xs); white-space: nowrap; }

	@media (max-width: 640px) {
		/* Le bouton d'ajout prend sa propre ligne plutôt que de serrer le titre. */
		.add-btn { margin-left: 0; width: 100%; }
		.song-options button { align-items: flex-start; flex-direction: column; gap: 0.2rem; }
	}
</style>
