<!--
	La grille d'une prise : quatre mesures par ligne, par section, la mesure en cours allumée.
	Affichage seul : elle reçoit une position et rend un instant à rejoindre. `whole` : la grille d'un
	morceau, tirée de sa référence ou de sa feuille. Elle n'a pas d'instants, et se montre en entier.
-->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import { scrollBehavior } from '$lib/motion'
	import { activeBar, meterLabel, needsReview, partSpans, partTint, partTitles, showChord, usualMeter, type Bar, type GridChord, type GridV1 } from '$lib/recording-grid'
	import type { BarDiff, Comparison } from '$lib/song-grid'
	import { formatTimecode } from '$lib/youtube'

	let { grid, time = -1, comparison = null, notes = null, selected = null, short = false, loopId = null, whole = false, skipped, onpick, onchord, onloop }: {
		grid: GridV1
		/** Position de lecture, en secondes. */
		time?: number
		/** Écarts avec la référence du morceau, à marquer sur les mesures. */
		comparison?: Comparison | null
		/** Un mot sous les accords d'une mesure, qui la signale : ce que d'autres prises y jouent. */
		notes?: ReadonlyMap<string, string> | null
		/** Mesure ouverte dans l'éditeur. */
		selected?: string | null
		/** Moins haute : un panneau de retouche tient dessous. */
		short?: boolean
		loopId?: string | null
		whole?: boolean
		/** Sections que la prise écoutée ne joue pas. */
		skipped?: ReadonlySet<string>
		onpick?: (bar: Bar) => void
		/** Ce sont les accords qui se touchent, plus les mesures. */
		onchord?: (bar: Bar, chord: GridChord) => void
		/** Section à répéter ; absent : pas de boucle. */
		onloop?: (part: { id: string; start_ms: number; end_ms: number }) => void
	} = $props()

	const current = $derived(activeBar(grid.bars, Math.round(time * 1000)))
	const groups = $derived.by(() => {
		const parts = partSpans(grid)
		const lead = parts[0]?.first ?? grid.bars.length
		return [...(lead > 0 ? [{ part: null, first: 0, last: lead - 1 }] : []), ...parts.map((part) => ({ part, first: part.first, last: part.last }))]
	})
	const titles = $derived(partTitles(grid))
	const usual = $derived(usualMeter(grid))
	/** « 2/4 » au milieu d'un morceau à 4/4 ; rien pour une mesure comme les autres. */
	const oddMeter = (bar: Bar) => bar.meter && meterLabel(bar.meter) !== usual ? meterLabel(bar.meter) : ''
	// Seules les mesures battues se comptent : une intro libre n'en a pas.
	const numbers = $derived.by(() => {
		let count = 0
		return grid.bars.map((bar) => (bar.meter ? ++count : 0))
	})

	let box = $state<HTMLElement | null>(null)
	// Seule la grille défile, jamais la page, et seulement au changement de mesure. Pendant une
	// retouche, elle reste où on la regarde.
	$effect(() => {
		const cell = box?.querySelector<HTMLElement>(`[data-rank="${current}"]`)
		if (!box || !cell || selected || whole) return
		const top = cell.offsetTop
		if (top < box.scrollTop + 30 || top + cell.offsetHeight * 2 > box.scrollTop + box.clientHeight)
			box.scrollTo({ top: top - box.clientHeight / 3, behavior: scrollBehavior() })
	})

	// L'éditeur s'ouvre ou passe à une autre mesure : elle reste en vue.
	$effect(() => {
		const cell = selected ? box?.querySelector<HTMLElement>('.bar.selected') : null
		if (!box || !cell) return
		if (cell.offsetTop < box.scrollTop || cell.offsetTop + cell.offsetHeight > box.scrollTop + box.clientHeight)
			box.scrollTo({ top: cell.offsetTop - box.clientHeight / 3 })
	})

	const say = (symbol: string | null) => symbol === 'N' ? 'pas d’accord' : (symbol ?? 'accord inconnu')
	const spoken = (bar: Bar) => bar.chords.map((chord) => say(chord.symbol)).join(', ')
	const holes = $derived(new Map(comparison?.missing.map((gap) => [gap.before, gap.bars])))
	const spokenDiff = (diff: BarDiff | undefined) => diff?.kind === 'extra' ? ', absente de la référence'
		: diff?.kind === 'changed' ? `, la référence dit ${diff.expected.map(say).join(', ')}` : ''
	const LISTED = 8
	const tag = $derived(onpick && !onchord ? 'button' : 'div')
	const timed = $derived(!!onpick && !whole)
