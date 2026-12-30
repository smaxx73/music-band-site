<script lang="ts">
	import type { PageData } from './$types'
	import SongPractice from '$lib/components/SongPractice.svelte'
	let { data }: { data: PageData } = $props()
</script>

<svelte:head><title>Travailler — {data.song.title}</title></svelte:head>
{#key data.song.id}
	<SongPractice song={data.song} saved={data.saved} sheet={data.sheet} practice={data.practice} />
{/key}
