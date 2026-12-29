<!-- Le morceau d'un coup d'œil : une bande par section, à sa durée. Toucher une section y va, si la grille a des instants. -->
<script lang="ts">
	import { partSpans, partTint, partTitles, type GridV1 } from '$lib/recording-grid'
	import { formatTimecode } from '$lib/youtube'

	let { grid, time = -1, onseek }: { grid: GridV1; time?: number; onseek?: (seconds: number) => void } = $props()

	const spans = $derived(partSpans(grid))
	const titles = $derived(partTitles(grid))
	const now = $derived(Math.round(time * 1000))
	/** « Couplet 2 » → « C2 », « Interlude » → « Int » : ce qui tient au téléphone. */
	const short = (title: string) => title.replace(/^(\p{L}+)/u, (word) => (/^in[ts]/i.test(word) ? word.slice(0, 3) : word.charAt(0))).replace(/\s+/g, '').slice(0, 3)
</script>

<div class="structure" role="group" aria-label="Structure du morceau">
	{#each spans as part (part.id)}
		{@const title = titles.get(part.id) ?? part.label}
		{@const suggested = part.review === 'suggested'}
		<svelte:element
			this={onseek ? 'button' : 'div'}
			type={onseek ? 'button' : undefined}
			role={onseek ? undefined : 'img'}
			class={['block', partTint(part.label), { suggested }]}
			style:flex-grow={part.end_ms - part.start_ms}
			aria-current={now >= part.start_ms && now < part.end_ms ? 'true' : undefined}
			aria-label={`${title}${onseek ? `, à ${formatTimecode(part.start_ms / 1000)}` : ''}${suggested ? ', à valider' : ''}`}
			title={`${title}${suggested ? ' ?' : ''}${onseek ? ` · ${formatTimecode(part.start_ms / 1000)}` : ''}`}
			onclick={onseek && (() => onseek(part.start_ms / 1000))}
		><span class="long">{title}</span><span class="abbr">{short(title)}</span></svelte:element>
	{/each}
</div>

<style>
	.structure {
		container-type: inline-size;
		display: flex;
		gap: 2px;
		padding: var(--space-2) var(--space-2) 0;
	}
	.block {
		flex: 1 1 0;
		min-width: 16px;
		height: 36px;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--tint);
		border-radius: var(--radius-sm);
		background: var(--tint);
		color: #fff;
		font: inherit;
		font-size: var(--text-2xs);
		font-weight: 600;
		white-space: nowrap;
		text-align: center;
	}
	button.block { cursor: pointer; }
	div.block { line-height: 34px; }
	.block.suggested { border-style: dashed; background: transparent; color: var(--tint-deep); }
	.block[aria-current] { box-shadow: 0 3px 0 var(--color-accent); }
	.long { display: none; }
	@container (min-width: 760px) {
		.block { padding: 0 2px; font-size: var(--text-xs); text-overflow: ellipsis; }
		.long { display: inline; }
		.abbr { display: none; }
	}
</style>
