<script lang="ts">
	import { onMount } from 'svelte'
	import { reveal } from '$lib/motion'
	import { player, type PlayerTrack } from '$lib/player.svelte'
	import Cassette from './Cassette.svelte'
	import Icon from './Icon.svelte'
	import SongCover from './SongCover.svelte'
	import TakeWave from './TakeWave.svelte'

	// Le volet du mini-lecteur. Sur ordinateur, la file d'attente, au-dessus de la barre. Au
	// téléphone, un lecteur plein écran : pochette, forme d'onde, commandes, file.
	let { href, place, total, onClose }: { href: string; place: string; total: number; onClose: () => void } = $props()

	let panel: HTMLElement
	onMount(() => {
		const opener = document.activeElement as HTMLElement | null
		panel.focus()
		return () => opener?.focus()
	})

	// Plein écran au téléphone, il monte du bas ; posé au-dessus de la barre ailleurs.
	const rise = (node: Element, { leaving = false } = {}) =>
		reveal(node, { ...(matchMedia('(max-width: 640px)').matches ? { y: '100%', duration: 250 } : { y: 8 }), leaving })

	const track = $derived(player.track)
	const title = (t: PlayerTrack) => (t.personal ? t.title : t.songTitle)
	const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
	const queueS = $derived(player.queue.reduce((n, t) => n + (t.durationS ?? 0), 0))
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onClose() }} />

