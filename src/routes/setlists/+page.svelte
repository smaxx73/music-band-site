<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { formatSetlistDuration } from '$lib/types'
	import { onMount } from 'svelte'
	import Icon from '$lib/components/Icon.svelte'
	import LibraryCard from '$lib/components/LibraryCard.svelte'
	import { setlistPhotoUrl } from '$lib/session-photo'
	import SetlistPoster from '$lib/components/SetlistPoster.svelte'
	import ViewToggle from '$lib/components/ViewToggle.svelte'
	import { LibraryViewChoice } from '$lib/library-view.svelte'

	let { data }: { data: PageData } = $props()

	const setlists = $derived(data.setlists)
	const groupName = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id)?.name ?? null)
	const choice = new LibraryViewChoice('setlists', 'grid')
	onMount(() => choice.restore())

	const facts = (s: (typeof setlists)[number]) => [
		`${s.song_count} morceau${s.song_count > 1 ? 'x' : ''}`,
		s.total_duration_s > 0 ? formatSetlistDuration({ total_s: s.total_duration_s, missing: s.missing_duration_count }) : null
	].filter(Boolean).join(' · ')

	let showForm = $state(false)
	let name = $state('')
	let description = $state('')
	let creating = $state(false)
	let error = $state<string | null>(null)

	async function create(e: SubmitEvent) {
		e.preventDefault()
		if (!name.trim()) { error = 'Le nom est obligatoire.'; return }
		error = null
		creating = true
		try {
			const res = await fetch('/api/setlists', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined })
			})
			const json = await res.json()
			if (!res.ok) { error = json.error ?? 'Erreur.'; return }
			window.location.href = `/setlists/${json.id}`
		} finally {
			creating = false
		}
	}
</script>

<svelte:head>
	<title>Setlists</title>
</svelte:head>

<main class="page page-wide">
	<div class="page-header">
		<h1>Setlists</h1>
		{#if showForm}
			<button class="btn btn-secondary" onclick={() => (showForm = false)}>Annuler</button>
		{:else}
			<button class="btn btn-primary" onclick={() => (showForm = true)}><Icon name="plus" /> Nouvelle setlist</button>
		{/if}
	</div>

	{#if showForm}
		<form class="form-section create-form" onsubmit={create}>
			{#if error}<p class="message-error">{error}</p>{/if}
			<label class="form-label">
				Nom <span class="req">*</span>
				<input class="form-input" type="text" bind:value={name} required disabled={creating} />
			</label>
			<label class="form-label">
				Description
				<input class="form-input" type="text" bind:value={description} disabled={creating} />
			</label>
			<button type="submit" class="btn btn-primary" disabled={creating}>
				{creating ? 'Création…' : 'Créer'}
			</button>
		</form>
	{/if}

	{#if setlists.length === 0}
		<EmptyState
			icon="list"
			title="Aucune setlist pour l'instant"
			text="Une setlist est un programme : les morceaux dans l'ordre où vous les jouerez."
		/>
	{:else}
		<div class="list-head">
			<span class="list-summary">{setlists.length} setlist{setlists.length > 1 ? 's' : ''}</span>
			<ViewToggle {choice} />
		</div>
		<ul class="library {choice.view}">
			{#each setlists as s (s.id)}
				<LibraryCard href="/setlists/{s.id}" title={s.name} description={s.description} facts={facts(s)} poster>
					{#snippet visual()}<SetlistPoster id={s.id} name={s.name} {groupName} songTitles={s.song_titles}
						photoUrl={s.photo_version !== null ? setlistPhotoUrl(s.id, s.photo_version, 'thumb') : null} />{/snippet}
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
