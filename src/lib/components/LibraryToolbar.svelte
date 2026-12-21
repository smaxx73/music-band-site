<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { LibraryViewChoice } from '$lib/library-view.svelte'
	import ViewToggle from './ViewToggle.svelte'

	// Chercher et filtrer dans une bibliothèque : le champ, puis les filtres en pastilles
	// avec leur nombre. `extra` prend place à côté du champ (un tri). Au téléphone, les
	// pastilles tiennent sur une ligne qui défile plutôt que de s'empiler.
	let {
		query = $bindable(''),
		filter = $bindable('all'),
		input = $bindable(null),
		placeholder, searchLabel, filters, choice, extra, onEscape
	}: {
		query?: string
		filter?: string
		/** Le champ, pour lui donner le focus. */
		input?: HTMLInputElement | null
		placeholder: string
		searchLabel: string
		filters: { value: string; label: string; count: number; dashed?: boolean }[]
		choice?: LibraryViewChoice
		extra?: Snippet
		/** Échap sur un champ déjà vide ; sur un champ rempli, le navigateur l'efface d'abord. */
		onEscape?: () => void
	} = $props()
</script>

<div class="toolbar" role="search">
	<input
		bind:this={input}
		bind:value={query}
		class="form-input search"
		type="search"
		{placeholder}
		aria-label={searchLabel}
		autocomplete="off"
		onkeydown={(e) => { if (e.key === 'Escape' && !query) onEscape?.() }}
	/>
	{#if extra || choice}
		<div class="tools">{@render extra?.()}{#if choice}<ViewToggle {choice} />{/if}</div>
	{/if}
	<div class="filters">
		{#each filters as f (f.value)}
			<button type="button" class="filter-pill" class:dashed={f.dashed} class:active={filter === f.value} aria-pressed={filter === f.value} onclick={() => (filter = f.value)}>
				{f.label} <span class="count">{f.count}</span>
			</button>
		{/each}
	</div>
</div>

<style>
	.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; margin-bottom: 1rem; }
	.search { flex: 1 1 16rem; min-width: 0; min-height: 42px; }
	.tools { display: flex; align-items: center; gap: .6rem; }
	.filters { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: .35rem; }
	.dashed:not(.active) { border-style: dashed; }
	.count { font-size: var(--text-2xs); font-weight: 700; opacity: .7; }
	@media (max-width: 640px) {
		.search { flex-basis: 100%; }
		.tools { flex: 1; justify-content: space-between; }
		.filters {
			flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none;
			margin-inline: -.75rem; padding-inline: .75rem;
		}
		.filters::-webkit-scrollbar { display: none; }
		.filters > * { flex-shrink: 0; }
	}
</style>
