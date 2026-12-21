<script lang="ts">
	import type { Snippet } from 'svelte'

	// Bandeau « Pochette » d'un morceau, frère de celui d'une session (`.sleeve-banner`,
	// src/app.css). Une session a son vinyle ; un morceau a un paysage au crépuscule. Une
	// pochette déposée prend sa place : floutée en fond, nette à droite, comme un album.
	let { kicker, title, meta, coverUrl, actions }: {
		kicker: string; title: string; meta: string[]; coverUrl: string | null; actions?: Snippet
	} = $props()
	let failed = $state(false)
	const cover = $derived(coverUrl && !failed ? coverUrl : null)
</script>

<header class="sleeve-banner song-sleeve" class:has-cover={cover}>
	{#if cover}
		<img class="backdrop" src={cover} alt="" onerror={() => (failed = true)} />
		<img class="art" src={cover} alt="" />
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
	<div class="shade"></div>
	<div class="kicker">{kicker}</div>
	<h1>{title}</h1>
	{#if meta.length}<p class="meta">{meta.join(' · ')}</p>{/if}
	<div class="actions">{@render actions?.()}</div>
</header>

<style>
	.landscape, .backdrop, .shade { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2; }
	.landscape { left: auto; width: min(100%, 64rem); }
	.backdrop { object-fit: cover; filter: blur(28px) saturate(1.2); transform: scale(1.25); }
	.shade { z-index: -1; background: linear-gradient(90deg, #351e38 18%, #351e38cc 42%, transparent 70%); }
	.has-cover .shade { background: linear-gradient(90deg, #2a1830f2 30%, #2a1830b3 60%, #2a183066); }
	/* Calée dans la hauteur du bandeau, et le texte s'arrête avant elle : rien ne s'y pose. */
	.art {
		position: absolute; z-index: -1; right: clamp(1.15rem, 3vw, 2rem); top: 50%; transform: translateY(-50%);
		height: min(calc(100% - 2.5rem), 15rem); aspect-ratio: 1; object-fit: cover; border-radius: var(--radius-md);
		box-shadow: 0 18px 40px #0008;
	}
	.has-cover { padding-right: clamp(10rem, 30%, 19rem); }
	.kicker { font-weight: 700; font-size: .75rem; letter-spacing: .12em; text-transform: uppercase; color: #ffdab7; }
	h1 {
		margin: .5rem 0 .6rem; color: inherit; font-size: clamp(1.8rem, 5vw, 3.4rem); line-height: 1.02;
		letter-spacing: -.04em; max-width: 62%; text-wrap: balance;
	}
	.meta { margin: 0; font-size: var(--text-base); text-shadow: 0 1px 4px #1d0f1b; max-width: 62%; }
	.actions { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; margin-top: 1.4rem; }
	.actions:empty { display: none; }
	.actions :global(.mh-secondary) {
		color: inherit; background: #21152399; order: 2; border: 1px solid #fff4;
		width: 44px; height: 44px; padding: 0; justify-content: center;
	}
	.actions :global(.mh-secondary:hover) { background: #211523; }
	.actions :global(.mh-label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.has-cover h1, .has-cover .meta { max-width: none; }
	@media (max-width: 640px) {
		h1, .meta { max-width: 72%; }
		/* Au téléphone, la pochette se range en haut à droite ; les boutons passent dessous. */
		.has-cover { padding-right: clamp(1.15rem, 3vw, 2rem); }
		.has-cover .kicker, .has-cover h1, .has-cover .meta { max-width: calc(100% - 6rem); }
		.art { top: 1.15rem; transform: none; height: 5rem; }
		.shade { background: linear-gradient(90deg, #351e38 25%, #351e38b3 60%, transparent); }
	}
</style>
