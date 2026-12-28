<!-- Ce qui fait reconnaître le groupe, dans l'onglet « Gestion » de /group : nom, logo, photo,
     visuel, réseaux. Tout se lit d'abord : ces réglages changent rarement, et un champ ouvert d'office se
     modifie par mégarde. Les actions sont celles de la page (`?/rename`, `?/uploadLogo`…). -->
<script lang="ts">
	import { tick } from 'svelte'
	import { enhance } from '$app/forms'
	import type { SubmitFunction } from '@sveltejs/kit'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import GroupEmblem from '$lib/components/GroupEmblem.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'
	import { GROUP_EMBLEM_LABELS, GROUP_EMBLEMS, type GroupEmblem as Emblem } from '$lib/group-emblem'
	import { renameGroupRequest } from '$lib/group-roles'
	import { GROUP_LINK_LABELS, GROUP_SHORT_NAME_MAX, groupLogoUrl, groupPhotoUrl, type GroupLinkField } from '$lib/types'

	type Group = {
		id: number
		name: string
		short_name: string | null
		emblem: Emblem
		logo_version: number | null
		photo_version: number | null
	} & Record<GroupLinkField, string | null>

	let { group }: { group: Group } = $props()

	const LINK_FIELDS = Object.keys(GROUP_LINK_LABELS) as GroupLinkField[]
	const LINK_PLACEHOLDERS: Record<GroupLinkField, string> = {
		youtube_url: 'youtube.com/@mongroupe',
		facebook_url: 'facebook.com/mongroupe',
		instagram_url: 'instagram.com/mongroupe'
	}
	const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'
	const IMAGES = {
		logo: { upload: '?/uploadLogo', maxBytes: 2 * 1024 * 1024, tooLarge: 'Le logo ne peut pas dépasser 2 Mo.' },
		photo: { upload: '?/uploadPhoto', maxBytes: 8 * 1024 * 1024, tooLarge: 'La photo ne peut pas dépasser 8 Mo.' }
	}

	type Editable = 'name' | 'emblem' | 'links'
	type Part = Editable | 'logo' | 'photo'

	const ask = createSubmitConfirm()
	let editing = $state<Editable | null>(null)
	let busy = $state<Part | null>(null)
	let error = $state<{ part: Part; message: string } | null>(null)

	// Saisies en cours, remplies à l'ouverture : « Annuler » n'a rien à défaire.
	let name = $state('')
	let shortName = $state('')
	let emblem = $state<Emblem>('case')
	let links = $state<Record<GroupLinkField, string>>({ youtube_url: '', facebook_url: '', instagram_url: '' })

	const logoUrl = $derived(group.logo_version !== null ? groupLogoUrl(group.id, group.logo_version) : null)
	const savedLinks = $derived(LINK_FIELDS.filter((field) => group[field]))

	const focus = (id: string) => tick().then(() => document.getElementById(id)?.focus())

	function edit(part: Editable) {
		if (part === 'name') {
			name = group.name
			shortName = group.short_name ?? ''
		} else if (part === 'emblem') {
			emblem = group.emblem
		} else {
			for (const field of LINK_FIELDS) links[field] = group[field] ?? ''
		}
		error = null
		editing = part
		focus(part === 'name' ? 'group-name' : part === 'emblem' ? `emblem-${group.emblem}` : `link-${LINK_FIELDS[0]}`)
	}

	function close(part: Editable) {
		editing = null
		error = null
		focus(`edit-${part}`)
	}

	/** Suite commune des envois : l'erreur se lit sur la ligne concernée, la saisie reste ouverte. */
	function sending(part: Part): ReturnType<SubmitFunction> {
		busy = part
		error = null
		return async ({ result, update, formElement }) => {
			// Le même fichier peut être choisi de nouveau après un refus.
			if (part === 'logo' || part === 'photo') formElement.reset()
			await update({ reset: false })
			busy = null
			if (result.type === 'failure') error = { part, message: String(result.data?.error ?? 'Enregistrement impossible.') }
			else if (result.type === 'success' && (part === 'name' || part === 'emblem' || part === 'links')) close(part)
		}
	}

	const shortUrl = (url: string) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')
