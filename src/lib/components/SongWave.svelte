<script lang="ts">
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import { loadWaveBars, type WaveBars } from '$lib/wave-bars'

	// Forme d'onde d'une ligne de morceau (vue session) : la prise qui joue, sinon celle que
	// la page désigne. Pur aperçu, sans déplacement : la ligne entière déplie le morceau, et
	// c'est sous la prise dépliée qu'on se déplace dans le son.
	let { track }: { track: RecordingTrack } = $props()
	let container: HTMLDivElement
	let visible = $state(false)
	let wave = $state<WaveBars | null>(null)
	const current = $derived(player.isCurrent(track))
	const progress = $derived(current && wave?.duration ? player.currentTime / wave.duration : 0)

	// Rien n'est demandé tant que la ligne est hors de l'écran, ou masquée (ligne étroite).
	$effect(() => {
		const observer = new IntersectionObserver(entries => {
			visible = entries.some(entry => entry.isIntersecting)
		})
		observer.observe(container)
		return () => observer.disconnect()
	})

	$effect(() => {
		if (!visible) return
		const { recordingId, durationS } = track
		let alive = true
		loadWaveBars(recordingId, 64, durationS).then(result => { if (alive) wave = result })
		return () => { alive = false }
	})
</script>

<div bind:this={container} class="song-wave" class:current aria-hidden="true">
	{#if wave}
		{#each wave.bars as height, i}
			<span style:height="{height}%" class:played={current && i / wave.bars.length <= progress}></span>
		{/each}
	{/if}
</div>

<style>
	.song-wave { display: flex; align-items: center; gap: 2px; height: 2.4rem; }
	span { flex: 1; min-width: 1px; background: var(--color-text-muted); opacity: .45; border-radius: 1px; }
	.current span { background: var(--color-accent); opacity: .4; }
	.current .played { opacity: 1; }
</style>
