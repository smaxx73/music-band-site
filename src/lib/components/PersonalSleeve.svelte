<script lang="ts">
	import type { Snippet } from 'svelte'
	import Cassette from './Cassette.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	// Bandeau de l'espace perso et de ses enregistrements : la cassette. Le surtitre rappelle
	// que rien ici n'est au groupe.
	let { kicker, title, seed, label = '', playing = false, visualKey, meta, actions }: {
		kicker: string; title: string; seed: number; label?: string; playing?: boolean; visualKey?: string; meta: Snippet; actions?: Snippet
	} = $props()
</script>

<SleeveBanner {kicker} {title} artShape="free" {visualKey} {meta} {actions}>
	{#snippet backdrop()}<div class="glow"></div>{/snippet}
	{#snippet art()}<div class="tape"><Cassette {seed} title={label} {playing} /></div>{/snippet}
</SleeveBanner>

<style>
	.glow {
		position: absolute; inset: 0; z-index: -2;
		background: radial-gradient(60% 120% at 88% 50%, #7a4a3a, transparent 70%), linear-gradient(90deg, var(--sleeve-bg-deep), var(--sleeve-bg));
	}
	.tape { display: grid; align-items: center; height: 100%; transform: rotate(-5deg); filter: drop-shadow(0 12px 18px rgb(0 0 0 / .45)); }
</style>
