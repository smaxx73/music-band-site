<script lang="ts">
	import { player, type PlayerTrack } from '$lib/player.svelte'
	import Icon from './Icon.svelte'
	import RoundPlayButton from '$lib/components/RoundPlayButton.svelte'

	let { tracks, label, full = false, series = false }: { tracks: PlayerTrack[]; label: string; full?: boolean; series?: boolean } = $props()

	// Le bouton suit la série qu'il a lancée : pause tant qu'une de ses prises joue,
	// reprise si l'une d'elles est en pause, sinon on repart de la première.
	const seriesId = $derived(series ? (full ? 'session:' : 'song:') + tracks.map(t => t.recordingId).join(',') : null)
	const current = $derived((!series || seriesId === player.seriesId) && tracks.some(t => player.isCurrent(t)))
	const playing = $derived(current && player.isPlaying)

	function onclick() {
		if (playing) player.pause()
		else if (current) player.play()
		else player.playAll(tracks, seriesId)
	}
</script>

{#if tracks.length > 0}
	{#if full}
		<button class="btn" {onclick} title={label}>
			<Icon name={playing ? 'pause' : 'play'} /> {playing ? 'Pause' : current ? 'Reprendre' : 'Tout écouter'}
		</button>
	{:else}
		<RoundPlayButton {playing} {label} {onclick} />
	{/if}
{/if}

<style>
	button.btn { background: #ff895c; color: #30180f; border-radius: var(--radius-pill); font-weight: 700; }
	button.btn:hover { background: #ffa47c; }
</style>
