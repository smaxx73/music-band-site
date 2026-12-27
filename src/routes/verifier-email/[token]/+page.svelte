<script lang="ts">
	import type { ActionData, PageData } from './$types'
	import { enhance } from '$app/forms'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	let sending = $state(false)
</script>

<svelte:head>
	<title>Confirmer mon adresse</title>
</svelte:head>

<main class="page page-narrow">
	<nav class="breadcrumb">
		<a href="/profile#email">Mon profil</a> /
		<span>Confirmer mon adresse</span>
	</nav>
	<h1>Confirmer mon adresse</h1>

	{#if form?.success}
		<p class="message-success" role="status">C'est fait : {data.user?.email} est reliée à ton compte.</p>
		<a class="btn btn-primary" href="/">Aller au tableau de bord</a>
	{:else if form?.error}
		<p class="message-error" role="alert">{form.error}</p>
		<a class="btn btn-secondary" href="/profile#email">Revenir à mon profil</a>
	{:else if data.verification.state === 'valid'}
		<p>
			Relier <strong class="address">{data.verification.email}</strong> à ton compte BandStash
			<strong>{data.user?.nickname}</strong> ?
		</p>
		<form
			method="POST"
			use:enhance={() => {
				sending = true
				return async ({ update }) => {
					await update()
					sending = false
				}
			}}
		>
			<button type="submit" class="btn btn-primary" disabled={sending}>Confirmer mon adresse</button>
		</form>
	{:else if data.verification.state === 'other'}
		<p>
			Ce lien a été demandé depuis un autre compte que <strong>{data.user?.nickname}</strong>.
			Connecte-toi avec celui-là, puis rouvre le lien.
		</p>
	{:else}
		<p>
			Ce lien n'est plus valable : il a déjà servi, il a plus de 24 heures, ou un autre l'a remplacé.
			{#if data.user?.email}L'adresse de ton compte est <strong class="address">{data.user.email}</strong>.{/if}
		</p>
		<a class="btn btn-secondary" href="/profile#email">Voir mon adresse</a>
	{/if}
</main>

<style>
	.address { overflow-wrap: anywhere; }
</style>
