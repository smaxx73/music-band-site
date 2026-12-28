<script lang="ts">
	import type { Snippet } from 'svelte'
	import { widestWordEm } from '$lib/display-title'

	// Bandeau « Pochette » : l'en-tête des pages d'un objet musical. Une seule structure —
	// surtitre, titre, précisions, commandes — et, par objet, une illustration qui le fait
	// reconnaître : le feuillet et le décor d'une session, le disque d'un morceau, la pile d'une
	// playlist. `backdrop` occupe tout le fond ; `art` est un visuel net, carré, à droite :
	// le texte s'arrête avant lui, et il monte en haut à droite au téléphone.
	//
	// Les commandes secondaires portent `mh-secondary` (et leur libellé `mh-label`) : des
	// outils, pas l'action de la page. Réduites à leur icône, elles se rangent à droite.
	let { kicker, title, compact = false, shadow = false, artShape = 'square', visualKey, backdrop, art, meta, actions }: {
		kicker: string
		title: string
		/** Titre moins grand : une phrase ou une date, plutôt qu'un nom. Un long titre l'est d'office. */
		compact?: boolean
		/** Ombre sous le texte : le fond est une photo, dont le ton n'est pas garanti. */
		shadow?: boolean
		/** Rond pour une personne ou un logo ; `free` pour un objet détouré, sans cadre ni ombre. */
		artShape?: 'square' | 'round' | 'free'
		/** `data-visual` : la clé qui relie `art` au même visuel dans une liste (src/lib/view-transition.ts). */
		visualKey?: string
		backdrop: Snippet
		art?: Snippet
		meta?: Snippet
		actions?: Snippet
	} = $props()
	const small = $derived(compact || title.length > 24)
</script>

<header class="sleeve-banner" class:compact={small} class:shadow class:has-art={art}>
	{@render backdrop()}
	{#if art}<div class="art {artShape}" data-visual={visualKey}>{@render art()}</div>{/if}
	<div class="kicker">{kicker}</div>
	<h1 style:--word={widestWordEm(title)}>{title}</h1>
	{#if meta}<div class="meta">{@render meta()}</div>{/if}
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
	.shadow { text-shadow: 0 1px 5px var(--sleeve-ink); }

	.kicker {
		font-weight: 700; font-size: var(--text-xs); letter-spacing: .12em; text-transform: uppercase;
		color: var(--sleeve-kicker);
	}

	/* Le titre occupe `--room` % du bandeau ; son mot le plus long doit y tenir sans se couper. */
	header { container-type: inline-size; --room: 62; }
	h1 {
		--largest: clamp(1.8rem, 5vw, 3.4rem);
		margin: .5rem 0 .6rem; color: inherit; font-size: min(var(--largest), calc(var(--room) * 1cqi / var(--word))); line-height: 1.02;
		letter-spacing: -.04em; max-width: calc(var(--room) * 1%); text-wrap: balance;
	}
	.compact h1 { margin: .7rem 0 1rem; --largest: clamp(1.6rem, 4vw, 2.6rem); line-height: 1.06; }

	.meta { max-width: 62%; font-size: var(--text-base); text-shadow: 0 1px 4px var(--sleeve-ink); }
	.compact .meta { max-width: none; font-size: var(--text-sm); }

	.actions { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; margin-top: 1.4rem; }
	.actions:empty { display: none; }
	.actions :global(.mh-secondary) {
		color: inherit; background: var(--sleeve-glass); order: 2; border: 1px solid var(--sleeve-edge);
		width: 44px; height: 44px; padding: 0; justify-content: center;
	}
	.actions :global(.mh-secondary:hover) { background: var(--sleeve-glass-hover); }
	/* Une commande à libellé, quand la page n'a rien à lire : l'orange reste à la lecture. */
	.actions :global(.sleeve-btn) {
		display: inline-flex; align-items: center; gap: .5rem; min-height: 44px; padding: 0 1.1rem;
		border: 1px solid var(--sleeve-edge); border-radius: var(--radius-pill); background: var(--sleeve-glass);
		color: inherit; font: inherit; font-size: var(--text-sm); font-weight: 600; text-decoration: none; cursor: pointer;
	}
	.actions :global(.sleeve-btn:hover) { background: var(--sleeve-glass-hover); }
	.actions :global(.mh-label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

	/* Calé dans la hauteur du bandeau, et le texte s'arrête avant : rien ne s'y pose. */
	.art {
		position: absolute; z-index: -1; right: clamp(1.15rem, 3vw, 2rem); top: 50%; transform: translateY(-50%);
		height: min(calc(100% - 2.5rem), var(--art)); aspect-ratio: 1; border-radius: var(--radius-md); overflow: hidden;
		box-shadow: 0 18px 40px rgb(0 0 0 / .53);
	}
	.art.round { border-radius: 50%; }
	.art.free { overflow: visible; box-shadow: none; }
	.has-art { --art: clamp(8rem, 24vw, 13rem); padding-right: calc(var(--art) + clamp(2.2rem, 5vw, 3.2rem)); }
	.has-art { --room: 100; }
	.has-art .meta { max-width: none; }

	@media (max-width: 640px) {
		header { --room: 78; }
		.meta { max-width: 78%; }
		.has-art { --room: 72; }
		.has-art { padding-right: clamp(1.15rem, 3vw, 2rem); }
		.has-art .kicker, .has-art h1, .has-art .meta { max-width: calc(100% - 6rem); }
		.art { top: 1.15rem; transform: none; height: 5rem; }
	}
</style>
