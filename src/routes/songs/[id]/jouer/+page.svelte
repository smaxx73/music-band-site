<script lang="ts">
	import type { PageData } from './$types'
	import SongPlay from '$lib/components/SongPlay.svelte'
	let { data }: { data: PageData } = $props()
</script>

<svelte:head><title>Jouer — {data.song.title}</title></svelte:head>
<!-- Écrite en mesures ou non, la feuille ne se mène pas pareil : l'écran repart de zéro si cela change. -->
{#key `${data.song.id}-${!!data.sheet?.beats.length}`}
	<SongPlay song={data.song} saved={data.saved} sheet={data.sheet} practice={data.practice} />
{/key}
