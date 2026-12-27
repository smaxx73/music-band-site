<!-- Page d'accueil publique : montrée sur "/" hors connexion, et toujours sur "/accueil".
     Hors connexion, le formulaire de connexion (celui de /login, même action) ne se
     déplie qu'après un clic sur "Se connecter" — la description reste visible avant.
     Connecté, on y arrive par « Découvrir BandStash », près des liens légaux (LegalLinks) : la page propose alors
     d'emblée le tableau de bord, plutôt que de laisser chercher la sortie dans le menu.
     Dessous, la présentation en vidéos (LandingTour) : le premier écran reste à la connexion. -->
<script lang="ts">
	import BandstashLogo from '$lib/components/BandstashLogo.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { enhance } from '$app/forms'
	import { page } from '$app/state'
	import LandingTour from '$lib/components/LandingTour.svelte'
	import LegalLinks from '$lib/components/LegalLinks.svelte'

	let {
		loggedIn = false,
		userName = null,
		groupName = null
	}: { loggedIn?: boolean; userName?: string | null; groupName?: string | null } = $props()

	let showLogin = $state(false)
</script>

<main class="landing">
	<div class="landing-hero">
		<BandstashLogo />
		<p class="landing-tagline">
			L'espace privé de votre groupe pour partager vos enregistrements de répétition,
			suivre vos morceaux et organiser vos sessions.
		</p>

		{#if loggedIn}
			{#if userName}
				<p class="landing-welcome">
					Connecté en tant que <strong>{userName}</strong>{#if groupName}, groupe <strong>{groupName}</strong>{/if}
				</p>
			{/if}
			<a href="/" class="btn btn-primary landing-cta">Aller au tableau de bord <Icon name="chevron-right" /></a>
		{:else}
			{#if !showLogin}
				<button type="button" class="btn btn-primary landing-cta" onclick={() => (showLogin = true)}>
					Se connecter
				</button>
			{:else}
				<form method="POST" action="/login" use:enhance class="landing-login-form">
					{#if page.form?.error}
						<p class="message-error">{page.form.error}</p>
					{/if}

					<label class="form-label">
						Pseudo
						<input class="form-input" type="text" name="nickname" required autocomplete="username" />
					</label>

					<label class="form-label">
						Mot de passe
						<input class="form-input" type="password" name="password" required autocomplete="current-password" />
					</label>

					<div class="landing-login-actions">
						<button type="button" class="btn btn-ghost btn-sm" onclick={() => (showLogin = false)}>Annuler</button>
						<button type="submit" class="btn btn-primary">Se connecter</button>
					</div>
					<a class="landing-forgot" href="/mot-de-passe-oublie">Mot de passe oublié ?</a>
				</form>
			{/if}
		{/if}

		<a class="landing-more" href="#decouvrir">Découvrir BandStash <Icon name="chevron-down" /></a>
	</div>

	<LandingTour {loggedIn} />
	<LegalLinks />
</main>

<style>
	.landing {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 0 1.5rem 2rem;
		text-align: center;
	}

	/* Presque toute la hauteur : la suite dépasse assez pour se deviner. */
	.landing-hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		width: 100%;
		min-height: 85svh;
		padding: 2rem 0;
	}

	.landing-more {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 44px;
		margin-top: 1rem;
		font-weight: 600;
		text-decoration: none;
	}

	.landing-more:hover { text-decoration: underline; }

	.landing-tagline {
		max-width: 32rem;
		margin: 0;
		color: var(--color-text-secondary);
	}

	.landing-welcome {
		margin: 0.5rem 0 0;
	}

	.landing-cta {
		margin-top: 0.5rem;
	}

	.landing-login-form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 280px;
		max-width: 100%;
		margin-top: 0.5rem;
		text-align: left;
	}

	.landing-forgot {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		font-size: var(--text-sm);
	}

	.landing-login-actions {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
</style>
