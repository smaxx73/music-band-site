<script lang="ts">
	import { onMount } from 'svelte'
	import { page } from '$app/state'
	import Icon from './Icon.svelte'
	import { isPending, type MusicJobInfo } from '$lib/music-jobs'

	/**
	 * L'analyse d'une découpe continue hors de sa page : ce bandeau dit partout où elle en
	 * est, et y ramène. Une seule à la fois, celle qui est prête d'abord.
	 */
	let { jobs }: { jobs: MusicJobInfo[] } = $props()

	const KEY = 'band_closed_music_jobs'
	// Fermé pour un état seulement : « en cours » écarté, « prête » s'annonce quand même.
	let closed = $state<string[]>([])
	const keyOf = (job: MusicJobInfo) => `${job.id}:${isPending(job) ? 'pending' : job.state}`

	onMount(() => {
		try {
			closed = JSON.parse(sessionStorage.getItem(KEY) ?? '[]')
		} catch {
			// Stockage refusé : la fermeture vaut jusqu'au rechargement.
		}
	})

	function close(job: MusicJobInfo) {
		closed = [...closed, keyOf(job)]
		try {
			sessionStorage.setItem(KEY, JSON.stringify(closed))
		} catch {
			// Idem.
		}
	}

	const ORDER = { ready: 0, failed: 1, running: 2, queued: 3 }
	const visible = $derived(
		jobs
			// Sa propre page en dit déjà davantage.
			.filter((job) => page.url.pathname !== `/decoupe/${job.id}` && !closed.includes(keyOf(job)))
			.sort((a, b) => ORDER[a.state] - ORDER[b.state])
	)
	const job = $derived(visible[0])
</script>

{#if job}
	<div class="app-banner" class:ready={job.state === 'ready'} role="status">
		{#if isPending(job)}
			<span class="spinner" aria-hidden="true"></span>
		{:else}
			<Icon name={job.state === 'ready' ? 'check' : 'info'} size="1rem" />
		{/if}
		<span class="text">
			{#if job.state === 'ready'}Découpe prête :
			{:else if job.state === 'failed'}Analyse interrompue :
			{:else if job.state === 'queued'}En attente d’une autre analyse :
			{:else}Analyse en cours :{/if}
			<strong title={job.file_name}>{job.file_name}</strong>
			<a href="/decoupe/{job.id}" class="btn-link">
				{job.state === 'ready' ? 'Vérifier les coupures' : job.state === 'failed' ? 'Ouvrir la découpe' : 'Voir'}
			</a>
			{#if visible.length > 1}<span class="more">+ {visible.length - 1} autre{visible.length > 2 ? 's' : ''}</span>{/if}
		</span>
		<button type="button" class="app-banner-close" aria-label="Fermer le bandeau de l’analyse" title="Fermer" onclick={() => close(job)}>
			<Icon name="close" size="1rem" />
		</button>
	</div>
{/if}

<style>
	.ready { background: var(--color-accent-light); color: var(--color-text); }
	.ready > :global(svg) { flex-shrink: 0; color: var(--color-accent-dark); }
	/* Prend le pas sur le texte du bandeau, qui s’étire. */
	.spinner { flex: none; }

	/* Un nom de fichier peut être très long : lui seul se tronque. */
	.text strong {
		display: inline-block;
		max-width: min(22rem, 60vw);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		vertical-align: bottom;
	}
	.more { white-space: nowrap; }
</style>
