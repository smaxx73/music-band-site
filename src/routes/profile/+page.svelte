<script lang="ts">
	import type { PageData, ActionData } from './$types'
	import { enhance } from '$app/forms'
	import { formatDateOnly } from '$lib/date'
	import Icon from '$lib/components/Icon.svelte'
	import EmailSettings from '$lib/components/EmailSettings.svelte'
	import { MIN_PASSWORD_LENGTH } from '$lib/password'
	import MemberSleeve from '$lib/components/MemberSleeve.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'
	import { leaveGroupRequest } from '$lib/group-roles'
	import { player } from '$lib/player.svelte'
	import InstrumentsInput from '$lib/components/InstrumentsInput.svelte'
	import { switchActiveGroup } from '$lib/group-switch'
	import { canManageGroup } from '$lib/types'
	import { tick } from 'svelte'
	import { afterNavigate } from '$app/navigation'
	import {
		COMMENT_LEVELS,
		DEFAULT_NOTIFICATION_PREFS,
		TOGGLE_LABELS,
		TOGGLE_TYPES,
		summarizeNotificationPrefs
	} from '$lib/notification-prefs'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	const AVATAR_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'
	const AVATAR_MAX_BYTES = 8 * 1024 * 1024

	let avatarBusy = $state(false)
	let avatarError = $state<string | null>(null)

	const TABS = ['Informations', 'Groupes', 'Mot de passe'] as const
	let tab = $state<(typeof TABS)[number]>('Informations')

	// Le bandeau est celui de sa fiche : il montre au membre ce que les autres voient de lui,
	// dans le groupe actif.
	const activeGroup = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id) ?? null)

	// Un seul réglage de groupe ouvert à la fois ; le brouillon part de ce qui est enregistré.
	let editing = $state<{ groupId: number; part: 'instruments' | 'notifications' } | null>(null)
	let instrumentsDraft = $state<string[]>([])

	function editInstruments(groupId: number) {
		instrumentsDraft = [...(data.instruments[groupId] ?? [])]
		editing = { groupId, part: 'instruments' }
	}

	// Un autre groupe que l'actif : on y bascule d'abord, sa page n'existant que sous lui.
	let openingGroup = $state<number | null>(null)
	let openError = $state<{ groupId: number; message: string } | null>(null)

	const ask = createSubmitConfirm()
	let leavingGroup = $state<number | null>(null)
	let leftGroup = $state<string | null>(null)
	let leaveError = $state<{ groupId: number; message: string } | null>(null)

	async function manageOtherGroup(groupId: number) {
		openingGroup = groupId
		openError = null
		try {
			await switchActiveGroup(groupId, '/group', '?gerer')
		} catch (e) {
			openError = { groupId, message: e instanceof Error ? e.message : 'Le changement de groupe a échoué.' }
			openingGroup = null
		}
	}

	// La cloche mène ici (`#notifications-<id>`) : le réglage visé s'ouvre d'emblée,
	// y compris quand on est déjà sur le profil.
	afterNavigate(({ to }) => {
		// L'annonce « prénom et nom » mène ici : la saisie s'ouvre sur le premier champ manquant.
		if (to?.url.hash === '#informations') {
			tab = 'Informations'
			editingProfile = true
			const field = data.user?.first_name?.trim() ? 'last_name' : 'first_name'
			tick().then(() => {
				document.getElementById('informations')?.scrollIntoView({ block: 'start' })
				// SvelteKit replace le point de focus sur l'ancre dans un setTimeout après la
				// navigation : poser le nôtre après lui, sinon il est aussitôt perdu.
				setTimeout(() => {
					document.querySelector<HTMLInputElement>(`.profile-form input[name="${field}"]`)?.focus({ preventScroll: true })
				})
			})
			return
		}
		// L'annonce « adresse e-mail » : la saisie s'ouvre s'il n'y a rien à montrer encore.
		if (to?.url.hash === '#email') {
			tab = 'Informations'
			if (!data.user?.email && !data.pendingEmail && data.canSendMail) emailMode = 'edit'
			tick().then(() => {
				document.getElementById('email')?.scrollIntoView({ block: 'start' })
				setTimeout(() => document.querySelector<HTMLInputElement>('#email input[type="email"]')?.focus({ preventScroll: true }))
			})
			return
		}
		if (to?.url.hash === '#groupes') tab = 'Groupes'
		// « Quitter le groupe », dans la page du groupe : amène à ses réglages.
		const shown = Number(to?.url.hash.match(/^#groupe-(\d+)$/)?.[1])
		if (shown && data.user?.groups.some((g) => g.id === shown)) {
			tab = 'Groupes'
			tick().then(() => document.getElementById(`groupe-${shown}`)?.scrollIntoView({ block: 'start' }))
		}
		const id = Number(to?.url.hash.match(/^#notifications-(\d+)$/)?.[1])
		if (id && data.user?.groups.some((g) => g.id === id)) {
			tab = 'Groupes'
			editing = { groupId: id, part: 'notifications' }
			tick().then(() => document.getElementById(`groupe-${id}`)?.scrollIntoView({ block: 'start' }))
		}
	})

	let changingPassword = $state(false)
	let passwordFormEl = $state<HTMLFormElement>()

	let editingProfile = $state(false)
	let emailMode = $state<'edit' | 'remove' | null>(null)

	const DISPLAY_NAME_FORMAT_LABELS: Record<string, string> = {
		nickname: 'Pseudo',
		first_name: 'Prénom',
		first_name_last_initial: 'Prénom + initiale du nom',
		first_name_last_name: 'Prénom + nom'
	}

	const ROLE_LABELS: Record<string, string> = {
		user: 'Utilisateur',
		admin: 'Administrateur',
		superadmin: 'Super-admin'
	}

	const GROUP_ROLE_LABELS: Record<string, string> = {
		member: 'Membre',
		admin: 'Admin'
	}

	function formatCreatedAt(d: string | Date | null) {
		if (!d) return '—'
		return formatDateOnly(d, { day: 'numeric', month: 'long', year: 'numeric' })
	}
</script>

<svelte:head>
	<title>Mon profil</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/">Tableau de bord</a> /
		<span>Mon profil</span>
	</nav>

	<MemberSleeve
		userId={data.user?.id ?? 0}
		name={data.user?.display_name ?? ''}
		version={data.user?.avatar_version}
		kicker={['Mon profil', activeGroup?.name].filter(Boolean).join(' · ')}
		facts={[`@${data.user?.nickname}`, `inscrit depuis ${formatDateOnly(data.created_at ?? new Date(), { month: 'long', year: 'numeric' })}`].join(' · ')}
		instruments={activeGroup ? (data.instruments[activeGroup.id] ?? []) : []}
	>
		<!-- La photo part dès qu'elle est choisie, comme une pochette ; retirer ne demande pas de
		     confirmation, les initiales reviennent et la photo se redépose. -->
		{#snippet actions()}
			<form
				method="POST"
				action="?/uploadAvatar"
				enctype="multipart/form-data"
				use:enhance={({ formData, cancel }) => {
					const file = formData.get('avatar')
					if (file instanceof File && file.size > AVATAR_MAX_BYTES) {
						avatarError = "L'image ne peut pas dépasser 8 Mo."
						cancel()
						return
					}
					avatarBusy = true
					avatarError = null
					return async ({ update }) => {
						avatarBusy = false
						await update()
					}
				}}
			>
				<label class="sleeve-btn" class:disabled={avatarBusy}>
					<Icon name="image" size="0.9rem" />
					{avatarBusy ? 'Envoi…' : data.user?.avatar_version ? 'Changer la photo' : 'Ajouter une photo'}
					<input
						type="file"
						name="avatar"
						accept={AVATAR_ACCEPT}
						class="file-input"
						disabled={avatarBusy}
						onchange={(e) => e.currentTarget.files?.length && e.currentTarget.form?.requestSubmit()}
					/>
				</label>
			</form>
			{#if data.user?.avatar_version}
				<form method="POST" action="?/removeAvatar" use:enhance>
					<button type="submit" class="remove-photo" disabled={avatarBusy}>Retirer</button>
				</form>
			{/if}
		{/snippet}
	</MemberSleeve>
	<p class="form-hint preview-hint">
		C'est ce que voient les membres de vos groupes.{#if activeGroup}{' '}<a href="/members/{data.user?.id}">Voir ma fiche dans {activeGroup.name}</a>.{/if}
		Photo : PNG, JPEG, WebP ou GIF, 8 Mo au plus, recadrée en carré au centre.
	</p>
	{#if avatarError}
		<p class="message-error">{avatarError}</p>
	{:else if form?.action === 'avatar' && form.error}
		<p class="message-error">{form.error}</p>
	{/if}

	<PageTabs label="Rubriques du profil" bind:value={tab} tabs={[{ name: 'Informations' }, { name: 'Groupes', count: data.user?.groups.length }, { name: 'Mot de passe' }]} />

	{#if tab === 'Informations'}
	<!-- Informations -->
	<section class="section" id="informations">
		<div class="section-header">
			<h2 class="section-title">Informations</h2>
			{#if !editingProfile}
				<button
					type="button"
					class="btn btn-ghost btn-sm btn-icon"
					onclick={() => (editingProfile = true)}
					aria-label="Modifier les informations"
					title="Modifier les informations"
				>
					<Icon name="pencil" />
				</button>
			{/if}
		</div>

		{#if form?.action === 'updateProfile' && form.error}
			<p class="message-error">{form.error}</p>
		{/if}
		{#if form?.action === 'updateProfile' && form.success}
			<p class="message-success">Informations mises à jour.</p>
		{/if}

		{#if !editingProfile}
			<dl class="info-list">
				<dt>Pseudo</dt>
				<dd>{data.user?.nickname}</dd>

				<dt>Prénom</dt>
				<dd>{data.user?.first_name || '—'}</dd>

				<dt>Nom</dt>
				<dd>{data.user?.last_name || '—'}</dd>

				<dt>Nom affiché sur les pages</dt>
				<dd>{DISPLAY_NAME_FORMAT_LABELS[data.user?.display_name_format ?? ''] ?? data.user?.display_name_format}</dd>
			</dl>
		{:else}
			<form
				method="POST"
				action="?/updateProfile"
				class="profile-form"
				use:enhance={() => {
					return async ({ result, update }) => {
						await update()
						if (result.type === 'success') {
							editingProfile = false
						}
					}
				}}
			>
				<label class="form-label">
					Pseudo <span class="required">*</span>
					<input class="form-input" type="text" name="nickname" required maxlength="50" value={data.user?.nickname ?? ''} autocomplete="username" />
				</label>
				<label class="form-label">
					Prénom
					<input class="form-input" type="text" name="first_name" maxlength="100" value={data.user?.first_name ?? ''} autocomplete="given-name" />
				</label>
				<label class="form-label">
					Nom
					<input class="form-input" type="text" name="last_name" maxlength="100" value={data.user?.last_name ?? ''} autocomplete="family-name" />
				</label>
				<label class="form-label">
					Nom affiché sur les pages
					<select class="form-input" name="display_name_format">
						<option value="nickname" selected={data.user?.display_name_format === 'nickname'}>Pseudo</option>
						<option value="first_name" selected={data.user?.display_name_format === 'first_name'}>Prénom</option>
						<option value="first_name_last_initial" selected={data.user?.display_name_format === 'first_name_last_initial'}>Prénom + initiale du nom</option>
						<option value="first_name_last_name" selected={data.user?.display_name_format === 'first_name_last_name'}>Prénom + nom</option>
					</select>
					<span class="form-hint">Si les informations nécessaires ne sont pas renseignées, le pseudo reste affiché.</span>
				</label>
				<div class="form-actions">
					<button type="submit" class="btn btn-primary">Enregistrer les informations</button>
					<button type="button" class="btn btn-ghost" onclick={() => (editingProfile = false)}>
						Annuler
					</button>
				</div>
			</form>
		{/if}

		<dl class="info-list account-info">
			<dt>Nom affiché actuel</dt>
			<dd>{data.user?.display_name}</dd>

			<dt>Rôle</dt>
			<dd>
				<span class="badge badge-{data.user?.granted_role}">
					{ROLE_LABELS[data.user?.granted_role ?? ''] ?? data.user?.granted_role}
				</span>
			</dd>

			<dt>Membre depuis</dt>
			<dd>{formatCreatedAt(data.created_at)}</dd>
		</dl>
	</section>

	<section class="section" id="email">
		<div class="section-header"><h2 class="section-title">Adresse e-mail</h2></div>
		<EmailSettings
			email={data.user?.email ?? null}
			pending={data.pendingEmail}
			nickname={data.user?.nickname ?? ''}
			available={data.canSendMail}
			result={form?.action === 'email' ? form : null}
			bind:mode={emailMode}
		/>
	</section>

	{:else if tab === 'Groupes'}
	<!-- Groupe par groupe : ce que le membre y joue (on tient la basse dans l'un et on
	     chante dans l'autre, les autres le lisent sur /group), et ce qui lui en parvient. -->
	<section class="section">
		{#if leftGroup}
			<p class="message-success" role="status">
				Tu as quitté {leftGroup}.{#if activeGroup}{' '}Ton groupe actif est {activeGroup.name}.{/if}
			</p>
		{/if}
		{#if !data.user?.groups.length}
			<p class="muted">Aucun groupe.</p>
		{:else}
			<ul class="group-list">
				{#each data.user.groups as g (g.id)}
					{@const instruments = data.instruments[g.id] ?? []}
					{@const prefs = data.notificationPrefs[g.id] ?? DEFAULT_NOTIFICATION_PREFS}
					{@const editingHere = editing?.groupId === g.id ? editing.part : null}
					<li class="group-item" id="groupe-{g.id}">
						<div class="group-head">
							<span class="group-name">{g.name}</span>
							<span class="badge badge-group-{g.role}">{GROUP_ROLE_LABELS[g.role] ?? g.role}</span>
							{#if canManageGroup(data.user, g.id)}
								{#if g.id === data.user.current_group_id}
									<a class="btn-link manage" href="/group?gerer" aria-label="Gérer {g.name}">Gérer</a>
								{:else}
									<button type="button" class="btn-link manage" aria-label="Gérer {g.name}" disabled={openingGroup !== null} onclick={() => manageOtherGroup(g.id)}>Gérer</button>
								{/if}
							{/if}
						</div>
						{#if openError?.groupId === g.id}<p class="message-error" role="alert">{openError.message}</p>{/if}

						<dl class="group-settings">
							<dt>Instruments</dt>
							<dd>
								{#if editingHere === 'instruments'}
									<form
										method="POST"
										action="?/updateInstruments"
										class="group-form"
										use:enhance={() => {
											return async ({ result, update }) => {
												await update({ reset: false })
												if (result.type === 'success') editing = null
											}
										}}
									>
										<input type="hidden" name="group_id" value={g.id} />
										<InstrumentsInput bind:instruments={instrumentsDraft} label="Mes instruments dans {g.name}" />
										{#if form?.action === 'instruments' && form.groupId === g.id && form.error}
											<p class="message-error">{form.error}</p>
										{/if}
										<div class="form-actions">
											<button type="submit" class="btn btn-primary btn-sm">Enregistrer</button>
											<button type="button" class="btn btn-secondary btn-sm" onclick={() => (editing = null)}>Annuler</button>
										</div>
									</form>
								{:else}
									<span class="setting-value" class:muted={!instruments.length}>
										{instruments.length ? instruments.join(' · ') : 'Non renseignés'}
									</span>
									<button
										type="button"
										class="btn btn-ghost btn-sm btn-icon"
										onclick={() => editInstruments(g.id)}
										aria-label="Modifier mes instruments dans {g.name}"
										title="Modifier mes instruments"
									>
										<Icon name="pencil" />
									</button>
								{/if}
							</dd>

							<dt id="notifications-{g.id}">Notifications</dt>
							<dd>
								{#if editingHere === 'notifications'}
									<form
										method="POST"
										action="?/updateNotificationPrefs"
										class="group-form"
										use:enhance={() => {
											return async ({ result, update }) => {
												await update({ reset: false })
												if (result.type === 'success') editing = null
											}
										}}
									>
										<input type="hidden" name="group_id" value={g.id} />
										<fieldset class="prefs-fieldset">
											<legend>Commentaires</legend>
											{#each COMMENT_LEVELS as level (level.value)}
												<label class="pref-option">
													<input type="radio" name="comment" value={level.value} checked={prefs.comment === level.value} />
													<span>
														{level.label}
														<span class="form-hint">{level.hint}</span>
													</span>
												</label>
											{/each}
										</fieldset>
										<fieldset class="prefs-fieldset">
											<legend>Autres nouveautés</legend>
											{#each TOGGLE_TYPES as type (type)}
												<label class="pref-option">
													<input type="checkbox" name={type} checked={prefs[type]} />
													<span>{TOGGLE_LABELS[type]}</span>
												</label>
											{/each}
										</fieldset>
										<p class="form-hint">
											Une mention (@{data.user?.nickname}) vous parvient toujours. Le fil
											d'actualité, lui, montre tout.
										</p>
										{#if form?.action === 'notifications' && form.groupId === g.id && form.error}
											<p class="message-error">{form.error}</p>
										{/if}
										<div class="form-actions">
											<button type="submit" class="btn btn-primary btn-sm">Enregistrer</button>
											<button type="button" class="btn btn-secondary btn-sm" onclick={() => (editing = null)}>Annuler</button>
										</div>
									</form>
								{:else}
									<span class="setting-value">{summarizeNotificationPrefs(prefs)}</span>
									<button
										type="button"
										class="btn btn-ghost btn-sm btn-icon"
										onclick={() => (editing = { groupId: g.id, part: 'notifications' })}
										aria-label="Régler mes notifications de {g.name}"
										title="Régler mes notifications"
									>
										<Icon name="pencil" />
									</button>
								{/if}
							</dd>
						</dl>

						<form
							method="POST"
							action="?/leaveGroup"
							class="leave"
							use:enhance={({ formElement, cancel }) => {
								leaveError = null
								leftGroup = null
								// Inutile de poser la question pour refuser ensuite.
								const blocked = data.leaveBlocks[g.id]
								if (blocked) {
									leaveError = { groupId: g.id, message: blocked }
									cancel()
									return
								}
								if (ask.intercept(formElement, cancel, leaveGroupRequest(g.name, g.role === 'admin', data.shareCounts[g.id]))) return
								leavingGroup = g.id
								const { id, name } = g
								const wasActive = id === data.user?.current_group_id
								return async ({ result, update }) => {
									// Comme à tout changement de groupe : les prises de l'ancien ne se lisent plus.
									if (result.type === 'success' && wasActive) player.close()
									await update()
									leavingGroup = null
									if (result.type === 'success') leftGroup = name
									else if (result.type === 'failure') leaveError = { groupId: id, message: String(result.data?.error ?? 'Départ impossible.') }
								}
							}}
						>
							<input type="hidden" name="group_id" value={g.id} />
							<button type="submit" class="btn-link btn-link-muted" aria-label="Quitter {g.name}" disabled={leavingGroup !== null}>Quitter le groupe</button>
							{#if leaveError?.groupId === g.id}<p class="message-error" role="alert">{leaveError.message}</p>{/if}
						</form>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	{:else}
	<section class="section">
		{#if !changingPassword}
			<!-- La saisie se referme au succès : c'est ici qu'il se dit. -->
			{#if form?.action === 'changePassword' && form.success}
				<p class="message-success">Mot de passe mis à jour. Tes autres appareils sont déconnectés.</p>
			{/if}
			<button class="btn btn-secondary" onclick={() => (changingPassword = true)}>
				Modifier le mot de passe
			</button>
		{:else}
			{#if form?.action === 'changePassword' && form.error}
				<p class="message-error">{form.error}</p>
			{/if}
			<form
				method="POST"
				action="?/changePassword"
				bind:this={passwordFormEl}
				class="password-form"
				use:enhance={() => {
					return async ({ result, update }) => {
						await update()
						if (result.type === 'success') {
							passwordFormEl?.reset()
							changingPassword = false
						}
					}
				}}
			>
				<label class="form-label">
					Mot de passe actuel <span class="required">*</span>
					<input
						class="form-input"
						type="password"
						name="current_password"
						required
						autocomplete="current-password"
					/>
				</label>
				<label class="form-label">
					Nouveau mot de passe <span class="required">*</span>
					<input
						class="form-input"
						type="password"
						name="new_password"
						required
						minlength={MIN_PASSWORD_LENGTH}
						autocomplete="new-password"
					/>
					<span class="form-hint">{MIN_PASSWORD_LENGTH} caractères au moins. Une phrase facile à retenir convient très bien.</span>
				</label>
				<label class="form-label">
					Confirmer le nouveau mot de passe <span class="required">*</span>
					<input
						class="form-input"
						type="password"
						name="confirm_password"
						required
						minlength={MIN_PASSWORD_LENGTH}
						autocomplete="new-password"
					/>
				</label>
				<div class="form-actions">
					<button type="submit" class="btn btn-primary">Enregistrer</button>
					<button type="button" class="btn btn-ghost" onclick={() => (changingPassword = false)}>
						Annuler
					</button>
				</div>
				{#if data.user?.email && data.canSendMail}
					<p class="form-hint">
						Tu ne te souviens plus de l'actuel ? <a href="/mot-de-passe-oublie">Reçois un lien</a> pour en choisir un autre.
					</p>
				{/if}
			</form>
		{/if}
	</section>
	{/if}

	<ConfirmDialog
		open={ask.pending !== null}
		level={ask.pending?.level}
		title={ask.pending?.title ?? ''}
		message={ask.pending?.message ?? ''}
		confirmLabel={ask.pending?.confirmLabel}
		option={ask.pending?.option}
		onConfirm={ask.confirm}
		onCancel={ask.dismiss}
	/>
</main>

<style>
	.preview-hint { margin: .7rem 0 .2rem; }
	.section { max-width: 40rem; }

	/* Titre de section et son action sur une même ligne, sous un seul filet. */
	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		border-bottom: 1px solid var(--color-border-light);
		padding-bottom: 0.4rem;
		margin: 0 0 1rem;
	}
	.section-header .section-title {
		margin: 0;
		padding-bottom: 0;
		border-bottom: none;
	}

	.section .message-error,
	.section .message-success { margin: 0 0 0.75rem; }

	.info-list { margin: 0; }

	.sleeve-btn.disabled { opacity: .6; pointer-events: none; }
	/* Le champ de fichier, invisible, reçoit le focus clavier : le bouton en porte l'anneau. */
	.sleeve-btn:has(:focus-visible) { outline: 2px solid var(--sleeve-focus); outline-offset: 2px; }
	.remove-photo { min-height: 44px; padding: 0 .6rem; border: 0; background: none; color: inherit; font: inherit; font-size: var(--text-sm); text-decoration: underline; cursor: pointer; }

	/* Le sélecteur natif varie d'un navigateur à l'autre : le bouton le déclenche. */
	.file-input {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}

	.group-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.group-item {
		padding: 0.75rem 0;
		border-bottom: 1px solid var(--color-border-light);
	}
	.group-item:first-child { padding-top: 0; }
	.group-item:last-child { border-bottom: none; }
	.group-head { display: flex; align-items: center; gap: 0.5rem; }
	.group-name { font-weight: 600; }
	.leave { margin: 0.5rem 0 0; font-size: var(--text-sm); }
	.leave .message-error { margin: 0.4rem 0 0; }
	/* Cible au doigt plus grande que le mot, sans écarter la ligne. */
	.manage { position: relative; font-size: var(--text-sm); }
	.manage::after { content: ''; position: absolute; inset: -0.65rem -0.5rem; }

	/* Libellé à gauche, valeur et crayon à droite ; replié en pile sur téléphone. */
	.group-settings {
		display: grid;
		grid-template-columns: 7.5rem 1fr;
		align-items: start;
		gap: 0.35rem 0.75rem;
		margin: 0.5rem 0 0;
	}
	.group-settings dt {
		font-size: var(--text-sm);
		color: var(--color-text-muted);
		padding-top: 0.3rem;
	}
	.group-settings dd {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		min-width: 0;
	}
	.setting-value { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.setting-value.muted { color: var(--color-text-muted); }
	@media (max-width: 640px) {
		.group-settings { grid-template-columns: 1fr; gap: 0.1rem; }
		.group-settings dd { margin-bottom: 0.4rem; }
	}

	.group-form {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		width: 100%;
		max-width: 420px;
		padding-top: 0.15rem;
	}
	.group-form .message-error,
	.group-form > .form-hint { margin: 0; }

	.prefs-fieldset {
		border: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.prefs-fieldset legend {
		padding: 0;
		margin-bottom: 0.3rem;
		font-size: var(--text-sm);
		font-weight: 600;
	}
	.pref-option {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		font-size: var(--text-sm);
		cursor: pointer;
	}
	.pref-option input { margin-top: 0.2rem; }
	.pref-option .form-hint { display: block; margin: 0; }

	.muted { color: var(--color-text-muted); font-size: var(--text-sm); }

	.password-form {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		max-width: 320px;
	}

	.profile-form {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		max-width: 420px;
		margin-bottom: 1.5rem;
	}

	.account-info { margin-top: 1rem; }
	.form-label .form-hint { display: block; margin-top: 0.35rem; font-weight: 400; }

	.required { color: var(--color-error); }

	.form-actions {
		display: flex;
		gap: 0.5rem;
	}
</style>