<button type="button" class="veil" aria-label="Fermer" tabindex="-1" onclick={onClose}></button>
<div class="panel" role="dialog" aria-label="Lecteur et file d'attente" tabindex="-1" bind:this={panel} in:rise|global out:rise|global={{ leaving: true }}>
	<header>
		<h2>File d'attente</h2>
		<button type="button" class="round close" onclick={onClose} aria-label="Réduire le lecteur" title="Réduire"><Icon name="chevron-down" size="1.2rem" /></button>
	</header>

	{#if track}
		<div class="now">
			<div class="cover">
				{#if track.personal}<span class="personal"><Cassette seed={track.recordingId} title={track.title} playing={player.isPlaying} /></span>
				{:else}<SongCover songId={track.songId} title={track.songTitle} coverVersion={track.coverVersion} />{/if}
			</div>
			<div class="names">
				<a class="title" {href}>{title(track)}</a>
				<span class="place">{place}</span>
			</div>
			<div class="wave">
				{#if track.personal}
					<input type="range" min="0" max={total || 1} step="0.1" value={player.currentTime} oninput={(e) => player.seek(e.currentTarget.valueAsNumber)} aria-label="Position de lecture" />
				{:else}{#key track.recordingId}<TakeWave {track} />{/key}{/if}
				<div class="times"><span>{time(player.currentTime)}</span><span>{time(total)}</span></div>
			</div>
			<div class="transport">
				<button type="button" class="round" onclick={() => player.seek(0)} aria-label="Retour au début" title="Retour au début"><Icon name="skip-back" size="1.3rem" /></button>
				<button type="button" class="play" onclick={() => player.toggle()} aria-label={player.isPlaying ? 'Pause' : 'Lecture'}><Icon name={player.isPlaying ? 'pause' : 'play'} size="1.6rem" /></button>
				<button type="button" class="round" disabled={player.queue.length === 0} onclick={() => player.next()} aria-label="Piste suivante" title="Piste suivante"><Icon name="skip-forward" size="1.3rem" /></button>
			</div>
			<div class="links">
				<a {href}><Icon name="comment" size="1rem" /> {!track.personal ? 'Ouvrir la prise' : track.sharedBy ? 'Ouvrir la publication' : "Ouvrir l'enregistrement"}</a>
				<button type="button" onclick={() => { onClose(); player.close() }}><Icon name="close" size="1rem" /> Arrêter</button>
			</div>
		</div>
	{/if}

	{#if player.queue.length}
		<p class="up-next">À suivre · {player.queue.length}{#if queueS}{' · '}{Math.round(queueS / 60)} min{/if}</p>
		<ol>
			{#each player.queue as item, i (`${i}-${item.recordingId}`)}
				<li>
					<button type="button" onclick={() => player.jumpTo(i)}>
						{#if item.personal}<span class="dot"><Cassette seed={item.recordingId} /></span>
						{:else}<SongCover songId={item.songId} title={item.songTitle} size={38} coverVersion={item.coverVersion ?? null} />{/if}
						<span class="item"><strong>{title(item)}</strong>{#if !item.personal}<span>prise {item.take}</span>{/if}</span>
						{#if item.durationS}<span class="length">{time(item.durationS)}</span>{/if}
					</button>
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.veil { position: fixed; inset: 0 0 var(--mini-player-h) 0; border: 0; background: transparent; cursor: default; }
	.panel {
		position: absolute; right: 1rem; bottom: calc(100% + .5rem); width: 22rem; max-height: min(60vh, 32rem); overflow-y: auto;
		padding: .8rem; border: 1px solid rgb(255 255 255 / .1); border-radius: 1rem; background: var(--color-nav); color: #fff;
		box-shadow: 0 12px 40px rgb(0 0 0 / .4); --color-text-muted: var(--color-on-ink);
	}
	.panel:focus { outline: none; }
	header { display: flex; align-items: center; justify-content: space-between; }
	h2 { margin: 0 .4rem; font-size: var(--text-base); }
	.now { display: none; }
	.round {
		display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%;
		background: none; color: #fff; cursor: pointer;
	}
	.round:hover:not(:disabled) { background: rgb(255 255 255 / .1); }
	.round:disabled { opacity: .3; }
	.up-next { margin: .2rem .4rem .4rem; font-size: var(--text-sm); color: var(--color-on-ink); }
	ol { list-style: none; margin: 0; padding: 0; }
	li button {
		display: flex; align-items: center; gap: .7rem; width: 100%; min-height: 50px; padding: .3rem .4rem; border: 0;
		border-radius: var(--radius-xl); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
	}
	li button:hover { background: rgb(255 255 255 / .08); }
	.item { flex: 1; min-width: 0; display: flex; flex-direction: column; font-size: var(--text-sm); }
	.item strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.item span, .length { font-size: var(--text-xs); color: var(--color-on-ink); }
	.dot { display: grid; align-items: center; width: 38px; height: 38px; }

	@media (max-width: 640px) {
		.veil { display: none; }
		.panel {
			position: fixed; inset: 0; z-index: 130; width: auto; max-height: none; border: 0; border-radius: 0;
			padding: max(.6rem, env(safe-area-inset-top)) 1.2rem max(1.2rem, env(safe-area-inset-bottom));
			background: linear-gradient(180deg, var(--sleeve-bg), var(--color-nav) 65%); overscroll-behavior: contain;
		}
		h2 { visibility: hidden; }
		.now { display: flex; flex-direction: column; gap: 1.1rem; }
		.cover { width: min(66vw, 38vh); aspect-ratio: 1; margin: 0 auto; }
		.personal { display: grid; align-items: center; width: 100%; height: 100%; }
		.names { display: flex; flex-direction: column; text-align: center; }
		.title { color: #fff; font-size: var(--text-xl); font-weight: 700; line-height: 1.2; text-decoration: none; overflow-wrap: anywhere; }
		.place, .times { color: var(--color-on-ink); font-size: var(--text-sm); }
		.wave { min-height: 3.6rem; }
		.wave input { width: 100%; accent-color: var(--color-accent); }
		.times { display: flex; justify-content: space-between; margin-top: .3rem; font-variant-numeric: tabular-nums; }
		.transport { display: flex; align-items: center; justify-content: center; gap: 1.6rem; }
		.play { display: grid; place-items: center; width: 64px; height: 64px; border: 0; border-radius: 50%; background: var(--sleeve-action); color: var(--sleeve-action-text); }
		.links { display: flex; justify-content: center; gap: .6rem; }
		.links a, .links button {
			display: inline-flex; align-items: center; gap: .45rem; min-height: 44px; padding: 0 1rem; border: 1px solid var(--sleeve-edge);
			border-radius: var(--radius-pill); background: none; color: #fff; font: inherit; font-size: var(--text-sm); font-weight: 600; text-decoration: none;
		}
		.up-next { margin-top: 1.6rem; }
		/* La page derrière ne défile pas sous le lecteur plein écran. */
		:global(html:has(.mini-player .panel)) { overflow: hidden; }
	}
</style>
