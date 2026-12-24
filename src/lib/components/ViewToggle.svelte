<script lang="ts">
	import type { LibraryView, LibraryViewChoice } from '$lib/library-view.svelte'
	import { fadeChange } from '$lib/view-transition'
	import Icon from './Icon.svelte'

	let { choice }: { choice: LibraryViewChoice } = $props()
	const pick = (view: LibraryView) => { if (choice.view !== view) fadeChange(() => choice.set(view)) }
</script>

<div class="toggle" role="group" aria-label="Affichage">
	<button type="button" aria-pressed={choice.view === 'grid'} title="Grille" aria-label="Grille" onclick={() => pick('grid')}>
		<Icon name="grid" size="1rem" />
	</button>
	<button type="button" aria-pressed={choice.view === 'list'} title="Liste" aria-label="Liste" onclick={() => pick('list')}>
		<Icon name="menu" size="1rem" />
	</button>
</div>

<style>
	.toggle { display: inline-flex; padding: 3px; border-radius: var(--radius-xl); background: var(--color-bg-muted); }
	button {
		display: grid; place-items: center; width: 40px; height: 36px; border: 0; border-radius: var(--radius-lg);
		background: none; color: var(--color-text-secondary); cursor: pointer;
	}
	button[aria-pressed=true] { background: var(--color-bg); color: var(--color-text); box-shadow: 0 1px 2px rgb(44 43 40 / .15); }
</style>
