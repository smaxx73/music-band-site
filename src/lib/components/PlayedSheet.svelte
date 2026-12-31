<!--
	Une feuille écrite en mesures, section par section, qui avance avec la musique : la ligne et l'accord en
	cours s'allument. Dans « Jouer » et sur la page d'une prise. `--scale` règle la taille du texte.
	Qui l'affiche donne le temps, et fait défiler jusqu'à `.line[aria-current]`.
-->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import type { SheetView } from '$lib/chordpro'
	import { lineText, type MeasuredSheet, type SheetChord, type SheetLine } from '$lib/measured-sheet'
	import { barsBetween, lineAt, placedLines, type TakeTiming } from '$lib/practice'
	import { partTint, showChord } from '$lib/recording-grid'

	let { sheet, beat, timing = null, named, view = 'all', onpick, fix = null, choices = null }: {
		sheet: MeasuredSheet
		/** Le temps en cours ; -1 avant le premier. */
		beat: number
		/** La prise suivie : ce qu'elle ne joue pas est grisé. */
		timing?: TakeTiming | null
		/** Le nom d'un accord, dans le ton où on le lit. */
		named: (symbol: string | null) => string | null
		view?: SheetView
		/** Toucher une ligne ; sans lui, elles ne se touchent pas. */
		onpick?: (line: number) => void
		/** En correction, ce sont les accords qui se touchent, plus la ligne. `shifted` : la ligne qu'on décale. */
		fix?: { busy: boolean; shifted: number; onchord: (chord: SheetChord, section: number) => void; onshift: (line: number) => void } | null
		/** En correction, les mesures où le groupe a un accord à choisir ; `true` : c'est fait. `open` : celles qu'on regarde. */
		choices?: { bars: ReadonlyMap<number, boolean>; open: ReadonlySet<number> } | null
	} = $props()
	const bars = $derived(sheet.bars.map((from, i) => ({ from, to: sheet.bars[i + 1] ?? sheet.beats.length, i })))
	/** « ? » à choisir, « ✓ » choisi, sous cet accord. */
	const markOf = (chord: SheetChord) => {
		const under = choices ? bars.filter(({ from, to, i }) => from < chord.at + chord.beats && to > chord.at && choices.bars.has(i)) : []
		return under.length ? { settled: under.every(({ i }) => choices!.bars.get(i)), opened: under.some(({ i }) => choices!.open.has(i)) } : null
	}

	const starts = $derived(new Set(sheet.bars))
	const lines = $derived(placedLines(sheet))
	const current = $derived(lineAt(lines, beat))
	const isPlayed = (section: number) => !timing || timing.played[section]
</script>

