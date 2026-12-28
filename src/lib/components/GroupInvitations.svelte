<!-- Inviter dans un groupe par e-mail, et suivre les invitations en attente. Pour l'admin du groupe
     (/group) et l'admin de la plateforme (/admin/groups/[id]), qui portent les mêmes actions
     (src/lib/server/invitation-actions.ts). Seul un superadmin invite un admin de groupe. -->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { enhance } from '$app/forms'
	import { formatDateOnly } from '$lib/date'
	import type { GroupRole } from '$lib/types'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'

	type Invitation = { id: number; email: string; role: GroupRole; invited_by: string; expires_at: string | Date; valid: boolean }

	let {
		invitations,
		canAssignAdmin,
		available,
		days,
		result,
		children
	}: {
		invitations: Invitation[]
		canAssignAdmin: boolean
		/** Faux tant que l'envoi d'e-mails n'est pas configuré sur le serveur. */
		available: boolean
		days: number
		result: { error?: string; success?: string; email?: string } | null
		/** Une autre façon d'ajouter quelqu'un, sous l'invitation. */
		children?: Snippet
	} = $props()

	const ask = createSubmitConfirm()
	let heading = $state<HTMLElement>()
	let emailInput = $state<HTMLInputElement>()
	let sending = $state(false)
	let busyId = $state<number | null>(null)

	/** Amener l'invitation à l'écran, le curseur dans l'adresse. */
	export function show() {
		heading?.scrollIntoView({ block: 'center' })
		emailInput?.focus({ preventScroll: true })
	}

	const busy = (id: number) => {
		busyId = id
		return async ({ update }: { update: () => Promise<void> }) => {
			await update()
			busyId = null
		}
	}
</script>

{#if invitations.length > 0}
	<section class="section">
		<h2 class="section-title">Invitations en attente ({invitations.length})</h2>
		<ul>
			{#each invitations as i (i.id)}
				<li>
					<div class="who">
						<span class="address">{i.email}</span>
						{#if i.role === 'admin'}<span class="badge badge-group-admin">Admin</span>{/if}
						<span class="detail">
							Par {i.invited_by} ·
							{#if i.valid}jusqu'au {formatDateOnly(i.expires_at, { day: 'numeric', month: 'long' })}{:else}<strong>plus valable</strong>, à renvoyer{/if}
						</span>
					</div>
					{#if i.role !== 'admin' || canAssignAdmin}
						<div class="commands">
							{#if available}
								<form method="POST" action="?/resendInvitation" use:enhance={() => busy(i.id)}>
									<input type="hidden" name="id" value={i.id} />
									<button type="submit" class="btn btn-secondary btn-sm" disabled={busyId === i.id} aria-label="Renvoyer l'invitation à {i.email}">Renvoyer</button>
								</form>
							{/if}
							<form
								method="POST"
								action="?/cancelInvitation"
								use:enhance={({ formElement, cancel }) => {
									if (ask.intercept(formElement, cancel, {
										level: 'warning',
										title: 'Retirer cette invitation ?',
										message: `Le lien envoyé à ${i.email} ne marchera plus.`,
										confirmLabel: "Retirer l'invitation"
									})) return
									return busy(i.id)
								}}
							>
								<input type="hidden" name="id" value={i.id} />
								<button type="submit" class="btn btn-ghost btn-sm" disabled={busyId === i.id} aria-label="Retirer l'invitation de {i.email}">Retirer</button>
							</form>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<section class="section">
	<h2 class="section-title" bind:this={heading}>Inviter un membre</h2>
	{#if available}
		<form
			method="POST"
			action="?/invite"
			class="invite-form"
			use:enhance={() => {
				sending = true
				return async ({ result, update }) => {
					// Un refus garde l'adresse saisie, pour la corriger.
					await update({ reset: result.type === 'success' })
					sending = false
				}
			}}
		>
			<input bind:this={emailInput} name="email" type="email" class="form-input address" placeholder="Adresse e-mail" aria-label="Adresse e-mail à inviter" autocomplete="off" maxlength="254" required />
			{#if canAssignAdmin}
				<select name="role" class="form-input" aria-label="Rôle dans le groupe">
					<option value="member">Membre</option>
					<option value="admin">Admin du groupe</option>
				</select>
			{/if}
			<button type="submit" class="btn btn-primary" disabled={sending}>Inviter</button>
		</form>
		<p class="form-hint">
			La personne reçoit un lien valable {days} jours, et crée elle-même son compte si elle n'en a pas.
			{#if !canAssignAdmin}Elle rejoint le groupe comme membre.{/if}
		</p>
	{:else}
		<p class="form-hint">L'envoi d'e-mails n'est pas encore disponible.</p>
	{/if}

	{#if result?.error}
		<p class="message-error" role="alert">{result.error}</p>
	{:else if result?.success === 'sent'}
		<p class="message-ok" role="status">Invitation envoyée à {result.email}.</p>
	{:else if result?.success === 'cancelled'}
		<p class="message-ok" role="status">Invitation retirée pour {result.email}.</p>
	{/if}

	{@render children?.()}
</section>

<ConfirmDialog
	open={ask.pending !== null}
	level={ask.pending?.level}
	title={ask.pending?.title ?? ''}
	message={ask.pending?.message ?? ''}
	confirmLabel={ask.pending?.confirmLabel}
	onConfirm={ask.confirm}
	onCancel={ask.dismiss}
/>

<style>
	.invite-form { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
	.invite-form .address { flex: 1 1 14rem; min-width: 0; }
	.message-error, .message-ok { margin-top: 0.5rem; }

	ul { list-style: none; margin: 0; padding: 0; }
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--color-border-light);
	}
	.who { flex: 1 1 14rem; min-width: 0; }
	.who .address { font-weight: 600; overflow-wrap: anywhere; }
	.detail { display: block; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.commands { display: flex; gap: 0.5rem; }
	.commands form { margin: 0; }
</style>
