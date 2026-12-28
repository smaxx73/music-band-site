<script lang="ts">
	import type { Snippet } from 'svelte'
	import { tintClass } from '$lib/songs'
	import { avatarUrl } from '$lib/types'
	import { initialsOf } from './Avatar.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau d'un membre : son portrait, net à droite et flouté en fond, et ce qu'il joue.
	// Sans photo, ses initiales sur un halo uni, dans une teinte à lui. Le même sur sa fiche et
	// sur son profil, où il montre au membre ce que les autres voient.
	let { userId, name, version, kicker, facts, instruments, actions }: {
		userId: number; name: string; version: number | null | undefined
		kicker: string; facts: string; instruments: string[]; actions?: Snippet
	} = $props()
	let failed = $state(false)
	$effect(() => { void version; failed = false })
	const photo = $derived(version != null && !failed ? avatarUrl(userId, version, 'full') : null)
	// Décalé, pour qu'un membre et le morceau de même id n'aient pas la même teinte.
	const tint = $derived(tintClass(userId * 3 + 1))
</script>

<SleeveBanner {kicker} title={name} artShape="round" {actions}>
	{#snippet backdrop()}
		{#if photo}<img class="blurred" src={photo} alt="" />{:else}<div class="halo {tint}"></div>{/if}
		<div class="shade" class:photo></div>
	{/snippet}
	{#snippet art()}
		{#if photo}
			<img class="portrait" src={photo} alt="" onerror={() => (failed = true)} />
		{:else}
			<span class="initials {tint}">{initialsOf(name)}</span>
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
	.blurred, .halo, .shade { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2; }
	.blurred { object-fit: cover; filter: blur(34px) saturate(1.2); transform: scale(1.3); }
	.halo { background: radial-gradient(60% 150% at 86% 50%, var(--tint), var(--tint-deep) 55%, transparent); }
	.shade { z-index: -1; background: linear-gradient(90deg, var(--sleeve-bg) 25%, transparent 70%); }
	.shade.photo {
		z-index: -1;
		background: linear-gradient(90deg, var(--sleeve-bg-deep) 25%, color-mix(in srgb, var(--sleeve-bg-deep) 72%, transparent) 60%, color-mix(in srgb, var(--sleeve-bg-deep) 40%, transparent));
	}
	.portrait { display: block; width: 100%; height: 100%; object-fit: cover; }
	.initials {
		display: grid; place-items: center; width: 100%; height: 100%; container-type: size;
		background: var(--tint-light); color: var(--sleeve-bg-deep); font-weight: 800; font-size: clamp(1.6rem, 6vw, 4rem); letter-spacing: -.03em;
	}
	.facts { display: block; font-size: var(--text-sm); }
	.instruments { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .7rem; }
	.instruments span { padding: .2rem .7rem; border: 1px solid var(--sleeve-edge); border-radius: var(--radius-pill); background: var(--sleeve-glass); font-size: var(--text-sm); font-weight: 600; }
</style>
