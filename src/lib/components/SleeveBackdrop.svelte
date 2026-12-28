<script lang="ts">
	import type { SessionType } from '$lib/types'
	import SessionScene from './SessionScene.svelte'
	import SleeveDisc from './SleeveDisc.svelte'

	// Fond des bandeaux « Pochette » (fiche session, prochaine activité, photo du groupe, écoute publique) : la
	// photo sous son voile. Sans photo, le décor du type de la session, ou sans type le vinyle au
	// nom du groupe (écoute publique). L'appelant porte `.sleeve-banner` (src/app.css).
	let { photoUrl, veil, type, groupName = null, groupLogo = null }: {
		photoUrl: string | null; veil: number; type?: SessionType
		/** Sur l'étiquette du vinyle ; le logo y remplace le nom. */
		groupName?: string | null
		groupLogo?: string | null
	} = $props()
</script>

{#if photoUrl}
	<img src={photoUrl} alt="" />
{:else if type}
	<div class="scene"><SessionScene {type} /></div>
{:else}
	<SleeveDisc label={groupName} logo={groupLogo} />
{/if}
<div class="shade" class:photo={photoUrl} class:over-scene={type} style:--veil={veil / 100}></div>

<style>
	img, .scene, .shade { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -2; }
	.shade { z-index: -1; background: linear-gradient(90deg, var(--sleeve-bg) 25%, color-mix(in srgb, var(--sleeve-bg) 87%, transparent) 50%, transparent 79%); }
	.shade.photo { background: linear-gradient(100deg, rgb(20 16 15 / var(--veil)), rgb(20 16 15 / calc(var(--veil) * .55))); }
	/* Le décor va jusque sous le texte : voile plus dense que pour un disque, calé à droite. */
	.shade.over-scene:not(.photo) { background: linear-gradient(90deg, var(--sleeve-bg) 32%, color-mix(in srgb, var(--sleeve-bg) 88%, transparent) 55%, transparent 82%); }
	@media (max-width: 640px) {
		.shade:not(.photo) { background: linear-gradient(0deg, var(--sleeve-bg) 5%, transparent 80%), linear-gradient(90deg, var(--sleeve-bg) 20%, color-mix(in srgb, var(--sleeve-bg) 74%, transparent) 58%, transparent); }
		.shade.over-scene:not(.photo) { background: linear-gradient(90deg, var(--sleeve-bg) 30%, color-mix(in srgb, var(--sleeve-bg) 62%, transparent)); }
	}
</style>
