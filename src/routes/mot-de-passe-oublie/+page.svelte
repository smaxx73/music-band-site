<script lang="ts">
	import type { ActionData, PageData } from './$types'
	import { enhance } from '$app/forms'
	import AccessPage from '$lib/components/AccessPage.svelte'
	import { LEGAL } from '$lib/legal'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	let sending = $state(false)
</script>

<svelte:head>
	<title>Mot de passe oublié — BandStash</title>
</svelte:head>

{#snippet contact()}
	<a href="mailto:{LEGAL.publisher.email}">{LEGAL.publisher.email}</a>
{/snippet}

<AccessPage title="Mot de passe oublié">
	{#if form?.sent}
		<div class="message-success" role="status">
			Si un compte avec une adresse confirmée correspond, un e-mail vient de partir. Son lien est
			valable {data.minutes} minutes.
		</div>
		<p>
			Rien reçu au bout de quelques minutes&nbsp;? Regarde dans les spams. Si tu n'avais pas confirmé
			d'adresse dans ton profil, écris à {@render contact()} : un administrateur te rendra l'accès.
		</p>
	{:else if !data.available}
		<p>Écris à {@render contact()} : un administrateur te rendra l'accès.</p>
	{:else}
		<p>Reçois un lien pour en choisir un nouveau, à l'adresse e-mail confirmée dans ton profil.</p>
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
			{#if form?.error}
				<p class="message-error" role="alert">{form.error}</p>
			{/if}
			<label class="form-label">
				Pseudo ou adresse e-mail
				<input
					class="form-input"
					type="text"
					name="identifier"
					value={data.user?.nickname ?? ''}
					required
					maxlength="254"
					autocomplete="username"
					autocapitalize="none"
					spellcheck="false"
				/>
			</label>
			<button type="submit" class="btn btn-primary" disabled={sending}>Recevoir un lien</button>
		</form>
	{/if}

	{#if data.user}
		<a class="access-link" href="/profile">Revenir à mon profil</a>
	{:else}
		<a class="access-link" href="/login">Revenir à la connexion</a>
	{/if}
</AccessPage>

<style>
	.message-success { margin-bottom: 1rem; }
	p { overflow-wrap: anywhere; }
</style>
