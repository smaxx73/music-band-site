<script lang="ts">
	import { enhance } from '$app/forms'
	import { formatModifiedAt } from '$lib/date'

	// L'adresse e-mail du compte (Mon profil) : celle qui est vérifiée, celle qui attend, et de quoi
	// en changer. Règles : src/lib/server/account-email.ts.
	let {
		email,
		pending,
		nickname,
		available,
		result,
		mode = $bindable(null)
	}: {
		email: string | null
		pending: { email: string; expires_at: string | Date } | null
		nickname: string
		/** Faux tant que l'envoi d'e-mails n'est pas configuré sur le serveur. */
		available: boolean
		result: { error?: string | null; success?: string | boolean } | null
		mode?: 'edit' | 'remove' | null
	} = $props()

	let sending = $state(false)

	const submit = () => {
		sending = true
		return async ({ result, update }: { result: { type: string }; update: (options?: { reset?: boolean }) => Promise<void> }) => {
			// Un refus garde l'adresse saisie : c'est souvent le mot de passe qui était faux.
			await update({ reset: result.type === 'success' })
			sending = false
			if (result.type === 'success') mode = null
		}
	}
</script>

{#snippet passwordField()}
	<!-- Pour le gestionnaire de mots de passe : il sait alors de quel compte il s'agit. -->
	<input type="hidden" name="username" autocomplete="username" value={nickname} />
	<label class="form-label">
		Mot de passe actuel
		<input class="form-input" type="password" name="current_password" required autocomplete="current-password" />
	</label>
{/snippet}

{#if result?.error}
	<p class="message-error" role="alert">{result.error}</p>
{:else if result?.success === 'sent' && pending}
	<p class="message-success" role="status">
		Lien envoyé à {pending.email}. Ouvre-le pour confirmer l'adresse. Rien reçu ? Regarde dans les spams.
	</p>
{:else if result?.success === 'removed'}
	<p class="message-success" role="status">Adresse retirée de ton compte.</p>
{/if}

{#if email}
	<p class="address">{email} <span class="badge badge-verified">Vérifiée</span></p>
{:else if !pending && !mode}
	<p class="address none">Aucune adresse</p>
{/if}

{#if pending}
	<div class="pending">
		<p><strong>{pending.email}</strong> attend ta confirmation. Le lien expire {formatModifiedAt(pending.expires_at)}.</p>
		<div class="actions">
			<form method="POST" action="?/resendEmail" use:enhance={submit}>
				<button type="submit" class="btn btn-secondary btn-sm" disabled={sending}>Renvoyer le lien</button>
			</form>
			<form method="POST" action="?/cancelEmail" use:enhance={submit}>
				<button type="submit" class="btn btn-ghost btn-sm" disabled={sending}>Annuler la demande</button>
			</form>
		</div>
	</div>
{/if}

{#if mode === 'edit'}
	<form method="POST" action="?/requestEmail" class="email-form" use:enhance={submit}>
		<label class="form-label">
			{email ? 'Nouvelle adresse' : 'Adresse e-mail'}
			<input class="form-input" type="email" name="email" required maxlength="254" autocomplete="email" />
		</label>
		{@render passwordField()}
		<div class="actions">
			<button type="submit" class="btn btn-primary" disabled={sending}>{sending ? 'Envoi…' : 'Recevoir le lien'}</button>
			<button type="button" class="btn btn-ghost" onclick={() => (mode = null)}>Annuler</button>
		</div>
	</form>
{:else if mode === 'remove'}
	<form method="POST" action="?/removeEmail" class="email-form" use:enhance={submit}>
		<p class="form-hint">Sans adresse, seul un administrateur pourra te rendre l'accès si tu oublies ton mot de passe.</p>
		{@render passwordField()}
		<div class="actions">
			<button type="submit" class="btn btn-danger" disabled={sending}>Retirer l'adresse</button>
			<button type="button" class="btn btn-ghost" onclick={() => (mode = null)}>Annuler</button>
		</div>
	</form>
{:else}
	<div class="actions">
		{#if available}
			<button type="button" class="btn btn-secondary" onclick={() => (mode = 'edit')}>
				{email || pending ? "Changer d'adresse" : 'Ajouter une adresse'}
			</button>
		{/if}
		{#if email}
			<button type="button" class="btn btn-ghost" onclick={() => (mode = 'remove')}>Retirer</button>
		{/if}
	</div>
{/if}

<p class="form-hint">
	{available || email
		? "Elle servira à te rendre l'accès si tu oublies ton mot de passe. Personne d'autre ne la voit dans BandStash."
		: "L'ajout d'une adresse n'est pas encore disponible."}
</p>

<style>
	.address { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0 0 0.75rem; overflow-wrap: anywhere; }
	.address.none { color: var(--color-text-muted); }
	.badge-verified { background: var(--color-success-bg); color: var(--color-success-text); }

	.pending {
		margin: 0 0 0.75rem;
		padding: 0.75rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		background: var(--color-bg-subtle);
	}
	.pending p { margin: 0 0 0.6rem; font-size: var(--text-sm); overflow-wrap: anywhere; }

	.email-form { display: flex; flex-direction: column; gap: 0.75rem; max-width: 420px; }
	.email-form .form-hint { margin: 0; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.message-error, .message-success { margin: 0 0 0.75rem; }
	.form-hint { margin: 0.75rem 0 0; }
</style>
