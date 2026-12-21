<script lang="ts">
	import { onMount } from 'svelte'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import { formatTimecode } from '$lib/youtube'
	import { loadWaveBars } from '$lib/wave-bars'

	let { track }: { track: RecordingTrack } = $props()
	let container: HTMLDivElement
	let bars = $state<number[]>([])
	let duration = $state(0)
	const current = $derived(player.isCurrent(track))
	const position = $derived(current ? player.currentTime : 0)

	// Ne demander que les crêtes visibles : un premier calcul peut nécessiter ffmpeg.
	onMount(() => {
		let alive = true
		const observer = new IntersectionObserver(async entries => {
			if (!entries.some(entry => entry.isIntersecting)) return
			observer.disconnect()
			const wave = await loadWaveBars(track.recordingId, 140, track.durationS)
			// La lecture reste possible sans aperçu.
			if (alive && wave) { bars = wave.bars; duration = wave.duration }
		})
		observer.observe(container)
		return () => { alive = false; observer.disconnect() }
	})

	function seek(seconds: number) {
		if (!current) player.load(track, true)
		player.seek(seconds)
	}
</script>

<div bind:this={container} class="wave">
	{#if bars.length && duration > 0}
		{#each bars as height, i}
			<span style:height="{height}%" class:played={i / bars.length < position / duration}></span>
		{/each}
		<input type="range" min="0" max={duration} step="0.1" value={position}
			aria-label="Position dans {track.songTitle}, prise {track.take}"
			aria-valuetext={formatTimecode(position)} oninput={e => seek(e.currentTarget.valueAsNumber)} />
	{/if}
</div>

<style>
	.wave { display: flex; position: relative; align-items: center; gap: 1px; min-height: 1px; }
	.wave:has(input) { height: 2.6rem; }
	.wave:focus-within { outline: 2px solid var(--color-accent); }
	span { flex: 1; background: var(--color-text-muted); opacity: .58; border-radius: 2px; }
	.played { background: var(--color-accent); opacity: 1; }
	input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; margin: 0; }
</style>
