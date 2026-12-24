<script lang="ts">
	import Icon from './Icon.svelte'

	// L'emplacement vide d'une bibliothèque : une carte en pointillés, au format de ses
	// voisines, qui en crée une nouvelle. Le pendant de `.list-add-row` pour une liste de
	// pistes. En tête, pas en queue : la bibliothèque va du plus récent au plus ancien, et
	// c'est le seul bouton de création de la page.
	let { label, onclick, poster = false }: {
		label: string
		onclick: () => void
		/** Même format que les `LibraryCard` voisines. */
		poster?: boolean
	} = $props()
</script>

<li class:poster>
	<button type="button" {onclick}>
		<span class="slot"><Icon name="plus" size="1.4rem" /></span>
		<span class="label">{label}</span>
	</button>
</li>

<style>
	li { min-width: 0; }
	button {
		display: flex; width: 100%; padding: 0; border: 0; border-radius: var(--radius-xl); background: none;
		color: var(--color-text-secondary); font: inherit; font-weight: 600; line-height: 1.25; text-align: left; cursor: pointer;
	}
	.slot {
		display: grid; place-items: center; flex-shrink: 0;
		border: 1.5px dashed currentColor; border-radius: var(--radius-xl); transition: background var(--motion-fast);
	}

	:global(.library.grid) button { flex-direction: column; gap: .6rem; }
	:global(.library.grid) .slot { width: 100%; aspect-ratio: 1; }
	:global(.library.grid) .poster .slot { aspect-ratio: 3 / 4; }

	:global(.library.list) li { border-bottom: 1px solid var(--color-border-light); }
	:global(.library.list) button { align-items: center; gap: .9rem; padding: .55rem .3rem; }
	:global(.library.list) .slot { width: 52px; height: 52px; border-radius: var(--radius-lg); }
	:global(.library.list) .poster .slot { width: 45px; height: 60px; }

	@media (hover: hover) {
		button:hover { color: var(--color-accent-dark); }
		button:hover .slot { background: var(--color-bg-subtle); }
	}
</style>