</script>

<div class="grid-box" class:short class:whole bind:this={box}>
	{#each groups as { part, first, last } (part?.id ?? 'lead')}
		{#if part}
			<div class={['part', partTint(part.label)]}>
				<h3 class:suggested={part.review === 'suggested'}>{titles.get(part.id)}{part.review === 'suggested' ? ' ?' : ''}</h3>
				<span class="part-size">{last - first + 1} mes.{skipped?.has(part.id) ? ' · pas jouée dans cette prise' : ''}</span>
				{#if onloop}
					<button type="button" class="btn-link part-loop" aria-pressed={loopId === part.id} onclick={() => onloop(part)}>
						{loopId === part.id ? 'Arrêter la boucle' : 'En boucle'}
					</button>
				{/if}
			</div>
		{/if}
		<div class="bars" class:skipped={!!part && skipped?.has(part.id)}>
			{#each grid.bars.slice(first, last + 1) as bar, k (bar.id)}
				{@const i = first + k}
				{@const diff = comparison?.bars.get(bar.id)}
				{@const hole = holes.get(bar.id)}
				{@const note = notes?.get(bar.id)}
				{#if hole}
					<p class="hole">{hole.length > 1 ? `${hole.length} mesures de la référence absentes` : 'Une mesure de la référence absente'} :
						<span>{hole.slice(0, LISTED).map((chords) => chords.map(showChord).join(' ')).join(' | ')}{hole.length > LISTED ? ' …' : ''}</span></p>
				{/if}
				<svelte:element
					this={tag}
					type={tag === 'button' ? 'button' : undefined}
					role={onchord ? 'group' : onpick ? undefined : 'img'}
					class="bar"
					class:free={!bar.meter}
					class:differs={diff?.kind === 'changed' || diff?.kind === 'extra' || !!note}
					class:opens={bar.meter && i > first && !grid.bars[i - 1].meter}
					class:uncertain={bar.timing === 'uncertain'}
					class:selected={selected === bar.id}
					data-rank={i}
					aria-current={i === current ? 'true' : undefined}
					aria-label={`${numbers[i] ? `Mesure ${numbers[i]}${oddMeter(bar) ? `, à ${oddMeter(bar)}` : ''}` : 'Passage libre'} : ${spoken(bar)}${timed ? `, à ${formatTimecode(bar.start_ms / 1000)}` : ''}${needsReview(bar) ? ', à vérifier' : ''}${spokenDiff(diff)}${note ? `, ${note}` : ''}`}
					title={timed ? formatTimecode(bar.start_ms / 1000) : undefined}
					onclick={tag === 'button' ? () => onpick?.(bar) : undefined}
				>
					<span class="number">{numbers[i] || ''}{#if oddMeter(bar)}<b>{oddMeter(bar)}</b>{/if}</span>
					<span class="chords">
						{#each bar.chords as chord (chord.offset_ms)}
							{#if onchord}<button type="button" class="chord" onclick={() => onchord(bar, chord)}>{showChord(chord.symbol)}</button>
							{:else}<span class="chord" class:doubt={chord.alt && chord.review === 'suggested'} class:rest={!chord.symbol || chord.symbol === 'N'}>{showChord(chord.symbol)}</span>{/if}
						{/each}
						{#if diff?.kind === 'changed'}<span class="expected">réf. {diff.expected.map(showChord).join(' ')}</span>
						{:else if diff?.kind === 'extra'}<span class="expected">en plus</span>{/if}
						{#if note}<span class="expected">{note}</span>{/if}
					</span>
				</svelte:element>
			{/each}
		</div>
	{/each}
	{#if !grid.bars.length}
		<p class="nothing"><Icon name="info" size="0.85rem" /> Aucune mesure.</p>
	{/if}
</div>

<style>
	.grid-box {
		position: relative;
		max-height: min(26rem, 55vh);
		overflow-y: auto;
		padding: var(--space-2);
		scrollbar-width: thin;
	}
	/* En retouche, la mesure et son éditeur se voient ensemble. */
	.grid-box.short { max-height: min(12.5rem, 28vh); }
	.grid-box.whole { max-height: none; overflow: visible; }
	div.bar { cursor: default; }
	/* Lue de loin ou sur papier, l'accord grossit : le numéro garde sa place au-dessus. */
	.whole .bar { padding-top: 1.15rem; }
	.skipped { opacity: .45; }
	.part {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin: var(--space-2) 0 0.25rem;
	}
	.part h3 {
		margin: 0;
		padding: 0.1rem 0.5rem;
		border: 1px solid var(--tint);
		border-radius: var(--radius-sm);
		background: var(--tint);
		font-size: var(--text-sm);
		font-weight: 700;
		color: #fff;
	}
	/* Personne ne l'a confirmée : contour en tirets, sans aplat. */
	.part h3.suggested { border-style: dashed; background: transparent; color: var(--tint-deep); }
	.part-size { font-size: var(--text-xs); color: var(--color-text-secondary); }
	.part-loop { margin-left: auto; font-size: var(--text-xs); }
	.bars {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 3px;
	}
	.bar {
		position: relative;
		display: flex;
		align-items: center;
		min-height: 46px;
		padding: 0.7rem 0.35rem 0.25rem;
		border: 1px solid var(--color-border-light);
		border-left: 2px solid var(--color-mid);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		color: var(--color-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	/* Pas de barre de mesure là où rien ne bat, une barre en tirets là où elle est douteuse. */
	.bar.free { border-left: 1px solid var(--color-border-light); background: transparent; }
	/* La première mesure battue ouvre une ligne : les carrures se lisent d'aplomb. */
	.bar.opens { grid-column-start: 1; }
	.bar.uncertain { border-left-style: dashed; }
	.number {
		position: absolute;
		top: 2px;
		left: 5px;
		font-size: var(--text-2xs);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}
	.number b { margin-left: 0.4rem; font-weight: 700; }
	.chords {
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.55rem;
		width: 100%;
		font-size: var(--grid-text, var(--text-base));
		font-weight: 600;
		line-height: 1.25;
	}
	.chord { min-width: 0; overflow-wrap: anywhere; }
	button.chord {
		min-width: 34px;
		min-height: 34px;
		padding: 0 0.25rem;
		border: 1px solid var(--color-accent-dark);
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-accent-dark);
		font: inherit;
		cursor: pointer;
	}
	.bar[aria-current] button.chord { border-color: currentColor; color: inherit; }
	.chord.rest { color: var(--color-text-secondary); font-weight: 400; }
	.chord.doubt { text-decoration: underline dotted; text-underline-offset: 3px; text-decoration-color: var(--color-accent-dark); }
	.bar.differs { background: var(--color-warning-bg); border-color: var(--color-warning-border); padding-top: 1rem; }
	.expected { flex: 1 1 100%; font-size: var(--text-2xs); font-weight: 400; color: var(--color-warning-text); }
	.hole {
		grid-column: 1 / -1;
		margin: 0;
		padding: 0.3rem 0.5rem;
		border: 1px dashed var(--color-warning-border);
		border-radius: var(--radius-sm);
		font-size: var(--text-xs);
		color: var(--color-warning-text);
	}
	.hole span { font-weight: 600; }
	.bar.selected { outline: 2px solid var(--color-accent); outline-offset: -1px; }
	.bar[aria-current] { background: var(--grid-now, var(--color-primary)); border-color: var(--grid-now, var(--color-primary)); color: #fff; }
	.bar[aria-current] :is(.number, .rest, .expected) { color: var(--grid-now-soft, var(--color-on-ink)); }
	.bar[aria-current] .doubt { text-decoration-color: currentColor; }
	@media (hover: hover) {
		button.bar:not([aria-current]):hover { border-color: var(--color-accent); }
	}
	.nothing { margin: var(--space-2); font-size: var(--text-sm); color: var(--color-text-secondary); }
	@media (max-width: 640px) {
		.chords { font-size: var(--grid-text, var(--text-sm)); column-gap: 0.35rem; }
		.bar { padding-inline: 0.25rem; }
	}
	.part { break-after: avoid; }
	.bar { break-inside: avoid; }
	/* Le navigateur n'imprime pas les aplats : un titre blanc disparaîtrait. */
	@media print {
		.part h3 { padding-left: 0; border: 0; background: none; color: #000; }
		.bar { min-height: 0; border-color: #888; color: #000; }
		.whole .bar { padding-top: 4mm; }
		.whole .chords { font-size: 12pt; }
		.number, .part-size { color: #000; }
	}
</style>
