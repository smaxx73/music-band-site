<script lang="ts">
	import type { Snippet } from 'svelte'
	import { songInitial, tintClass } from '$lib/songs'
	import SleeveBanner from './SleeveBanner.svelte'
	import SleeveDisc from './SleeveDisc.svelte'

	// Bandeau d'un morceau : son disque, à la teinte et à l'initiale qu'il a dans les listes. Une
	// pochette déposée prend sa place : floutée en fond, nette à droite, comme un album.
	let { songId, kicker, title, meta: facts, coverUrl, compact = false, visualKey, actions }: {
		songId: number; kicker: string; title: string; meta: string[]; coverUrl: string | null; compact?: boolean; visualKey?: string; actions?: Snippet
	} = $props()
	let failed = $state(false)
	const cover = $derived(coverUrl && !failed ? coverUrl : null)
	// La vignette que la liste vient de montrer, dessous le temps que la grande image arrive : même
	// adresse que dans `SongCover`, donc déjà en cache.
	const thumb = $derived(cover?.replace('/cover?', '/cover?size=thumb&'))
</script>

{#snippet art()}<img class="cover" src={cover} alt="" style:background-image="url({thumb})" />{/snippet}
{#snippet meta()}{facts.join(' · ')}{/snippet}

<SleeveBanner {kicker} {title} {compact} {visualKey} {actions} art={cover ? art : undefined} meta={facts.length ? meta : undefined}>
	{#snippet backdrop()}
	{#if cover}
		<img class="blurred" src={cover} alt="" onerror={() => (failed = true)} />
	{:else}
		<div class="wash {tintClass(songId)}"></div>
		<SleeveDisc label={songInitial(title)} tint={tintClass(songId)} />
	{/if}
	<div class="shade" class:over-cover={cover}></div>
	{/snippet}
</SleeveBanner>

<style>
	.blurred, .wash, .shade { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2; }
	.wash { z-index: -3; background: linear-gradient(90deg, var(--sleeve-bg) 25%, var(--tint-deep) 65%, var(--tint)); }
	.blurred { object-fit: cover; filter: blur(28px) saturate(1.2); transform: scale(1.25); }
	.cover { display: block; width: 100%; height: 100%; object-fit: cover; background-size: cover; background-position: center; }
	.shade {
		z-index: -1;
		background: linear-gradient(90deg, var(--sleeve-bg) 18%, color-mix(in srgb, var(--sleeve-bg) 80%, transparent) 42%, transparent 70%);
	}
	@media (max-width: 640px) {
		.shade { background: linear-gradient(90deg, var(--sleeve-bg) 25%, color-mix(in srgb, var(--sleeve-bg) 70%, transparent) 60%, transparent); }
	}
	.shade.over-cover {
		background: linear-gradient(90deg, color-mix(in srgb, var(--sleeve-bg-deep) 95%, transparent) 30%,
			color-mix(in srgb, var(--sleeve-bg-deep) 70%, transparent) 60%, color-mix(in srgb, var(--sleeve-bg-deep) 40%, transparent));
	}
</style>
