<script lang="ts">
	import { tintClass, type CoverSong } from '$lib/songs'
	import SongCover from './SongCover.svelte'

	// Un morceau en tuile, à fleur de bord : dans la grille du référentiel, et pour composer la
	// pochette d'une playlist. Sans pochette déposée, son disque sur un carton à sa teinte : le même
	// disque que dans les listes.
	let { song, large = false }: { song: CoverSong; large?: boolean } = $props()

	let failed = $state(false)
	const src = $derived(
		song.cover_version !== null && !failed
			? `/api/songs/${song.id}/cover?size=${large ? 'full' : 'thumb'}&v=${song.cover_version}`
			: null
	)
</script>

<span class="tile {tintClass(song.id)}">
	{#if src}
		<img {src} alt="" loading="lazy" decoding="async" onerror={() => (failed = true)} />
	{:else}
		<span class="disc"><SongCover songId={song.id} title={song.title} coverVersion={null} /></span>
	{/if}
</span>

<style>
	.tile {
		display: grid; place-items: center; position: relative; width: 100%; height: 100%; overflow: hidden; min-width: 0; min-height: 0;
		container-type: size; background: linear-gradient(145deg, var(--tint-light), var(--tint) 85%);
	}
	/* Sur le petit côté : une tuile de mosaïque peut être deux fois plus haute que large. */
	.disc { width: 80cqmin; height: 80cqmin; border-radius: 50%; box-shadow: 0 2cqmin 5cqmin rgb(0 0 0 / .35); }
	img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
</style>
