<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { PlayerTrack } from '$lib/player.svelte'
	import PlayAllButton from './PlayAllButton.svelte'

	// Un objet d'une bibliothèque, qu'on reconnaît à son visuel : le même que sur sa page.
	// Une carte en grille, une ligne en liste ; c'est le conteneur (`.library.grid` ou
	// `.library.list`, src/app.css) qui décide. Toute la carte mène à l'objet, et le ▶
	// passe au-dessus. Le visuel remplit un carré, ou une affiche avec `poster`.
	let { href, title, facts, description = null, badge, note, dimmed = false, visual, tracks = [], playLabel = '', follow, poster = false, free = false, visualKey }: {
		href: string
		title: string
		/** Une ligne de précisions sous le titre. */
		facts: string
		/** En liste seulement : la grille n'a pas la place. */
		description?: string | null
		badge?: Snippet
		/** Sous les précisions : un statut. */
		note?: Snippet
		dimmed?: boolean
		visual: Snippet
		tracks?: PlayerTrack[]
		playLabel?: string
		follow?: PlayerTrack[]
		poster?: boolean
		/** Objet détouré (pile d'une playlist) : ni cadre ni ombre. */
		free?: boolean
		/** `data-visual` : la même clé que sur le bandeau de l'objet, si son visuel y est le même. */
		visualKey?: string
	} = $props()
</script>

<li class="library-card" class:poster class:free class:dimmed>
	<div class="visual" data-visual={visualKey}>{@render visual()}</div>
	<div class="text">
		<a class="title" {href}>{title}</a>
		{#if description}<span class="description">{description}</span>{/if}
		<span class="facts">{facts}</span>
		{#if note}{@render note()}{/if}
	</div>
	{#if badge}<div class="badge-slot">{@render badge()}</div>{/if}
	{#if tracks.length}<div class="play"><PlayAllButton quiet {tracks} {follow} label={playLabel} /></div>{/if}
</li>

<style>
	.library-card { position: relative; min-width: 0; }
	.dimmed { opacity: .6; }
	.visual { overflow: hidden; border-radius: var(--radius-xl); }
	.title {
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
		color: var(--color-text); font-weight: 650; line-height: 1.25; text-decoration: none; overflow-wrap: anywhere;
	}
	.title::after { content: ''; position: absolute; inset: 0; border-radius: var(--radius-xl); }
	.title:focus-visible { outline: none; }
	.title:focus-visible::after { outline: 2px solid var(--color-accent); outline-offset: 3px; }
	.facts, .description { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.play, .badge-slot { position: relative; z-index: 1; }
	.badge-slot { pointer-events: none; }

	:global(.library.grid) .visual { aspect-ratio: 1; box-shadow: 0 1px 3px rgb(44 43 40 / .18); transition: box-shadow var(--motion-fast), transform var(--motion-fast); }
	:global(.library.grid) .poster .visual { aspect-ratio: 3 / 4; }
	:global(.library) .free .visual { overflow: visible; border-radius: 0; box-shadow: none; }
	:global(.library.grid) .text { display: flex; flex-direction: column; gap: .15rem; margin-top: .6rem; }
	:global(.library.grid) .description { display: none; }
	/* Sur le visuel, le ▶ prend un fond : l'image dessous n'a pas de ton garanti. */
	:global(.library.grid) .play { position: absolute; right: .5rem; top: 0; aspect-ratio: 1; width: calc(100% - .5rem); display: flex; align-items: flex-end; justify-content: flex-end; padding-bottom: .5rem; pointer-events: none; }
	:global(.library.grid) .play :global(button) { pointer-events: auto; background: var(--sleeve-action); color: var(--sleeve-action-text); box-shadow: 0 2px 10px rgb(0 0 0 / .35); }
	:global(.library.grid) .play :global(button:hover) { background: var(--sleeve-action-hover); }
	:global(.library.grid) .play :global(button::before) { display: none; }
	:global(.library.grid) .badge-slot { position: absolute; left: .5rem; top: .5rem; }

	:global(.library.list) .library-card { display: flex; align-items: center; gap: .9rem; padding: .55rem .3rem; border-bottom: 1px solid var(--color-border-light); }
	:global(.library.list) .visual { width: 52px; height: 52px; flex-shrink: 0; border-radius: var(--radius-lg); }
	:global(.library.list) .poster .visual { width: 45px; height: 60px; }
	:global(.library.list) .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
	:global(.library.list) .description { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	@media (hover: hover) {
		.library-card:hover .title { color: var(--color-accent-dark); }
		:global(.library.grid) .library-card:hover .visual { transform: translateY(-2px); }
		:global(.library.grid) .library-card:not(.free):hover .visual { box-shadow: 0 8px 20px rgb(44 43 40 / .22); }
	}
	@media (prefers-reduced-motion: reduce) { :global(.library.grid) .visual { transition: none; } }
</style>
