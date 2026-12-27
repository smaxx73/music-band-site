<script lang="ts">
	import type { ActionData, PageData } from './$types'
	import { enhance } from '$app/forms'
	import AccessPage from '$lib/components/AccessPage.svelte'
	import { MIN_PASSWORD_LENGTH } from '$lib/password'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	let sending = $state(false)
	const changedFor = $derived(form && 'nickname' in form ? form.nickname : null)
	const error = $derived(form && 'error' in form ? form.error : null)
</script>

<svelte:head>
	<title>Nouveau mot de passe — BandStash</title>
</svelte:head>

<AccessPage title="Nouveau mot de passe">
	{#if changedFor}
		<div class="message-success" role="status">
			<span>C'est fait. Connecte-toi avec ton pseudo <strong>{changedFor}</strong> et ton nouveau mot de passe.</span>
		</div>
		{#if data.user}
			<!-- Une autre session de ce navigateur, sur un autre compte, reste ouverte. -->
			<a class="access-link" href="/">Aller au tableau de bord</a>
		{:else}
			<a class="btn btn-primary next" href="/login">Se connecter</a>
		{/if}
	{:else if data.nickname}
		<p>Pour ton compte <strong>{data.nickname}</strong>. Tes appareils connectés seront déconnectés.</p>
		<form
			method="POST"
			use:enhance={() => {
				sending = true
				return async ({ update }) => {
					await update({ reset: false })
					sending = false
				}
			}}
		>
			{#if error}
				<p class="message-error" role="alert">{error}</p>
			{/if}
			<!-- Pour le gestionnaire de mots de passe : il sait alors de quel compte il s'agit. -->
			<input type="hidden" name="username" autocomplete="username" value={data.nickname} />
			<label class="form-label">
				Nouveau mot de passe
				<input class="form-input" type="password" name="new_password" required minlength={MIN_PASSWORD_LENGTH} autocomplete="new-password" />
				<span class="form-hint">{MIN_PASSWORD_LENGTH} caractères au moins. Une phrase facile à retenir convient très bien.</span>
			</label>
			<label class="form-label">
				Confirmer le mot de passe
				<input class="form-input" type="password" name="confirm_password" required minlength={MIN_PASSWORD_LENGTH} autocomplete="new-password" />
			</label>
			<button type="submit" class="btn btn-primary" disabled={sending}>Changer le mot de passe</button>
		</form>
	{:else}
		<p>Ce lien n'est plus valable : il a déjà servi, il est trop ancien, ou un autre l'a remplacé.</p>
		<a class="btn btn-primary next" href="/mot-de-passe-oublie">Demander un nouveau lien</a>
	{/if}
</AccessPage>

<style>
	.message-success { margin-bottom: 1rem; overflow-wrap: anywhere; }
	.next { width: 100%; }
	.form-hint { font-weight: 400; }
</style>
