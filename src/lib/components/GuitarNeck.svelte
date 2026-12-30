<!-- Un manche de guitare à toucher : cases, cordes à vide ou non jouées, doigts, première case. -->
<script module lang="ts">
	import type { GuitarShape } from '$lib/chord-shapes'

	export type Draft = { base: number; frets: (number | null)[]; fingers: (number | null)[] }
	export const draftOf = (shape: GuitarShape | null): Draft => ({
		base: shape?.base ?? 1, frets: [...(shape?.frets ?? Array(6).fill(null))], fingers: [...(shape?.fingers ?? Array(6).fill(null))]
	})
</script>

<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'

	let { draft = $bindable(), onTouch }: { draft: Draft; onTouch: () => void } = $props()

	const STRINGS = ['mi grave', 'la', 'ré', 'sol', 'si', 'mi aigu']
	const ROWS = 5
	const LAST_BASE = 15

	function press(string: number, fret: number) {
		// Retoucher un point l'enlève : la corde sonne à vide.
		draft.frets[string] = draft.frets[string] === fret ? 0 : fret
		draft.fingers[string] = null
		onTouch()
	}
	function top(string: number) {
		draft.frets[string] = draft.frets[string] === 0 ? null : 0
		draft.fingers[string] = null
		onTouch()
	}
	function nextFinger(string: number) {
		const finger = draft.fingers[string]
		draft.fingers[string] = finger === null ? 1 : finger === 4 ? null : finger + 1
		onTouch()
	}
	function slide(by: number) {
		draft.base += by
		onTouch()
	}
</script>

<p>Touche une case pour y poser un doigt, le haut d’une corde pour la laisser à vide (○) ou ne pas la jouer (×).</p>
<div class="neck" role="group" aria-label="Manche, de la corde grave à l’aiguë">
	<span></span>
	{#each STRINGS as string, i}
		{@const fret = draft.frets[i]}
		<button type="button" class="top" aria-label="Corde de {string} : {fret === null ? 'non jouée' : fret === 0 ? 'à vide' : `case ${fret + draft.base - 1}`}. {fret === 0 ? 'Ne pas la jouer' : 'La laisser à vide'}" onclick={() => top(i)}>{fret === null ? '×' : fret === 0 ? '○' : ''}</button>
	{/each}
	{#each { length: ROWS } as _, row}
		<span class="fret">{draft.base + row}</span>
		{#each STRINGS as string, i}
			{@const on = draft.frets[i] === row + 1}
			<button type="button" class="cell" class:upper={row === 0} class:nut={row === 0 && draft.base === 1} class:first={i === 0} class:last={i === 5} aria-pressed={on} aria-label="Corde de {string}, case {draft.base + row}" onclick={() => press(i, row + 1)}>{#if on}<i>{draft.fingers[i] ?? ''}</i>{/if}</button>
		{/each}
	{/each}
	<span class="fret">Doigt</span>
	{#each STRINGS as string, i}
		<button type="button" class="finger" disabled={!draft.frets[i]} aria-label="Doigt sur la corde de {string} : {draft.fingers[i] ?? 'aucun'}" onclick={() => nextFinger(i)}>{draft.fingers[i] ?? '–'}</button>
	{/each}
</div>
<p>Le doigt change à chaque toucher, de 1 (index) à 4 (auriculaire). Le 1 sur plusieurs cordes d’une même case dessine un barré.</p>
<div class="move" role="group" aria-label="Déplacer la position sur le manche">
	<span>Première case : <b>{draft.base}</b></span>
	<button type="button" class="btn btn-secondary btn-icon" aria-label="Une case plus bas" disabled={draft.base === 1} onclick={() => slide(-1)}><Icon name="minus" /></button>
	<button type="button" class="btn btn-secondary btn-icon" aria-label="Une case plus haut" disabled={draft.base === LAST_BASE} onclick={() => slide(1)}><Icon name="plus" /></button>
</div>

<style>
	p { margin: 0 0 .6rem; color: var(--color-text-secondary); font-size: var(--text-xs); line-height: 1.45; }
	.neck { display: grid; grid-template-columns: 2.6rem repeat(6, minmax(2.125rem, 2.9rem)); margin-bottom: .6rem; }
	.neck button { min-height: 2.125rem; padding: 0; border: 0; background: none; color: var(--color-text); font: inherit; cursor: pointer; }
	.top { font-size: 1.15rem !important; line-height: 1; }
	.fret { align-self: center; color: var(--color-text-secondary); font-size: var(--text-xs); }
	/* La corde passe au milieu de la case, la frette en bas. */
	.neck .cell { position: relative; height: 2.4rem; background: linear-gradient(var(--color-mid), var(--color-mid)) center / 1px 100% no-repeat; }
	.cell::before { content: ''; position: absolute; inset: auto 0 0; border-bottom: 1px solid var(--color-mid); }
	.cell.upper::after { content: ''; position: absolute; inset: 0 0 auto; border-top: 1px solid var(--color-mid); }
	.cell.nut::after { border-top: 4px solid var(--color-text); }
	.cell.first::before, .cell.first::after { left: 50%; }
	.cell.last::before, .cell.last::after { right: 50%; }
	/* Au doigt, un survol collant laisserait une case teintée. */
	@media (hover: hover) { .cell:hover { background-color: var(--color-bg-subtle); } }
	.cell i { position: relative; z-index: 1; display: grid; place-items: center; width: 1.65rem; height: 1.65rem; margin: auto; border-radius: 50%; background: var(--color-primary); color: var(--color-bg); font-size: var(--text-sm); font-style: normal; font-weight: 700; }
	.neck .finger { margin: .35rem .15rem 0; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: var(--text-sm); }
	.neck .finger:disabled { opacity: var(--disabled-opacity); cursor: default; }

	.move { display: flex; align-items: center; gap: .5rem; font-size: var(--text-sm); }
</style>
