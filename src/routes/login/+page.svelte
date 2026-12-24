<script lang="ts">
	import type { ActionData } from './$types'
	import Icon from '$lib/components/Icon.svelte'
	import LegalLinks from '$lib/components/LegalLinks.svelte'

	let { form }: { form: ActionData } = $props()
</script>

<svelte:head>
	<title>Connexion — BandStash</title>
</svelte:head>

<div class="wrapper">
	<img src="/brand/bandstash.svg" alt="BandStash" class="login-logo" />
	<h1>Connexion</h1>

	<form method="POST">
		{#if form?.error}
			<p class="message-error">{form.error}</p>
		{/if}

		<label class="form-label">
			Pseudo
			<input class="form-input" type="text" name="nickname" required autocomplete="username" />
		</label>

		<label class="form-label">
			Mot de passe
			<input class="form-input" type="password" name="password" required autocomplete="current-password" />
		</label>

		<button type="submit" class="btn btn-primary">Se connecter</button>
	</form>

	<a class="link-more discover" href="/accueil">Découvrir BandStash <Icon name="chevron-right" /></a>

	<LegalLinks />
</div>

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 100vh;
	}

	h1 {
		margin: 0 0 2rem;
		font-size: var(--text-xl);
	}

	.login-logo {
		display: block;
		width: min(280px, 78vw);
		height: auto;
		margin-bottom: 1.5rem;
	}

	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 280px;
	}

	.discover {
		min-height: 44px;
		margin-top: 1rem;
		font-size: var(--text-sm);
	}

	.btn {
		padding: 0.625rem;
		font-size: var(--text-base);
	}
</style>
