<!-- Vidéo de démonstration de l'accueil public : une image et un ▶ ; la vidéo n'est demandée
     qu'au clic. Deux montages, choisis à la largeur de l'écran : au téléphone, les textes du
     format paysage seraient illisibles. -->
<script lang="ts" module>
	export type DemoSource = { video: string; poster: string }

	// Une seule vidéo à la fois sur la page.
	let current: HTMLVideoElement | null = null
</script>

<script lang="ts">
	import { tick } from 'svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { player } from '$lib/player.svelte'

	let {
		title,
		duration,
		landscape,
		portrait
	}: { title: string; duration: string; landscape: DemoSource; portrait: DemoSource } = $props()

	// Même seuil que la <source> de l'image et que la règle du cadre, plus bas.
	const NARROW = '(max-width: 640px)'

	// Retenu au clic : tourner le téléphone ne doit pas changer la vidéo en cours.
	let format = $state<'landscape' | 'portrait' | null>(null)
	let video = $state<HTMLVideoElement>()

	async function start() {
		format = window.matchMedia(NARROW).matches ? 'portrait' : 'landscape'
		await tick()
		video?.focus()
		// Un refus du navigateur laisse ses commandes à l'écran : il suffit d'appuyer dessus.
		video?.play().catch(() => {})
	}

	function onplay(event: Event) {
		const started = event.currentTarget as HTMLVideoElement
		if (current !== started) current?.pause()
		current = started
		player.pause()
	}

	// La barre du bas reste là pour un membre connecté : la relancer fait taire la vidéo.
	$effect(() => {
		if (player.isPlaying) video?.pause()
	})

	$effect(() => () => {
		if (current === video) current = null
	})
</script>

<div class="demo {format ?? 'auto'}">
	{#if format}
		{@const source = format === 'portrait' ? portrait : landscape}
		<!-- Pas de sous-titres : aucune parole, tout le propos est écrit à l'image. -->
		<!-- svelte-ignore a11y_media_has_caption -->
		<video bind:this={video} src={source.video} poster={source.poster} controls playsinline aria-label={title} {onplay}></video>
	{:else}
		<button type="button" onclick={start} aria-label="Voir la vidéo « {title} » ({duration})">
			<picture>
				<source media={NARROW} srcset={portrait.poster} />
				<img src={landscape.poster} alt="" loading="lazy" />
			</picture>
			<span class="play"><Icon name="play" size="1.6rem" /></span>
			<span class="duration">{duration}</span>
		</button>
	{/if}
</div>

<style>
	.demo {
		width: 100%;
		aspect-ratio: 16 / 9;
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--sleeve-bg);
	}

	.demo.portrait { aspect-ratio: 9 / 16; max-width: 320px; margin-inline: auto; }

	@media (max-width: 640px) {
		.demo.auto { aspect-ratio: 9 / 16; max-width: 320px; margin-inline: auto; }
	}

	button {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		border: none;
		border-radius: inherit;
		background: none;
		cursor: pointer;
	}

	/* Le cadre coupe ce qui déborde : l'anneau de focus se dessine à l'intérieur. */
	button:focus-visible,
	video:focus-visible { outline-offset: -3px; }

	img,
	video {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	video { object-fit: contain; }

	.play {
		position: absolute;
		inset: 0;
		margin: auto;
		width: 72px;
		height: 72px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--color-accent-strong);
		color: #fff;
		box-shadow: var(--shadow-modal);
		transition: transform var(--motion-fast);
	}

	button:hover .play { transform: scale(1.08); }

	.duration {
		position: absolute;
		right: 0.75rem;
		bottom: 0.75rem;
		padding: 0.15rem 0.5rem;
		border-radius: var(--radius-pill);
		background: var(--sleeve-glass-hover);
		color: var(--sleeve-text);
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
	}

	@media (prefers-reduced-motion: reduce) {
		.play { transition: none; }
	}
</style>
