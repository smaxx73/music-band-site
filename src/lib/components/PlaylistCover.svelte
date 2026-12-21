<script lang="ts">
	import type { CoverSong } from '$lib/songs'
	import Icon from './Icon.svelte'
	import SongTile from './SongTile.svelte'

	// La pochette d'une playlist : ses quatre premiers morceaux distincts. Moins de quatre,
	// ils se partagent le carré plutôt que de laisser une case vide ou de se répéter.
	// Remplit son conteneur, qui donne la taille et l'arrondi.
	let { songs, large = false }: { songs: CoverSong[]; large?: boolean } = $props()
	const tiles = $derived(songs.slice(0, 4))
</script>

<span class="cover count-{tiles.length}" aria-hidden="true">
	{#each tiles as song (song.id)}
		<SongTile {song} large={large && tiles.length === 1} />
	{:else}
		<span class="empty"><Icon name="playlist" size="38%" /></span>
	{/each}
</span>

<style>
	.cover {
		display: grid; width: 100%; height: 100%; overflow: hidden;
		grid-template: 1fr 1fr / 1fr 1fr; background: var(--sleeve-bg);
	}
	.count-0, .count-1 { grid-template: 1fr / 1fr; }
	.count-2 { grid-template: 1fr / 1fr 1fr; }
	.count-3 > :global(:first-child) { grid-row: span 2; }
	.empty { display: grid; place-items: center; color: var(--sleeve-kicker); }
</style>
