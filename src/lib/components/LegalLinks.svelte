<!-- Liens vers les pages légales : ils doivent être atteignables depuis toute page,
     connecté ou non (LCEN art. 6 III : mentions « directement et facilement accessibles »).
     `home` y ajoute la présentation publique (`/accueil`), pour la revoir une fois connecté. `origin` : le site des membres, depuis
     le domaine d'écoute public, qui ne sert pas ces pages. -->
<script lang="ts">
	let { compact = false, home = false, origin = '' }: { compact?: boolean; home?: boolean; origin?: string } = $props()
</script>

<nav class="legal-links" class:compact aria-label={home ? 'Présentation et informations légales' : 'Informations légales'}>
	{#if home}
		<a href="{origin}/accueil">Découvrir BandStash</a>
		<span aria-hidden="true">·</span>
	{/if}
	<a href="{origin}/mentions-legales">Mentions légales</a>
	<span aria-hidden="true">·</span>
	<a href="{origin}/confidentialite">Confidentialité</a>
</nav>

<style>
	.legal-links {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.25rem 0.5rem;
		margin-top: 2rem;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.legal-links a {
		color: inherit;
	}

	.legal-links.compact {
		justify-content: flex-start;
		margin-top: 0;
		font-size: var(--text-xs);
		color: inherit;  /* sur le fond encre de la barre latérale */
	}
</style>