</script>

{#snippet problem(part: Part)}
	{#if error?.part === part}<p class="message-error" role="alert">{error.message}</p>{/if}
{/snippet}

{#snippet chooser(part: 'logo' | 'photo', present: boolean)}
	<!-- Choisir un fichier suffit, il part aussitôt : comme une photo de profil. -->
	<form
		method="POST"
		action={IMAGES[part].upload}
		enctype="multipart/form-data"
		use:enhance={({ formData, formElement, cancel }) => {
			const file = formData.get(part)
			if (file instanceof File && file.size > IMAGES[part].maxBytes) {
				error = { part, message: IMAGES[part].tooLarge }
				formElement.reset()
				cancel()
				return
			}
			return sending(part)
		}}
	>
		<label class="btn btn-secondary btn-sm choose" class:disabled={busy === part}>
			<Icon name="image" size="0.9rem" />
			{busy === part ? 'Envoi…' : present ? 'Remplacer' : 'Choisir une image'}
			<input
				type="file"
				name={part}
				accept={IMAGE_ACCEPT}
				class="file-input"
				aria-label={part === 'logo' ? 'Image du logo' : 'Photo du groupe'}
				disabled={busy === part}
				onchange={(e) => e.currentTarget.files?.length && e.currentTarget.form?.requestSubmit()}
			/>
		</label>
	</form>
{/snippet}

<section class="section">
	<h2 class="section-title">Identité</h2>
	<dl>
		<dt>Nom</dt>
		<dd>
			{#if editing === 'name'}
				<form
					method="POST"
					action="?/rename"
					class="fields"
					use:enhance={({ formElement, cancel }) => {
						// Le nom court ne sort pas des menus : lui seul changé, rien à confirmer.
						if (name.trim() && name.trim() !== group.name && ask.intercept(formElement, cancel, renameGroupRequest(group.name, name.trim()))) return
						return sending('name')
					}}
				>
					<label for="group-name">Nom complet</label>
					<input id="group-name" name="name" type="text" bind:value={name} class="form-input" maxlength="80" autocomplete="off" required />
					<label for="group-short-name">Nom court</label>
					<input id="group-short-name" name="short_name" type="text" bind:value={shortName} class="form-input" maxlength={GROUP_SHORT_NAME_MAX} placeholder="Facultatif" autocomplete="off" aria-describedby="group-short-name-hint" />
					<p id="group-short-name-hint" class="form-hint">Le nom court remplace le nom dans les menus, là où la place manque : {GROUP_SHORT_NAME_MAX} caractères au plus.</p>
					{@render problem('name')}
					<div class="form-actions">
						<button type="submit" class="btn btn-primary btn-sm" disabled={busy === 'name'}>Enregistrer</button>
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => close('name')}>Annuler</button>
					</div>
				</form>
			{:else}
				<div class="value">
					<strong>{group.name}</strong>
					<span class="detail">{group.short_name ? `Nom court : ${group.short_name}` : 'Pas de nom court'}</span>
				</div>
				<button type="button" id="edit-name" class="btn btn-ghost btn-sm btn-icon" title="Modifier le nom" aria-label="Modifier le nom du groupe" onclick={() => edit('name')}>
					<Icon name="pencil" />
				</button>
			{/if}
		</dd>

		<dt>Logo</dt>
		<dd>
			{#if group.logo_version}
				<img src={groupLogoUrl(group.id, group.logo_version)} alt="Logo actuel" class="logo" />
			{:else}
				<div class="logo none">Aucun</div>
			{/if}
			<div class="image-side">
				<div class="commands">
					{@render chooser('logo', group.logo_version !== null)}
					{#if group.logo_version}
						<form
							method="POST"
							action="?/removeLogo"
							use:enhance={({ formElement, cancel }) => {
								if (ask.intercept(formElement, cancel, {
									level: 'warning',
									title: 'Retirer le logo ?',
									message: "Le groupe n'aura plus de logo, ni dans la barre du haut ni dans l'aperçu des liens d'écoute. Un nouveau pourra être envoyé.",
									confirmLabel: 'Retirer le logo'
								})) return
								return sending('logo')
							}}
						>
							<button type="submit" class="btn-link btn-link-muted" aria-label="Retirer le logo" disabled={busy === 'logo'}>Retirer</button>
						</form>
					{/if}
				</div>
				<p class="form-hint">Carré de préférence. PNG, JPEG, WebP ou GIF, 2&nbsp;Mo au plus.</p>
				{@render problem('logo')}
			</div>
		</dd>

		<dt>Photo</dt>
		<dd>
			{#if group.photo_version}
				<img src={groupPhotoUrl(group.id, group.photo_version)} alt="Actuelle, de {group.name}" class="photo" />
			{:else}
				<div class="photo none">Aucune</div>
			{/if}
			<div class="image-side">
				<div class="commands">
					{@render chooser('photo', group.photo_version !== null)}
					{#if group.photo_version}
						<!-- Pas de confirmation : le visuel choisi revient, et la photo se redépose. -->
						<form method="POST" action="?/removePhoto" use:enhance={() => sending('photo')}>
							<button type="submit" class="btn-link btn-link-muted" aria-label="Retirer la photo" disabled={busy === 'photo'}>Retirer</button>
						</form>
					{/if}
				</div>
				<p class="form-hint">
					En bandeau de cette page, et derrière la prochaine activité sur l'accueil quand sa session n'a pas la sienne.
					Vue des seuls membres. PNG, JPEG, WebP ou GIF, 8&nbsp;Mo au plus.
				</p>
				{@render problem('photo')}
			</div>
		</dd>

		<dt>Visuel</dt>
		<dd>
			{#if editing === 'emblem'}
				<form method="POST" action="?/setEmblem" class="emblem-form" use:enhance={() => sending('emblem')}>
					<fieldset aria-label="Visuel du groupe">
						{#each GROUP_EMBLEMS as choice (choice)}
							<label class="emblem-choice">
								<span class="emblem"><GroupEmblem emblem={choice} name={group.short_name ?? group.name} logo={logoUrl} /></span>
								<span class="emblem-name"><input type="radio" id="emblem-{choice}" name="emblem" value={choice} bind:group={emblem} /> {GROUP_EMBLEM_LABELS[choice]}</span>
							</label>
						{/each}
					</fieldset>
					{@render problem('emblem')}
					<div class="form-actions">
						<button type="submit" class="btn btn-primary btn-sm" disabled={busy === 'emblem'}>Enregistrer</button>
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => close('emblem')}>Annuler</button>
					</div>
				</form>
			{:else}
				<span class="emblem"><GroupEmblem emblem={group.emblem} name={group.short_name ?? group.name} logo={logoUrl} /></span>
				<div class="value">
					<span>{GROUP_EMBLEM_LABELS[group.emblem]}</span>
					<span class="detail">
						{group.photo_version ? 'Caché tant que le groupe a une photo, qui passe devant.' : 'En haut de cette page, avec le logo ou le nom du groupe.'}
					</span>
				</div>
				<button type="button" id="edit-emblem" class="btn btn-ghost btn-sm btn-icon" title="Changer de visuel" aria-label="Changer le visuel du groupe" onclick={() => edit('emblem')}>
					<Icon name="pencil" />
				</button>
			{/if}
		</dd>

		<dt>Réseaux</dt>
		<dd>
			{#if editing === 'links'}
				<form method="POST" action="?/updateLinks" class="fields" use:enhance={() => sending('links')}>
					{#each LINK_FIELDS as field (field)}
						<label for="link-{field}">{GROUP_LINK_LABELS[field]}</label>
						<input id="link-{field}" name={field} type="text" inputmode="url" class="form-input" placeholder={LINK_PLACEHOLDERS[field]} bind:value={links[field]} autocomplete="off" />
					{/each}
					<p class="form-hint">Laisser un champ vide retire le lien.</p>
					{@render problem('links')}
					<div class="form-actions">
						<button type="submit" class="btn btn-primary btn-sm" disabled={busy === 'links'}>Enregistrer</button>
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => close('links')}>Annuler</button>
					</div>
				</form>
			{:else}
				<div class="value">
					{#each savedLinks as field (field)}
						<span>{GROUP_LINK_LABELS[field]} <span class="detail">{shortUrl(group[field]!)}</span></span>
					{:else}
						<span class="detail">Aucun lien</span>
					{/each}
				</div>
				<button type="button" id="edit-links" class="btn btn-ghost btn-sm btn-icon" title="Modifier les liens" aria-label="Modifier les liens vers les réseaux" onclick={() => edit('links')}>
					<Icon name="pencil" />
				</button>
			{/if}
		</dd>
	</dl>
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
	dl { display: grid; grid-template-columns: 6rem 1fr; margin: 0; }
	dt, dd { padding: 0.9rem 0; border-bottom: 1px solid var(--color-border-light); }
	dt { color: var(--color-text-secondary); font-size: var(--text-sm); }
	dd { margin: 0; min-width: 0; display: flex; align-items: flex-start; gap: 0.5rem 1rem; }
	dt:first-of-type, dd:first-of-type { padding-top: 0; }
	dt:last-of-type, dd:last-of-type { border-bottom: none; }

	.value { min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; overflow-wrap: anywhere; }
	.detail { color: var(--color-text-secondary); font-size: var(--text-sm); }

	.fields { flex: 1; min-width: 0; max-width: 28rem; display: flex; flex-direction: column; gap: 0.4rem; }
	.fields label { font-size: var(--text-sm); font-weight: 600; color: var(--color-text-secondary); }
	.fields .form-input { margin-bottom: 0.4rem; }
	.form-hint, .message-error { margin: 0; }
	.form-actions { display: flex; gap: 0.5rem; margin-top: 0.35rem; }

	.logo, .photo { flex: none; object-fit: cover; border: 1px solid var(--color-border-light); }
	/* Fond blanc : un logo à fond transparent s'y lit comme dans l'aperçu d'un lien. */
	.logo { width: 4.5rem; height: 4.5rem; border-radius: 50%; background: #fff; }
	.photo { width: 7.5rem; aspect-ratio: 3 / 2; border-radius: var(--radius-lg); }
	.none { display: flex; align-items: center; justify-content: center; border-style: dashed; color: var(--color-text-muted); font-size: var(--text-xs); }

	/* Sur le fond des bandeaux, où il paraîtra. */
	.emblem {
		flex: none; display: block; width: 7.5rem; aspect-ratio: 1; padding: 0.75rem; overflow: hidden;
		border-radius: var(--radius-lg); background: var(--sleeve-bg);
	}
	.emblem-form { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.6rem; }
	fieldset { display: flex; flex-wrap: wrap; gap: 0.75rem 1rem; margin: 0; padding: 0; border: 0; }
	.emblem-choice { display: flex; flex-direction: column; gap: 0.4rem; font-size: var(--text-sm); cursor: pointer; }
	.emblem-choice .emblem { width: 9rem; }
	.emblem-choice:has(:checked) .emblem { outline: 3px solid var(--color-primary); outline-offset: 2px; }
	.emblem-choice:has(:checked) { font-weight: 600; }
	.emblem-name { display: flex; align-items: center; gap: 0.4rem; min-height: 2.125rem; }

	.image-side { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.45rem; }
	.commands { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; font-size: var(--text-sm); }
	.commands form { margin: 0; }
	.choose { position: relative; gap: 0.35rem; cursor: pointer; }
	.choose.disabled { opacity: var(--disabled-opacity); cursor: progress; }
	.choose:has(:focus-visible) { outline: 2px solid var(--color-accent); outline-offset: 2px; }
	.file-input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

	@media (max-width: 640px) {
		dl { grid-template-columns: 1fr; }
		dt { padding-bottom: 0.3rem; border-bottom: none; }
		dd, dd:first-of-type { padding-top: 0; }
		/* Les trois côte à côte : on choisit en comparant. */
		fieldset { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
		.emblem-choice .emblem { width: 100%; padding: 0.5rem; }
		.emblem-name { align-items: flex-start; font-size: var(--text-xs); }
	}
</style>
