<script lang="ts">
	import type { ActionData, PageData } from './$types'
	import { enhance } from '$app/forms'
	import { page } from '$app/state'
	import AccessPage from '$lib/components/AccessPage.svelte'
	import { MIN_PASSWORD_LENGTH } from '$lib/password'
	import { groupLogoThumbnailUrl } from '$lib/types'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	let sending = $state(false)
	const submit = () => {
		sending = true
		return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false })
			sending = false
		}
	}

	const invitation = $derived(data.invitation)
	// Déjà membre, sauf si l'invitation apporte le rôle d'admin.
	const nothingToJoin = $derived(
		data.memberRole !== null && (data.memberRole === 'admin' || invitation?.role !== 'admin')
	)
	const loginUrl = $derived(`/login?redirectTo=${encodeURIComponent(page.url.pathname)}`)
</script>

<svelte:head>
	<title>{invitation ? `Rejoindre ${invitation.group_name}` : 'Invitation'} — BandStash</title>
</svelte:head>

{#if !invitation}
	<AccessPage title="Invitation">
		<p>
			Cette invitation n'est plus valable : elle a déjà servi, elle a expiré ou elle a été retirée.
			Demande à la personne qui t'a invité de la renvoyer.
		</p>
		{#if data.user}
			<a class="btn btn-secondary wide" href="/">Aller au tableau de bord</a>
		{:else}
			<a class="access-link" href="/login">J'ai déjà un compte</a>
		{/if}
	</AccessPage>
{:else}
	<AccessPage title="Rejoindre {invitation.group_name}">
		{#if invitation.logo_version}
			<img class="group-logo" src={groupLogoThumbnailUrl(invitation.group_id, invitation.logo_version)} alt="" />
		{/if}
		<p>
			<strong>{invitation.invited_by}</strong> t'invite dans son espace BandStash{invitation.role === 'admin' ? ', comme administrateur du groupe' : ''}.
		</p>

		{#if form?.error}
			<p class="message-error" role="alert">{form.error}</p>
		{/if}

		{#if data.user}
			{#if nothingToJoin}
				<p>Tu fais déjà partie de ce groupe, avec ton compte <strong>{data.user.nickname}</strong>.</p>
				<a class="btn btn-secondary wide" href="/">Aller au tableau de bord</a>
			{:else}
				<p>Tu vas rejoindre le groupe avec ton compte <strong>{data.user.nickname}</strong>.</p>
				<form method="POST" action="?/join" use:enhance={submit}>
					<button type="submit" class="btn btn-primary" disabled={sending}>Rejoindre le groupe</button>
				</form>
				<p class="form-hint other">Ce n'est pas ton compte ? Déconnecte-toi, puis rouvre le lien reçu.</p>
			{/if}
		{:else if invitation.has_account}
			<p>Un compte utilise déjà {invitation.email}. Connecte-toi avec lui pour rejoindre le groupe.</p>
			<a class="btn btn-primary wide" href={loginUrl}>Se connecter</a>
			<a class="access-link" href="/mot-de-passe-oublie">Mot de passe oublié ?</a>
		{:else}
			<form method="POST" action="?/create" use:enhance={submit}>
				<label class="form-label">
					Pseudo
					<input class="form-input" type="text" name="nickname" value={form && 'nickname' in form ? form.nickname : ''} required maxlength="50" autocomplete="username" spellcheck="false" />
					<span class="form-hint">Sans espace. Il te sert à te connecter, et les membres te citent avec.</span>
				</label>
				<label class="form-label">
					Mot de passe
					<input class="form-input" type="password" name="new_password" required minlength={MIN_PASSWORD_LENGTH} autocomplete="new-password" />
					<span class="form-hint">{MIN_PASSWORD_LENGTH} caractères au moins. Une phrase facile à retenir convient très bien.</span>
				</label>
				<label class="form-label">
					Confirmer le mot de passe
					<input class="form-input" type="password" name="confirm_password" required minlength={MIN_PASSWORD_LENGTH} autocomplete="new-password" />
				</label>
				<p class="form-hint">
					Ton compte sera relié à {invitation.email}, pour te rendre l'accès si tu oublies ton mot de passe.
					Elle n'est pas montrée aux membres du groupe.
				</p>
				<button type="submit" class="btn btn-primary" disabled={sending}>Créer mon compte</button>
			</form>
			<a class="access-link" href={loginUrl}>J'ai déjà un compte</a>
		{/if}
	</AccessPage>
{/if}

<style>
	p { overflow-wrap: anywhere; }
	.wide { width: 100%; }
	.form-hint { font-weight: 400; }
	/* Deux classes : plus fort que les marges d'AccessPage. */
	.form-hint.other { margin-top: 0.75rem; }
	.group-logo {
		display: block;
		width: 72px;
		height: 72px;
		margin: 0 auto 1rem;
		border: 1px solid var(--color-border-light);
		border-radius: 50%;
		object-fit: cover;
	}
</style>
