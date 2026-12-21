<script lang="ts">
	import { player, type PlayerTrack } from '$lib/player.svelte'
	import Icon from './Icon.svelte'
	import RoundPlayButton from '$lib/components/RoundPlayButton.svelte'

	let { tracks, label, full = false, series = false, quiet = false, follow }: {
		tracks: PlayerTrack[]; label: string; full?: boolean; series?: boolean
		// Rond cerclé, sans aplat : pour une liste où chaque ligne a le sien (vue session).
		quiet?: boolean
		/** Prises dont la lecture fait passer le bouton à « Pause », s'il n'en lance qu'une
		 *  partie : la ligne d'un groupe ne joue que sa prise représentative, mais une autre
		 *  prise du groupe lancée dépliée se met en pause depuis la même ligne. */
		follow?: PlayerTrack[]
	} = $props()

	// Pause tant qu'une de ses prises joue, d'où qu'on l'ait lancée : le bandeau de la
	// session et la ligne du morceau en cours disent ensemble ce qu'on entend. Reprise si
	// l'une d'elles est en pause, sinon on repart de la première.
	const seriesId = $derived(series ? (full ? 'session:' : 'song:') + tracks.map(t => t.recordingId).join(',') : null)
	const current = $derived((follow ?? tracks).some(t => player.isCurrent(t)))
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
	{:else if quiet}
		<button class="quiet" class:playing {onclick} title={playing ? 'Mettre en pause' : label} aria-label={playing ? 'Mettre en pause' : label}>
			<Icon name={playing ? 'pause' : 'play'} size="0.95rem" />
		</button>
	{:else}
		<RoundPlayButton {playing} {label} {onclick} />
	{/if}
{/if}

<style>
	button.btn { min-height: 44px; padding-inline: 1.1rem; background: var(--sleeve-action); color: var(--sleeve-action-text); border-radius: var(--radius-pill); font-weight: 700; }
	button.btn:hover { background: var(--sleeve-action-hover); }
	.quiet {
		width: 44px; height: 44px; flex-shrink: 0; display: grid; place-items: center; padding: 0;
		border: 0; background: transparent; color: var(--color-text); cursor: pointer; border-radius: 50%;
	}
	/* Le cercle est dessiné plus petit que la cible tactile. */
	.quiet::before { content: ''; position: absolute; width: 30px; height: 30px; border: 1.5px solid currentColor; border-radius: 50%; }
	.quiet { position: relative; }
	.quiet:hover { color: var(--color-accent-dark); }
	.quiet.playing { color: var(--color-accent-dark); }
	.quiet.playing::before { border-color: transparent; }
</style>
