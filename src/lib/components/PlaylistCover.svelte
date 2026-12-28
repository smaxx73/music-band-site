<script lang="ts">
	import { tintClass, type CoverSong } from '$lib/songs'
	import Icon from './Icon.svelte'
	import SongTile from './SongTile.svelte'

	// Une playlist est une pile de pochettes, ses quatre premiers morceaux distincts sur celle du
	// dessus. La pile se voit dès le premier morceau : à plat, la playlist se confondait avec lui.
	// Moins de quatre, ils se partagent le carré plutôt que de laisser une case vide. Objet détouré :
	// il remplit son conteneur, qui ne lui donne ni arrondi ni ombre.
	let { songs, large = false }: { songs: CoverSong[]; large?: boolean } = $props()
	const tiles = $derived(songs.slice(0, 4))
	// Les deux pochettes du dessous, aux teintes des morceaux suivants quand il y en a.
	const under = $derived([2, 1].map((i) => tintClass(songs[i]?.id ?? (songs[0]?.id ?? 0) + i)))
</script>

<span class="pile" aria-hidden="true">
	<i class="far {under[0]}"></i>
	<i class="near {under[1]}"></i>
	<span class="front count-{tiles.length}">
		{#each tiles as song (song.id)}
			<SongTile {song} large={large && tiles.length === 1} />
		{:else}
			<span class="empty"><Icon name="playlist" size="38%" /></span>
		{/each}
	</span>
</span>

<style>
	.pile { display: block; position: relative; width: 100%; height: 100%; container-type: size; }
	i, .front { position: absolute; width: 82cqmin; height: 82cqmin; border-radius: max(2px, 4cqmin); overflow: hidden; }
	/* Un liseré de la couleur du fond sépare les pochettes : `--pile-gap` sur un bandeau. */
	.near, .front { box-shadow: 0 0 0 max(1px, .8cqmin) var(--pile-gap, var(--color-bg)); }
	.far { right: 0; top: 0; background: var(--tint-deep); }
	.near { right: 9cqmin; top: 9cqmin; background: var(--tint); }
	.front {
		left: 0; bottom: 0; display: grid;
		grid-template: 1fr 1fr / 1fr 1fr; background: var(--sleeve-bg);
	}
	.count-0, .count-1 { grid-template: 1fr / 1fr; }
	.count-2 { grid-template: 1fr / 1fr 1fr; }
	.count-3 > :global(:first-child) { grid-row: span 2; }
	.empty { display: grid; place-items: center; color: var(--sleeve-kicker); }
</style>
