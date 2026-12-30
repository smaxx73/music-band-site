<!-- Les accords d'une feuille et leur schéma de guitare : celui qu'elle écrit, sinon le classique. En toucher un l'ouvre. -->
<script lang="ts">
	import ChordDiagram from '$lib/components/ChordDiagram.svelte'
	import ChordEditor from '$lib/components/ChordEditor.svelte'
	import type { ChordFix } from '$lib/chord-correction'
	import { guitarShape } from '$lib/chord-shapes'
	import type { MeasuredSheet } from '$lib/measured-sheet'
	import { showChord } from '$lib/recording-grid'

	let { sheet, onFix }: { sheet: MeasuredSheet; onFix: (symbol: string, fix: ChordFix) => void } = $props()

	/** Ceux du morceau, puis ceux que la feuille dessine sans les jouer. */
	const chords = $derived([...new Set([...sheet.beats.filter((symbol) => symbol !== null && symbol !== 'N') as string[], ...Object.keys(sheet.shapes.guitar)])])
	let editing = $state<string | null>(null)
</script>

{#if chords.length}
<section class="shapes" aria-labelledby="guitar-shapes">
	<h3 id="guitar-shapes">Accords du morceau</h3>
	<p>Touche un accord pour choisir ou dessiner sa position à la guitare, ou pour le renommer partout.</p>
	<div class="tiles">
		{#each chords as symbol (symbol)}
			{@const shape = guitarShape(symbol, sheet.shapes)}
			<button type="button" onclick={() => (editing = symbol)}>
				<b>{showChord(sheet.shapes.names[symbol] ?? symbol)}</b>
				<span class="drawing">{#if shape}<ChordDiagram {symbol} guitar={shape} />{:else}?{/if}</span>
				<small>{sheet.shapes.guitar[symbol] ? 'choisi' : shape ? 'classique' : 'à dessiner'}</small>
			</button>
		{/each}
	</div>
</section>
{/if}

{#if editing !== null}
	{@const symbol = editing}
	<ChordEditor {sheet} {symbol} drawing saveLabel="Écrire dans la feuille" onClose={() => (editing = null)} onSave={(fix) => { onFix(symbol, fix); editing = null }} />
{/if}

<style>
	.shapes { margin: 0 1rem 1rem; }
	h3 { margin: 0; font-size: var(--text-sm); }
	p { margin: .15rem 0 .5rem; color: var(--color-text-secondary); font-size: var(--text-xs); line-height: 1.45; }
	.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(4.75rem, 1fr)); gap: .4rem; }
	button { display: flex; flex-direction: column; align-items: center; gap: .15rem; padding: .4rem .3rem; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; cursor: pointer; }
	button:hover { background: var(--color-bg-subtle); }
	b { font-size: var(--text-sm); }
	small { color: var(--color-text-secondary); font-size: var(--text-2xs); }
	.drawing { display: grid; place-items: center; width: 3.6rem; height: 3.4rem; color: var(--color-text-secondary); }
</style>
