<script lang="ts">
	import type { Snippet } from 'svelte'
	import { avatarUrl } from '$lib/types'
	import { initialsOf } from './Avatar.svelte'
	import SleeveBanner from './SleeveBanner.svelte'
	import SongTile from './SongTile.svelte'

	// Bandeau d'un membre : son portrait, net à droite et flouté en fond, et ce qu'il joue.
	// Sans photo, ses initiales sur des arcs dans une teinte à lui. Le même sur sa fiche et
	// sur son profil, où il montre au membre ce que les autres voient.
	let { userId, name, version, kicker, facts, instruments, actions }: {
		userId: number; name: string; version: number | null | undefined
		kicker: string; facts: string; instruments: string[]; actions?: Snippet
	} = $props()
	let failed = $state(false)
	$effect(() => { void version; failed = false })
	const photo = $derived(version != null && !failed ? avatarUrl(userId, version, 'full') : null)
	// Décalé, pour qu'un membre et le morceau de même id n'aient pas la même teinte.
	const tile = $derived({ id: userId * 3 + 1, title: name, cover_version: null })
</script>

<SleeveBanner {kicker} title={name} artShape="round" {actions}>
	{#snippet backdrop()}
		{#if photo}<img class="blurred" src={photo} alt="" />{:else}<div class="arcs"><SongTile song={tile} /></div>{/if}
		<div class="shade"></div>
	{/snippet}
	{#snippet art()}
		{#if photo}
			<img class="portrait" src={photo} alt="" onerror={() => (failed = true)} />
		{:else}
			<span class="initials">{initialsOf(name)}</span>
		{/if}
	{/snippet}
	{#snippet meta()}
		<span class="facts">{facts}</span>
		{#if instruments.length}
			<span class="instruments">{#each instruments as instrument}<span>{instrument}</span>{/each}</span>
		{/if}
	{/snippet}
</SleeveBanner>

<style>
	.blurred, .arcs, .shade { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2; }
	.blurred { object-fit: cover; filter: blur(34px) saturate(1.2); transform: scale(1.3); }
	/* Fondus vers la gauche : sans cela, leur bord se lit comme une coupure. */
	.arcs { left: auto; width: 60%; opacity: .55; mask-image: linear-gradient(90deg, transparent, #000 55%); }
	.shade {
		z-index: -1;
		background: linear-gradient(90deg, var(--sleeve-bg-deep) 25%, color-mix(in srgb, var(--sleeve-bg-deep) 72%, transparent) 60%, color-mix(in srgb, var(--sleeve-bg-deep) 40%, transparent));
	}
	.portrait { display: block; width: 100%; height: 100%; object-fit: cover; }
	.initials {
		display: grid; place-items: center; width: 100%; height: 100%; container-type: size;
		background: var(--sleeve-kicker); color: var(--sleeve-bg); font-weight: 800; font-size: clamp(1.6rem, 6vw, 4rem); letter-spacing: -.03em;
	}
	.facts { display: block; font-size: var(--text-sm); }
	.instruments { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .7rem; }
	.instruments span { padding: .2rem .7rem; border: 1px solid var(--sleeve-edge); border-radius: var(--radius-pill); background: var(--sleeve-glass); font-size: var(--text-sm); font-weight: 600; }
</style>
