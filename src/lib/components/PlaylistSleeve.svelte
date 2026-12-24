<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { CoverSong } from '$lib/songs'
	import PlaylistCover from './PlaylistCover.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau d'une playlist : sa mosaïque nette à droite, et floutée en fond, qui donne au
	// bandeau les couleurs de ce qu'elle contient.
	let { id, name, description, facts, songs, actions }: {
		id: number; name: string; description: string | null; facts: string; songs: CoverSong[]; actions?: Snippet
	} = $props()
</script>

<SleeveBanner kicker="Playlist" title={name} visualKey="playlist-{id}" {actions}>
	{#snippet backdrop()}
		<div class="blurred"><PlaylistCover {songs} /></div>
		<div class="shade"></div>
	{/snippet}
	{#snippet art()}<PlaylistCover {songs} large />{/snippet}
	{#snippet meta()}
		{#if description}<span class="description">{description}</span>{/if}
		<span>{facts}</span>
	{/snippet}
</SleeveBanner>

<style>
	.blurred, .shade { position: absolute; inset: 0; z-index: -2; }
	.blurred { filter: blur(34px) saturate(1.15); transform: scale(1.3); }
	.shade {
		z-index: -1;
		background: linear-gradient(90deg, color-mix(in srgb, var(--sleeve-bg-deep) 94%, transparent) 30%,
			color-mix(in srgb, var(--sleeve-bg-deep) 76%, transparent) 60%, color-mix(in srgb, var(--sleeve-bg-deep) 45%, transparent));
	}
	.description {
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
		margin-bottom: .25rem;
	}
</style>
