<script lang="ts">
	import type { Snippet } from 'svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau d'un morceau. Une session a son vinyle ; un morceau a un paysage au
	// crépuscule. Une pochette déposée prend sa place : floutée en fond, nette à droite,
	// comme un album.
	let { kicker, title, meta: facts, coverUrl, compact = false, visualKey, actions }: {
		kicker: string; title: string; meta: string[]; coverUrl: string | null; compact?: boolean; visualKey?: string; actions?: Snippet
	} = $props()
	let failed = $state(false)
	const cover = $derived(coverUrl && !failed ? coverUrl : null)
	// La vignette que la liste vient de montrer, dessous le temps que la grande image arrive : même
	// adresse que dans `SongCover`, donc déjà en cache.
	const thumb = $derived(cover?.replace('/cover?', '/cover?size=thumb&'))
</script>

{#snippet art()}<img class="cover" src={cover} alt="" style:background-image="url({thumb})" />{/snippet}
{#snippet meta()}{facts.join(' · ')}{/snippet}

<SleeveBanner {kicker} {title} {compact} {visualKey} {actions} art={cover ? art : undefined} meta={facts.length ? meta : undefined}>
	{#snippet backdrop()}
	{#if cover}
		<img class="blurred" src={cover} alt="" onerror={() => (failed = true)} />
	{:else}
		<svg class="landscape" viewBox="0 0 800 320" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
			<defs>
				<linearGradient id="song-sky" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#351e38" />
					<stop offset=".55" stop-color="#6e2f4a" />
					<stop offset="1" stop-color="#a64a4e" />
				</linearGradient>
				<linearGradient id="song-sun" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#ffe7a8" />
					<stop offset="1" stop-color="#f7b56d" />
				</linearGradient>
				<linearGradient id="song-river" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#ffb070" />
					<stop offset="1" stop-color="#f0743f" />
				</linearGradient>
				<!-- Le soleil se couche en bandes : chaque rayure laisse voir le ciel. -->
				<mask id="song-sun-stripes">
					<rect width="800" height="400" fill="#fff" />
					{#each [0, 1, 2, 3, 4, 5] as i}
						<rect x="440" y={192 + i * 16} width="320" height={2 + i * 1.6} fill="#000" />
					{/each}
				</mask>
			</defs>
			<rect width="800" height="320" fill="url(#song-sky)" />
			<!-- Dessiné sur 400 de haut, remonté pour tenir dans un bandeau plus allongé. -->
			<g transform="translate(0 -80)">
			{#each [[300, 40], [372, 92], [470, 30], [520, 118], [742, 62], [770, 140], [660, 22], [410, 150]] as [x, y]}
				<circle cx={x} cy={y} r="1.6" fill="#fff4dd" opacity=".75" />
			{/each}
			<circle cx="600" cy="215" r="112" fill="url(#song-sun)" mask="url(#song-sun-stripes)" />
			<path d="M180 400 L330 225 L420 300 L520 190 L610 270 L690 215 L800 285 L800 400 Z" fill="#7b3450" opacity=".85" />
			<path d="M120 400 L270 285 L380 345 L470 268 L560 330 L660 262 L800 330 L800 400 Z" fill="#5a2744" />
			<path d="M200 400 L360 352 L520 372 L640 340 L800 368 L800 400 Z" fill="#3c1d35" />
			<path d="M585 318 L640 318 L575 345 L660 360 L560 380 L640 400 L520 400 L585 378 L520 362 L590 342 L545 330 Z" fill="url(#song-river)" />
			{#each [[250, 400, 22, 70], [282, 400, 16, 52], [318, 400, 20, 64], [712, 400, 22, 88], [744, 400, 18, 66], [772, 400, 24, 96], [690, 400, 14, 48]] as [x, y, w, h]}
				<path d="M{x} {y - h} L{x + w / 2} {y} L{x - w / 2} {y} Z" fill="#26132a" />
			{/each}
			</g>
		</svg>
	{/if}
	<div class="shade" class:over-cover={cover}></div>
	{/snippet}
</SleeveBanner>

<style>
	.landscape, .blurred, .shade { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2; }
	.landscape { left: auto; width: min(100%, 64rem); }
	.blurred { object-fit: cover; filter: blur(28px) saturate(1.2); transform: scale(1.25); }
	.cover { display: block; width: 100%; height: 100%; object-fit: cover; background-size: cover; background-position: center; }
	.shade {
		z-index: -1;
		background: linear-gradient(90deg, var(--sleeve-bg) 18%, color-mix(in srgb, var(--sleeve-bg) 80%, transparent) 42%, transparent 70%);
	}
	@media (max-width: 640px) {
		.shade { background: linear-gradient(90deg, var(--sleeve-bg) 25%, color-mix(in srgb, var(--sleeve-bg) 70%, transparent) 60%, transparent); }
	}
	.shade.over-cover {
		background: linear-gradient(90deg, color-mix(in srgb, var(--sleeve-bg-deep) 95%, transparent) 30%,
			color-mix(in srgb, var(--sleeve-bg-deep) 70%, transparent) 60%, color-mix(in srgb, var(--sleeve-bg-deep) 40%, transparent));
	}
</style>
