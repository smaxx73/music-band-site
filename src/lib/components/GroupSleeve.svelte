<script lang="ts">
	import type { Snippet } from 'svelte'
	import { groupLogoUrl, groupPhotoUrl } from '$lib/types'
	import { SESSION_PHOTO_VEIL } from '$lib/session-photo'
	import SleeveBackdrop from './SleeveBackdrop.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau du groupe : sa photo sous un voile, ou le vinyle qui porte son nom ; son logo
	// en pastille. Le logo laisse la place au vinyle quand il n'y a pas de photo.
	let { id, name, photoVersion, logoVersion, facts, actions }: {
		id: number; name: string; photoVersion: number | null; logoVersion: number | null; facts: string; actions?: Snippet
	} = $props()
</script>

{#snippet logo()}<img src={groupLogoUrl(id, logoVersion!)} alt="" />{/snippet}

<SleeveBanner kicker="Groupe" title={name} artShape="round" shadow={photoVersion !== null} art={logoVersion !== null ? logo : undefined} {actions}>
	{#snippet backdrop()}
		<!-- Sans photo, le logo devient l'étiquette du vinyle : le disque se centre dessus. -->
		<div class="backdrop" class:labelled={photoVersion === null && logoVersion !== null}>
		<SleeveBackdrop
			photoUrl={photoVersion !== null ? groupPhotoUrl(id, photoVersion) : null}
			veil={SESSION_PHOTO_VEIL.default}
			groupName={name}
		/>
		</div>
	{/snippet}
	{#snippet meta()}{facts}{/snippet}
</SleeveBanner>

<style>
	.labelled { --disc: clamp(20rem, 46vw, 30rem); }
	.labelled :global(.disc) { width: var(--disc); right: calc(clamp(1.15rem, 3vw, 2rem) + var(--art) / 2 - var(--disc) / 2); }
	.labelled :global(.disc span) { font-size: 0; }
	/* De quoi loger le logo à sa pleine taille, sur laquelle le disque est centré. */
	.labelled { height: calc(var(--art) - 6.5rem); }
	@media (max-width: 640px) {
		.labelled { height: auto; --disc: 13rem; }
		.labelled :global(.disc) { top: 3.65rem; right: calc(3.65rem - var(--disc) / 2); }
	}
	/* Fond blanc : un logo à fond transparent s'y lit comme dans l'aperçu d'un lien. */
	img { display: block; width: 100%; height: 100%; object-fit: cover; background: #fff; }
</style>
