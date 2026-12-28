<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { GroupEmblem as Emblem } from '$lib/group-emblem'
	import { groupLogoUrl, groupPhotoUrl } from '$lib/types'
	import { SESSION_PHOTO_VEIL } from '$lib/session-photo'
	import GroupEmblem from './GroupEmblem.svelte'
	import SleeveBackdrop from './SleeveBackdrop.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau du groupe : sa photo sous un voile, et son logo en pastille. Sans photo, le visuel
	// choisi par son admin, qui porte le logo ou le nom.
	let { id, name, shortName = null, emblem, photoVersion, logoVersion, facts, actions }: {
		id: number; name: string; shortName?: string | null; emblem: Emblem
		photoVersion: number | null; logoVersion: number | null; facts: string; actions?: Snippet
	} = $props()
	const logoUrl = $derived(logoVersion !== null ? groupLogoUrl(id, logoVersion) : null)
</script>

{#snippet meta()}{facts}{/snippet}

{#if photoVersion !== null}
	{#snippet logo()}<img src={logoUrl} alt="" />{/snippet}
	<SleeveBanner kicker="Groupe" title={name} artShape="round" shadow art={logoUrl ? logo : undefined} {meta} {actions}>
		{#snippet backdrop()}<SleeveBackdrop photoUrl={groupPhotoUrl(id, photoVersion)} veil={SESSION_PHOTO_VEIL.default} />{/snippet}
	</SleeveBanner>
{:else}
	<SleeveBanner kicker="Groupe" title={name} artShape="free" {meta} {actions}>
		{#snippet backdrop()}<div class="sleeve-halo"></div>{/snippet}
		{#snippet art()}<GroupEmblem {emblem} name={shortName ?? name} logo={logoUrl} />{/snippet}
	</SleeveBanner>
{/if}

<style>
	/* Fond blanc : un logo à fond transparent s'y lit comme dans l'aperçu d'un lien. */
	img { display: block; width: 100%; height: 100%; object-fit: cover; background: #fff; }
</style>
