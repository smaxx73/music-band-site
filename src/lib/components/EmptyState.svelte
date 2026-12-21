<script lang="ts">
	import type { Snippet } from 'svelte'
	import Icon from '$lib/components/Icon.svelte'
	import type { IconName } from '$lib/icons'

	// Une liste vide dit ce qui manque et propose de le faire, sur place : une phrase en
	// italique laissait chercher l'action ailleurs dans la page.
	//   block   : au centre d'une page ou d'une section (session sans prise, setlist vide)
	//   row     : sur une ligne, l'action à droite (liste d'une page qui a déjà son bouton)
	//   compact : encart d'un tableau de bord, le texte seul et un lien
	let {
		icon,
		title,
		text = null,
		layout = 'block',
		children
	}: {
		icon: IconName
		title: string
		text?: string | null
		layout?: 'block' | 'row' | 'compact'
		/** Les actions : boutons, ou un `.link-more` pour l'encart compact. */
		children?: Snippet
	} = $props()
</script>

<div class="empty-state {layout}">
	<span class="empty-icon" aria-hidden="true"><Icon name={icon} size={layout === 'compact' ? '0.95rem' : '1.2rem'} /></span>
	<div class="empty-body">
		<p class="empty-title">{title}</p>
		{#if text}<p class="empty-text">{text}</p>{/if}
	</div>
	{#if children}<div class="empty-actions">{@render children()}</div>{/if}
</div>

<style>
	.empty-state {
		display: flex;
		gap: var(--space-3);
		border: 1px dashed var(--color-border-input);
		border-radius: var(--radius-card);
		background: var(--color-bg);
	}

	.empty-icon {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 2.75rem;
		height: 2.75rem;
		border-radius: var(--radius-pill);
		background: var(--color-bg-subtle);
		color: var(--color-text-secondary);
	}

	.empty-body { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; }
	.empty-title { margin: 0; font-weight: 600; color: var(--color-text); }
	.empty-text { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.empty-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }

	.block {
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding: var(--space-8) var(--space-5);
	}
	.block .empty-text { max-width: 22rem; }
	.block .empty-actions { justify-content: center; margin-top: var(--space-2); }

	.row {
		align-items: center;
		flex-wrap: wrap;
		padding: var(--space-4) var(--space-5);
	}
	.row .empty-body { flex: 1 1 14rem; }

	/* Encart : une ligne, sans titre appuyé — le tableau de bord en aligne plusieurs. */
	.compact {
		align-items: center;
		flex-wrap: wrap;
		padding: var(--space-3) var(--space-4);
		border-style: solid;
		border-color: var(--color-border-light);
	}
	.compact .empty-icon { width: 2rem; height: 2rem; }
	.compact .empty-body { flex: 1 1 10rem; }
	.compact .empty-title { font-weight: 400; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.compact .empty-actions { font-size: var(--text-sm); }
</style>
