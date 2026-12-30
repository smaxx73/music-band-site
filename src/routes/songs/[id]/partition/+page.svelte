<script lang="ts">
	import type { PageData } from './$types'
	import SongChartPrototype from '$lib/components/SongChartPrototype.svelte'
	let { data }: { data: PageData } = $props()
</script>

<!-- L'atelier : la feuille se lit dans l'onglet « Feuille » du morceau. -->
<svelte:head><title>{data.sheet ? 'Modifier' : 'Créer'} la feuille — {data.song.title}</title></svelte:head>
{#key data.song.id}
	<SongChartPrototype
		songId={data.song.id}
		songTitle={data.song.title}
		songLyrics={data.song.lyrics}
		songMusicNotes={data.song.music_notes}
		initialSheet={data.sheet}
		withGrid={data.with_grid}
	>
		{#snippet breadcrumb()}
			<nav class="breadcrumb" aria-label="Fil d’Ariane"><a href="/songs">Morceaux</a> / <a href="/songs/{data.song.id}#feuille">{data.song.title}</a> / <span>{data.sheet ? 'Modifier' : 'Créer'} la feuille</span></nav>
		{/snippet}
	</SongChartPrototype>
{/key}
