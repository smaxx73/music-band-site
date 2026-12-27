<!-- Page d'accès au compte : connexion, mot de passe oublié, nouveau mot de passe. Sans compte,
     elle porte seule la marque et les liens légaux ; connecté, l'application est déjà autour. -->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { page } from '$app/state'
	import LegalLinks from '$lib/components/LegalLinks.svelte'

	let { title, children }: { title: string; children: Snippet } = $props()
</script>

{#if page.data.user}
	<main class="page page-narrow">
		<h1>{title}</h1>
		<div class="access">{@render children()}</div>
	</main>
{:else}
	<main class="wrapper">
		<img src="/brand/bandstash.svg" alt="BandStash" class="logo" />
		<h1>{title}</h1>
		<div class="access">{@render children()}</div>
		<LegalLinks />
	</main>
{/if}

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 100vh;
		padding: 1.5rem;
	}

	.wrapper h1 {
		margin: 0 0 1.5rem;
		font-size: var(--text-xl);
		text-align: center;
	}

	.logo {
		display: block;
		width: min(280px, 78vw);
		height: auto;
		margin-bottom: 1.5rem;
	}

	.access {
		width: 300px;
		max-width: 100%;
	}

	.access :global(form) {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.access :global(p) { margin: 0 0 1rem; }
	.access :global(form p) { margin: 0; }

	.access :global(.btn) {
		padding: 0.625rem;
		font-size: var(--text-base);
	}

	.access :global(.access-link) {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		margin-top: 0.5rem;
		font-size: var(--text-sm);
	}
</style>
