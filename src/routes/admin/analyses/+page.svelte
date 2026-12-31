<script lang="ts">
	import type { PageData } from './$types'
	import { onMount } from 'svelte'
	import { invalidate } from '$app/navigation'
	import AnalysisQueue from '$lib/components/AnalysisQueue.svelte'
	import AnalysisTable from '$lib/components/AnalysisTable.svelte'
	import { ANALYSIS_KINDS } from '$lib/analyses'

	let { data }: { data: PageData } = $props()

	const table = $derived(data.table)
	const path = $derived([
		{ name: 'Tous les groupes', href: table.group ? '?' : undefined },
		...(table.group ? [{ name: table.group.name, href: table.song ? `?groupe=${table.group.id}` : undefined }] : []),
		...(table.song ? [{ name: table.song.title }] : [])
	])
	/** La page d'une prise ne s'ouvre qu'aux membres de son groupe, admins compris. */
	const member = $derived(data.user?.groups.some((group) => group.id === table.group?.id) ?? false)

	onMount(() => {
		const timer = setInterval(() => { if (!document.hidden) void invalidate('analyses') }, 5000)
		return () => clearInterval(timer)
	})
</script>

<svelte:head>
	<title>Analyses des prises — Admin</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/">Tableau de bord</a> /
		<a href="/admin">Administration</a> /
		<span>Analyses des prises</span>
	</nav>

	<h1>Analyses des prises</h1>

	<section class="section" aria-labelledby="lancements">
		<h2 class="section-title" id="lancements">En cours et à venir</h2>
		<AnalysisQueue batches={data.batches} asked={data.asked} full />
	</section>

	<section class="section" aria-labelledby="etat">
		<h2 class="section-title" id="etat">Où en sont les prises</h2>
		<AnalysisTable {table} {path} kinds={ANALYSIS_KINDS} pace={data.pace} openTakes={member}
			hrefOf={(id) => (table.group ? `?groupe=${table.group.id}&morceau=${id}` : `?groupe=${id}`)} />
	</section>
</main>

<style>
	h1 { font-size: var(--text-xl); margin: 0 0 1.25rem; }
</style>
