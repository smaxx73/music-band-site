<script lang="ts">
	import { songHue, type CoverSong } from '$lib/songs'

	// Un morceau en tuile carrée, à fleur de bord : pour composer un visuel de plusieurs
	// morceaux (pochette de playlist). Seul, un morceau se dessine en disque (`SongCover`).
	// Sans pochette, des arcs dans sa teinte, partis d'un coin qui dépend de lui : deux
	// tuiles voisines se distinguent, et la mosaïque n'a jamais de case vide.
	let { song, large = false }: { song: CoverSong; large?: boolean } = $props()

	const CORNERS = ['0% 100%', '100% 100%', '50% 115%', '0% 0%']
	const corner = $derived(CORNERS[song.id % CORNERS.length])

	let failed = $state(false)
	const src = $derived(
		song.cover_version !== null && !failed
			? `/api/songs/${song.id}/cover?size=${large ? 'full' : 'thumb'}&v=${song.cover_version}`
			: null
	)
</script>

<span class="tile" style:--hue={songHue(song.id)} style:--corner={corner}>
	{#if src}<img {src} alt="" loading="lazy" decoding="async" onerror={() => (failed = true)} />{/if}
</span>

<style>
	.tile {
		display: block; position: relative; width: 100%; height: 100%; overflow: hidden; min-width: 0; min-height: 0;
		--ink: hsl(var(--hue) 32% 25%);
		--light: hsl(calc(var(--hue) + 25) 40% 66%);
		background: repeating-radial-gradient(circle at var(--corner), var(--ink) 0 9%, var(--light) 9.6% 18%, var(--ink) 18.6%);
	}
	img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
</style>
