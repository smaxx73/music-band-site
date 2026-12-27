<script lang="ts">
	import type { ActionData } from './$types'
	import AccessPage from '$lib/components/AccessPage.svelte'
	import Icon from '$lib/components/Icon.svelte'

	let { form }: { form: ActionData } = $props()
</script>

<svelte:head>
	<title>Connexion — BandStash</title>
</svelte:head>

<AccessPage title="Connexion">
	<form method="POST">
		{#if form?.error}
			<p class="message-error" role="alert">{form.error}</p>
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

	<a class="access-link" href="/mot-de-passe-oublie">Mot de passe oublié ?</a>
	<a class="link-more access-link discover" href="/accueil">Découvrir BandStash <Icon name="chevron-right" /></a>
</AccessPage>

<style>
	.discover { margin-top: 0; }
</style>
