<!-- La feuille de répétition d'un morceau, à lire là où on l'écoute : page d'une prise, playlist, écran
     « Jouer ». Elle prend la taille du texte autour ; l'impression et l'atelier sont sur le morceau. -->
<script lang="ts">
	import AbcScore from '$lib/components/AbcScore.svelte'
	import { chartSections, chordRows, fullChart, lyricLines, transposeChord, type ChartLine, type ChartSection, type ChordRow, type LyricLine, type SheetView } from '$lib/chordpro'
	import { readMeasuredSheet, withoutVariants } from '$lib/measured-sheet'
	import type { SheetContent } from '$lib/types'

	let { songId, sheet, notes = null, view = 'all', semitones = 0, scores = false }: {
		songId: number
		sheet: SheetContent | null
		/** Notes de jeu de la fiche. */
		notes?: string | null
		view?: SheetView
		semitones?: number
		/** Graver les mini-partitions ici, plutôt que d'y renvoyer. */
		scores?: boolean
	} = $props()

	const sources = $derived((sheet?.manifest ?? []).map((block) => ({ ...block, source: sheet?.contents[block.id] ?? '' })))
	const measured = $derived(readMeasuredSheet(sources.filter((block) => block.type === 'chordpro')))
	const read = (source: string): ChartSection<LyricLine | ChordRow | ChartLine>[] =>
		view === 'lyrics' ? chartSections(lyricLines(source)) : view === 'chords' ? chartSections(chordRows(source)) : fullChart(source)
	// Un bloc à qui la vue ne laisse rien disparaît, titre compris ; une mini-partition est presque toujours instrumentale.
	const blocks = $derived(sources.map((block) => ({ ...block, sections: block.type === 'chordpro' ? read(withoutVariants(block.source, measured)) : [] }))
		.filter((block) => block.type === 'notation' ? view !== 'lyrics' : view === 'all' || block.sections.some((section) => section.lines.some((line) => line.kind !== 'empty'))))
</script>

{#snippet bars(cells: string[][])}
	{#each cells as cell}<span class="bar">{#each cell as chord}<b>{transposeChord(chord, semitones)}</b>{:else}<span aria-label="même accord">%</span>{/each}</span>{/each}
{/snippet}

{#each blocks as block (block.id)}
	{#if block.type === 'notation' && !scores}
		<p class="score"><a href="/songs/{songId}#feuille">{block.label || 'Mini-partition'} : voir la partition</a></p>
	{:else}
		{#if sources.length > 1 && block.label && block.label !== block.sections[0]?.heading}<p class="label">{block.label}</p>{/if}
		{#if block.type === 'notation'}<AbcScore source={block.source} {semitones} />{/if}
		{#each block.sections as section}
			{#if section.heading !== null}<h3>{section.heading}</h3>{/if}
			{#each section.lines as line}
				{#if line.kind === 'bars'}<p class="bars">{@render bars(line.bars)}</p>
				{:else if line.kind === 'chords'}
					<p class="bars">{#if line.bars}{@render bars(line.bars)}{:else}{#each line.chords as chord}<b class="alone">{transposeChord(chord, semitones)}</b>{/each}{/if}{#if line.repeat > 1}<span aria-label="{line.repeat} fois">×{line.repeat}</span>{/if}</p>
				{:else if line.kind === 'lyrics'}<p class="line">{line.text}</p>
				{:else if line.kind === 'words'}
					<p class="line">{#each line.tokens as token}<span class="token">{#if line.chorded}<b>{token.chord ? transposeChord(token.chord, semitones) : ' '}</b>{/if}<span>{token.text || ' '}</span></span>{/each}</p>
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
	h3 { margin: 1em 0 .3em; color: var(--color-accent-dark); font-size: .8em; letter-spacing: .06em; text-transform: uppercase; }
	h3, .label { break-after: avoid; }
	h3:first-child { margin-top: 0; }
	.label { margin: 1em 0 .4em; font-size: .95em; font-weight: 600; }
	.label:first-child { margin-top: 0; }
	.line, .bars { break-inside: avoid; }
	.line, .notes { line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; }
	.token { display: inline-flex; flex-direction: column; vertical-align: bottom; max-width: 100%; }
	b { min-height: 1.15em; color: var(--color-accent-dark); font: 700 .8em/1.2 ui-monospace, monospace; }
	.bars { display: flex; flex-wrap: wrap; align-items: center; margin: .15em 0; color: var(--color-text-secondary); }
	.bar { display: inline-flex; align-items: center; gap: 1ch; min-width: 3.2em; padding: 0 .8em 0 .5em; border-left: 1px solid var(--color-mid); font: 400 .85em/1.5 ui-monospace, monospace; }
	.bar b { min-height: 0; font-size: 1em; line-height: inherit; }
	/* Largeur fixe : les accords s'alignent d'une rangée à l'autre. */
	.alone { min-width: 4ch; padding-right: 1.5ch; font-size: .85em; }
	.gap { height: .6em; }
</style>