{#snippet chordCell(line: SheetLine, k: number, here: boolean)}
	{@const chord = line.chords[k]}
	{@const next = line.chords[k + 1]?.text}
	<!-- Rien entre les balises : en affichage « Paroles », un espace couperait un mot à cheval sur deux accords, qui garde
	     ailleurs son trait d'union. -->
	<span class="name">{showChord(named(chord.symbol))}</span><span class="ticks" aria-hidden="true">{#each { length: chord.beats } as _, b}<i class={{ bar: starts.has(chord.at + b), done: here && chord.at + b <= beat }}></i>{/each}</span>{#if !line.under && chord.text}<span class="sung">{chord.text}{#if next && /\S$/.test(chord.text) && /^\S/.test(next)}<span class="hyphen">-</span>{/if}</span>{/if}
{/snippet}

{#snippet lineCells(line: SheetLine, index: number, here: boolean)}
	<span class="bars" style:--w="{Math.min(100, barsBetween(sheet, line.from, line.to) * 25)}%">
		{#if line.pickup.trim()}<span class="chord pickup"><span class="name">&nbsp;</span><span class="ticks"></span><span class="sung">{line.pickup}</span></span>{/if}{#each line.chords as chord, k}
			{@const now = here && beat >= chord.at && beat < chord.at + chord.beats}
			{@const mark = fix && markOf(chord)}
			{#if fix}<button type="button" class={['chord', mark && ['choice', mark]]} class:now style:--n={chord.beats} disabled={fix.busy} title={mark ? (mark.settled ? 'Choisi par le groupe' : 'Vous ne jouez pas toujours pareil ici') : undefined} onclick={() => fix.onchord(chord, lines[index].section)}>{@render chordCell(line, k, here)}</button>
			{:else}<span class="chord" class:now style:--n={chord.beats}>{@render chordCell(line, k, here)}</span>{/if}
		{/each}
	</span>
	{#if line.under}<span class="under">{line.under}</span>{/if}
{/snippet}

{#snippet sheetLine(line: SheetLine, index: number)}
	{@const here = index === current}
	{@const looks = ['line', { here, past: index < current, bare: !lineText(line), shifted: index === fix?.shifted }]}
	{#if fix}<div class={looks} aria-current={here ? 'true' : undefined}>
			<div class="cells">{@render lineCells(line, index, here)}</div>
			{#if lineText(line) && !fix.busy}<button type="button" class="btn btn-secondary btn-sm mover" onclick={() => fix.onshift(index)} title="Faire commencer ces paroles plus tôt ou plus tard" aria-label="Décaler « {lineText(line)} »"><Icon name="arrows-horizontal" /></button>{/if}
		</div>
	{:else}<button type="button" class={looks} aria-current={here ? 'true' : undefined} disabled={!onpick} onclick={() => onpick?.(index)}>{@render lineCells(line, index, here)}</button>{/if}
{/snippet}

<div class={['sheet', `view-${fix && view === 'lyrics' ? 'all' : view}`, { fixing: fix }]}>
	{#each sheet.sections as part, s}
		{@const first = lines.findIndex((item) => item.section === s)}
		{@const count = barsBetween(sheet, part.from, part.to)}
		<section class={[partTint(part.name), { skipped: !isPlayed(s) }]}>
			<h2><b>{part.name}</b> {count} mesure{count > 1 ? 's' : ''}{isPlayed(s) ? '' : timing?.loose[s] ? ' · pulsation trop libre dans cette prise pour la suivre ici' : ' · pas jouée dans cette prise'}</h2>
			{#if !part.lines.some(lineText)}<p class="instrumental">Instrumental</p>{/if}
			{#each part.lines as line, k}{@render sheetLine(line, first + k)}{/each}
		</section>
	{/each}
</div>

<style>
	.line, h2 { break-inside: avoid; }
	h2 { break-after: avoid; display: flex; align-items: baseline; gap: .5rem; margin: 1.75rem 0 .5rem; color: var(--color-text-secondary); font-size: var(--text-sm); font-weight: 400; }
	h2 b { padding: .1rem .5rem; border-radius: var(--radius-md); background: var(--tint); color: #fff; }
	:global(.paged) .sheet:first-child > section:first-child h2 { margin-top: 0; }
	.skipped .line { opacity: .45; }
	.line {
		display: block; width: 100%; padding: .5rem .6rem; border: 0; border-left: 4px solid transparent; border-radius: var(--radius-lg);
		background: none; color: inherit; font: inherit; font-size: calc(var(--text-lg) * var(--scale, 1)); line-height: 1.3; text-align: left; cursor: pointer;
		--tick: var(--color-border-light); --mark: var(--color-mid);
	}
	.line:disabled { cursor: default; }
	@media (hover: hover) { .line:not(:disabled):hover { background: var(--color-bg-muted); } }
	.line.here { border-left-color: var(--color-accent); background: var(--color-accent-light); --tick: color-mix(in srgb, var(--color-accent) 22%, var(--color-accent-light)); }
	.line.past { color: var(--color-text-secondary); --tick: var(--color-mid); }
	.bars { display: flex; flex-wrap: wrap; row-gap: 4px; width: fit-content; min-width: var(--w); max-width: 100%; }
	/* « Jouer » en colonnes : la ligne remplit la sienne. */
	:global(.paged) .bars { min-width: 100%; }
	/* La largeur dit la durée, tant que les mots tiennent. */
	.chord { flex: var(--n) 0 0; min-width: max-content; max-width: 100%; padding-right: 6px; }
	.chord.pickup { flex: none; }
	.name { display: inline-block; min-height: 1.4em; margin-left: -6px; padding: 0 6px; border-radius: var(--radius-md); color: var(--color-accent-dark); font-size: .85em; font-weight: 700; line-height: 1.4; }
	.past .name { color: inherit; }
	.chord.now .name { background: var(--color-accent-strong); color: #fff; }
	.ticks { display: flex; gap: 2px; align-items: end; height: 8px; margin: 2px 0 3px; }
	.ticks i { flex: 1; min-width: 3px; height: 3px; border-radius: 1px; background: var(--tick); }
	/* Le premier temps d'une mesure porte sa barre. */
	.ticks i.bar { height: 8px; border-radius: 0; background: linear-gradient(var(--mark), var(--mark)) left / 2px 100% no-repeat, linear-gradient(var(--tick), var(--tick)) bottom / 100% 3px no-repeat; }
	.ticks i.done { --tick: var(--color-accent-strong); --mark: var(--color-accent-strong); }
	.sung { white-space: pre; }
	.under { display: block; }
	.instrumental { display: none; margin: 0; color: var(--color-text-secondary); font-style: italic; }

	.view-lyrics :is(.name, .ticks, .hyphen, .bare), .view-chords :is(.sung, .under, .pickup) { display: none; }
	.view-lyrics .instrumental { display: block; }
	.view-lyrics :is(.bars, .chord) { display: inline; padding: 0; }

	.fixing .line { display: flex; align-items: center; gap: .5rem; cursor: default; }
	.cells { flex: 1; min-width: 0; }
	.mover { flex: none; min-width: 38px; min-height: 38px; padding: 0; justify-content: center; }
	.line.shifted { box-shadow: inset 0 0 0 2px var(--color-accent-dark); }
	button.chord:disabled { cursor: default; }
	@media (hover: hover) { .fixing .line:hover:not(.here) { background: none; } }
	/* Un bouton centre ce qu'il contient : sans paroles dessous, son accord descendrait. */
	.fixing .chord { display: flex; flex-direction: column; }
	button.chord { min-height: 2.125rem; margin: 0; padding: 0 6px 0 0; border: 0; border-radius: var(--radius-md); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
	button.chord .name { align-self: flex-start; box-sizing: border-box; min-width: 30px; text-align: center; box-shadow: inset 0 0 0 1px var(--color-accent-dark); }
	button.chord.now .name { box-shadow: none; }
	button.choice .name::after { content: ' ?'; font-weight: 800; }
	button.choice:not(.now) .name { background: var(--color-warning-bg); }
	button.choice.settled .name::after { content: ' ✓'; }
	button.choice.settled:not(.now) .name { background: none; }
	button.choice.opened .name { outline: 3px solid var(--color-accent); outline-offset: 1px; }
	@media (hover: hover) { button.chord:hover { background: var(--color-bg-muted); } .here button.chord:hover { background: var(--color-bg); } }

	@media (max-width: 640px) {
		.line { font-size: calc(var(--text-base) * var(--scale, 1)); }
		.bars { min-width: 100%; }
		.chord { padding-right: 4px; }
	}
</style>
