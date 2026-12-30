<!-- Accords entendus dans une prise : une bande qui suit la lecture. Toucher un accord y va. -->
<script lang="ts">
	import { chordIndexAt, chordSpans, type HeardChord } from '$lib/chords'
	import { scrollBehavior } from '$lib/motion'

	let { chords, time, duration, onseek }: {
		chords: HeardChord[]
		time: number
		duration: number
		onseek: (seconds: number) => void
	} = $props()

	const spans = $derived(chordSpans(chords, duration))
	const bareFifths = $derived(chords.some(([, name]) => name?.endsWith('5')))
	const diminished = $derived(chords.some(([, name]) => name?.endsWith('°')))
	const current = $derived(chordIndexAt(chords, time))
	let strip = $state<HTMLElement | null>(null)

	// L'accord en cours reste au tiers de la bande : on lit surtout ceux qui viennent. Seule la
	// bande défile, jamais la page, et seulement au changement d'accord.
	$effect(() => {
		const block = strip?.children[Math.max(current, 0)] as HTMLElement | undefined
		if (!strip || !block) return
		strip.scrollTo({ left: block.offsetLeft - strip.clientWidth / 3, behavior: scrollBehavior() })
	})

	const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
</script>

<div class="strip" bind:this={strip} role="group" aria-label="Accords entendus, dans l'ordre">
	{#each spans as span, i (span.at)}
		<button
			type="button"
			class="chord"
			class:rest={!span.name}
			aria-current={i === current ? 'true' : undefined}
			aria-label={`${span.name ?? 'Pas d’accord'}, à ${clock(span.at)}`}
			title={clock(span.at)}
			style:--seconds={span.end - span.at}
			onclick={() => onseek(span.at)}
		>{span.name ?? '–'}</button>
	{/each}
</div>
{#if bareFifths}
	<p class="legend">« 5 » : la tierce ne s'entend pas assez pour dire majeur ou mineur.</p>
{/if}
{#if diminished}
	<p class="legend">« ° » : accord diminué. La septième, s'il y en a une, n'est pas écrite.</p>
{/if}

<style>
	.strip {
		position: relative;
		display: flex;
		gap: 3px;
		overflow-x: auto;
		padding: 3px;
		scrollbar-width: thin;
	}
	.legend {
		margin: 0;
		padding: 0.2rem 0.6rem 0.4rem;
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}
	/* La largeur dit la durée, sans qu'un accord de passage devienne intouchable. */
	.chord {
		flex: none;
		width: clamp(44px, calc(var(--seconds) * 26px), 150px);
		height: 44px;
		padding: 0 0.5rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-sm);
		background: var(--color-bg-subtle);
		color: var(--color-ink);
		font: inherit;
		font-size: var(--text-base);
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.chord.rest {
		color: var(--color-mid);
		font-weight: 400;
	}
	.chord[aria-current] {
		background: var(--color-primary);
		border-color: var(--color-primary);
		color: #fff;
	}
	@media (hover: hover) {
		.chord:not([aria-current]):hover { border-color: var(--color-accent); }
	}
</style>
