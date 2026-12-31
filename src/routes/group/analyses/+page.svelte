<script lang="ts">
	import type { PageData } from './$types'
	import { onMount } from 'svelte'
	import { invalidate } from '$app/navigation'
	import AnalysisQueue from '$lib/components/AnalysisQueue.svelte'
	import AnalysisTable from '$lib/components/AnalysisTable.svelte'
	import { GROUP_KINDS } from '$lib/analyses'

	let { data }: { data: PageData } = $props()

	const { song } = $derived(data.table)
	const path = $derived(song ? [{ name: 'Tous les morceaux', href: '?' }, { name: song.title }] : [])
	const asleep = $derived(!data.batches.length && !data.asked.takes.length)

	onMount(() => {
		const timer = setInterval(() => { if (!document.hidden) void invalidate('analyses') }, 5000)
		return () => clearInterval(timer)
	})
</script>

<svelte:head>
	<title>Analyses des prises — {data.groupName}</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/group?gerer">{data.groupName}</a> /
		<span>Analyses des prises</span>
	</nav>

	<h1>Analyses des prises</h1>
	<p class="form-hint intro">
		L’analyse propose les mesures, les accords et les sections d’une prise ; les pistes séparent voix, batterie, basse et autres instruments.
		Coche des morceaux pour lancer ce qui manque.
	</p>

	{#if !asleep}
		<section class="section" aria-labelledby="lancements">
			<h2 class="section-title" id="lancements">En cours et à venir</h2>
			<AnalysisQueue batches={data.batches} asked={data.asked} group={data.groupName} />
		</section>
	{/if}

	<section class="section" aria-labelledby="etat">
		<h2 class="section-title" id="etat">Où en sont les prises</h2>
		<AnalysisTable table={data.table} {path} kinds={GROUP_KINDS} pace={data.pace} openTakes limited hrefOf={(id) => `?morceau=${id}`} />
	</section>
</main>

<style>
	h1 { font-size: var(--text-xl); margin: 0 0 var(--space-2); }
	.intro { margin: 0 0 1.25rem; }
</style>
