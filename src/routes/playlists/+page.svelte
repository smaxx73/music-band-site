<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { onMount, tick } from 'svelte'
	import Icon from '$lib/components/Icon.svelte'
	import LibraryAddCard from '$lib/components/LibraryAddCard.svelte'
	import LibraryCard from '$lib/components/LibraryCard.svelte'
	import PlaylistCover from '$lib/components/PlaylistCover.svelte'
	import ViewToggle from '$lib/components/ViewToggle.svelte'
	import { LibraryViewChoice } from '$lib/library-view.svelte'
	import { formatDurationLong } from '$lib/types'

	let { data }: { data: PageData } = $props()

	const playlists = $derived(data.playlists)
	const choice = new LibraryViewChoice('playlists', 'grid')
	onMount(() => choice.restore())

	const facts = (p: (typeof playlists)[number]) => [
		`${p.item_count} prise${p.item_count > 1 ? 's' : ''}`,
		p.total_duration_s > 0 ? formatDurationLong(p.total_duration_s) : null
	].filter(Boolean).join(' · ')

	let showForm = $state(false)
	let name = $state('')
	let description = $state('')
	let creating = $state(false)
	let error = $state<string | null>(null)

	let nameInput = $state<HTMLInputElement>()

	async function openForm() {
		showForm = true
		await tick()
		nameInput?.focus()
	}

	async function create(e: SubmitEvent) {
		e.preventDefault()
		if (!name.trim()) { error = 'Le nom est obligatoire.'; return }
		error = null
		creating = true
		try {
			const res = await fetch('/api/playlists', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined })
			})
			const json = await res.json()
			if (!res.ok) { error = json.error ?? 'Erreur.'; return }
			window.location.href = `/playlists/${json.id}`
		} finally {
			creating = false
		}
	}
</script>

<svelte:head>
	<title>Playlists</title>
</svelte:head>

<main class="page page-wide">
	<div class="page-header">
		<h1>Playlists</h1>
	</div>

	{#if showForm}
		<form class="form-section create-form reveal" onsubmit={create}>
			{#if error}<p class="message-error">{error}</p>{/if}
			<label class="form-label">
				Nom <span class="req">*</span>
				<input class="form-input" type="text" bind:this={nameInput} bind:value={name} required disabled={creating} />
			</label>
			<label class="form-label">
				Description
				<input class="form-input" type="text" bind:value={description} disabled={creating} />
			</label>
			<div class="page-actions">
				<button type="submit" class="btn btn-primary" disabled={creating}>
					{creating ? 'Création…' : 'Créer'}
				</button>
				<button type="button" class="btn btn-secondary" disabled={creating} onclick={() => (showForm = false)}>Annuler</button>
			</div>
		</form>
	{/if}

	{#if playlists.length === 0}
		<EmptyState
			icon="playlist"
			title="Aucune playlist pour l'instant"
			text="Une playlist enchaîne des prises choisies : les meilleures versions, celles à travailler."
		>
			{#if !showForm}
				<button type="button" class="btn btn-primary" onclick={openForm}><Icon name="plus" /> Nouvelle playlist</button>
			{/if}
		</EmptyState>
	{:else}
		<div class="list-head">
			<span class="list-summary">{playlists.length} playlist{playlists.length > 1 ? 's' : ''}</span>
			<ViewToggle {choice} />
		</div>
		<ul class="library {choice.view}">
			{#if !showForm}<LibraryAddCard label="Nouvelle playlist" onclick={openForm} />{/if}
			{#each playlists as p (p.id)}
				<LibraryCard
					free
					href="/playlists/{p.id}"
					visualKey="playlist-{p.id}"
					title={p.name}
					description={p.description}
					facts={facts(p)}
					tracks={p.tracks}
					playLabel="Écouter {p.name}"
				>
					{#snippet visual()}<PlaylistCover songs={p.covers} large />{/snippet}
				</LibraryCard>
			{/each}
		</ul>
	{/if}
</main>

<style>
	.create-form { max-width: 40rem; margin-bottom: 1.5rem; }

	.req { color: var(--color-error); }

	.list-head { margin-bottom: 1rem; }
</style>
