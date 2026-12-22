<script lang="ts">
	import type { Snippet } from 'svelte'
	import { SESSION_PHOTO_VEIL } from '$lib/session-photo'
	import ConcertScene from './ConcertScene.svelte'
	import SleeveBackdrop from './SleeveBackdrop.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau d'une setlist : la scène où elle sera jouée, ou sa photo. Le nombre de morceaux et la durée
	// s'y lisent en grand — c'est ce qu'on vient vérifier avant un concert.
	let { id, name, groupName, description, songCount, duration, photoUrl = null, veil = SESSION_PHOTO_VEIL.default, actions }: {
		id: number; name: string; groupName: string | null; description: string | null
		songCount: number; duration: string | null; actions?: Snippet
		photoUrl?: string | null; veil?: number
	} = $props()
</script>

<SleeveBanner kicker={['Setlist', groupName].filter(Boolean).join(' · ')} title={name} shadow={!!photoUrl} {actions}>
	{#snippet backdrop()}
		{#if photoUrl}
			<SleeveBackdrop {photoUrl} {veil} {groupName} />
		{:else}
			<div class="scene"><ConcertScene seed={id} wide /></div>
			<div class="shade"></div>
		{/if}
	{/snippet}
	{#snippet meta()}
		{#if description}<span class="description">{description}</span>{/if}
		<span class="figures">
			<span><strong>{songCount}</strong> morceau{songCount > 1 ? 'x' : ''}</span>
			{#if duration}<span><strong>{duration}</strong></span>{/if}
		</span>
	{/snippet}
</SleeveBanner>

<style>
	.scene, .shade { position: absolute; inset: 0; z-index: -2; }
	.shade {
		z-index: -1;
		background: linear-gradient(90deg, var(--sleeve-bg) 22%, color-mix(in srgb, var(--sleeve-bg) 82%, transparent) 46%, transparent 72%);
	}
	.description { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; font-size: var(--text-sm); }
	.figures { display: flex; align-items: baseline; flex-wrap: wrap; gap: .2rem 1.4rem; margin-top: .4rem; font-size: var(--text-base); }
	.figures strong { font-size: var(--text-xl); letter-spacing: -.02em; }
	@media (max-width: 640px) {
		.shade { background: linear-gradient(90deg, var(--sleeve-bg) 20%, color-mix(in srgb, var(--sleeve-bg) 72%, transparent) 65%, color-mix(in srgb, var(--sleeve-bg) 25%, transparent)); }
	}
</style>
