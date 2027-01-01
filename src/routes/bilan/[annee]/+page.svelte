<script lang="ts">
	import { onMount } from 'svelte'
	import type { PageData } from './$types'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import YearReview from '$lib/components/YearReview.svelte'
	let { data }: { data: PageData } = $props()

	// Ouvert, par quelque chemin que ce soit : le bandeau qui l'annonce n'a plus rien à dire. Ici et non dans le `load`, qu'un
	// simple survol du lien exécute.
	onMount(() => {
		if (data.notice) fetch(`/api/announcements/${data.notice}/dismissal`, { method: 'POST' }).catch(() => {})
	})
</script>

<svelte:head><title>Ton bilan {data.year}</title></svelte:head>

{#if data.review}
	<YearReview review={data.review} />
{:else}
	<main class="page page-narrow">
		<h1>Ton bilan {data.year}</h1>
		<EmptyState icon="music" title="Rien à raconter pour {data.year}" text="Aucune date n’est notée cette année-là dans tes groupes." />
	</main>
{/if}
