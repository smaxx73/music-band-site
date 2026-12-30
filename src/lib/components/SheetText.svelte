<!-- La feuille de répétition d'un morceau, à lire là où on l'écoute : page d'une prise, playlist. Le texte
     seul ; ses réglages, le pupitre et les mini-partitions sont dans l'onglet « Feuille » du morceau. -->
<script lang="ts">
	import { fullChart } from '$lib/chordpro'
	import { readMeasuredSheet, withoutVariants } from '$lib/measured-sheet'
	import type { SheetContent } from '$lib/types'

	let { songId, sheet, notes = null }: { songId: number; sheet: SheetContent | null; /** Notes de jeu de la fiche. */ notes?: string | null } = $props()

	const blocks = $derived((sheet?.manifest ?? []).map((block) => ({ ...block, source: sheet?.contents[block.id] ?? '' })))
	const measured = $derived(readMeasuredSheet(blocks.filter((block) => block.type === 'chordpro')))
</script>

{#each blocks as block (block.id)}
	{#if block.type === 'notation'}
		<p class="score"><a href="/songs/{songId}#feuille">{block.label || 'Mini-partition'} : voir la partition</a></p>
	{:else}
		{#if blocks.length > 1 && block.label}<p class="label">{block.label}</p>{/if}
		{#each fullChart(withoutVariants(block.source, measured)) as section}
			{#if section.heading !== null}<h3>{section.heading}</h3>{/if}
			{#each section.lines as line}
				{#if line.kind === 'bars'}
					<p class="bars">{#each line.bars as bar}<span class="bar">{#each bar as chord}<b>{chord}</b>{:else}<span aria-label="même accord">%</span>{/each}</span>{/each}</p>
				{:else if line.kind === 'words'}
					<p class="line">{#each line.tokens as token}<span class="token">{#if line.chorded}<b>{token.chord ?? ' '}</b>{/if}<span>{token.text || ' '}</span></span>{/each}</p>
				{:else}<div class="gap"></div>{/if}
			{/each}
		{/each}
	{/if}
{/each}
{#if notes}
	{#if blocks.length}<p class="label">Notes de jeu</p>{/if}
	<p class="notes">{notes}</p>
{/if}

<style>
	p { margin: 0; }
	h3 { margin: .8rem 0 .25rem; color: var(--color-accent-dark); font-size: var(--text-xs); letter-spacing: .06em; text-transform: uppercase; }
	h3:first-child { margin-top: 0; }
	.label { margin: .9rem 0 .35rem; font-size: var(--text-sm); font-weight: 600; }
	.label:first-child { margin-top: 0; }
	.line, .notes { line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; }
	.token { display: inline-flex; flex-direction: column; vertical-align: bottom; max-width: 100%; }
	b { min-height: 1.15em; color: var(--color-accent-dark); font: 700 var(--text-xs)/1.2 ui-monospace, monospace; }
	.bars { display: flex; flex-wrap: wrap; margin: .15rem 0; }
	.bar { display: inline-flex; align-items: center; gap: 1ch; min-width: 3.2rem; padding: 0 .8rem 0 .5rem; border-left: 1px solid var(--color-mid); color: var(--color-text-secondary); font: 400 var(--text-xs)/1.5 ui-monospace, monospace; }
	.bar b { min-height: 0; line-height: inherit; }
	.gap { height: .6rem; }
</style>
