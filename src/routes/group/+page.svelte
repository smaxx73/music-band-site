<script lang="ts">
	import type { PageData, ActionData } from './$types'
	import { enhance } from '$app/forms'
	import { formatDateOnly } from '$lib/date'
	import {
		formatBytes,
		formatDurationLong,
		GROUP_LINK_LABELS,
		GROUP_SHORT_NAME_MAX,
		groupLogoThumbnailUrl,
		groupLogoUrl,
		groupPhotoUrl,
		isAdmin,
		type GroupLinkField,
		type SessionType
	} from '$lib/types'
	import { afterNavigate } from '$app/navigation'
	import { formatEventTime } from '$lib/event-time'
	import { activityHref } from '$lib/next-activity'
	import { sessionPhotoUrl } from '$lib/session-photo'
	import { page } from '$app/state'
	import { tabFromHash } from '$lib/page-tabs'
	import { relativeDayLabel } from '$lib/date'
	import Icon from '$lib/components/Icon.svelte'
	import Avatar from '$lib/components/Avatar.svelte'
	import GroupSleeve from '$lib/components/GroupSleeve.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import SessionCard from '$lib/components/SessionCard.svelte'
	import SessionListRow from '$lib/components/SessionListRow.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'
	import { groupRoleChangeRequest, removeMemberRequest } from '$lib/group-roles'
	import GroupInvitations from '$lib/components/GroupInvitations.svelte'
	import GroupPlaces from '$lib/components/GroupPlaces.svelte'
	import type { GroupPlace } from '$lib/places'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	const ask = createSubmitConfirm()

	const ROLE_LABELS: Record<string, string> = {
		user: 'Utilisateur',
		admin: 'Administrateur',
		superadmin: 'Super-admin'
	}

	const GROUP_ROLE_LABELS: Record<string, string> = {
		member: 'Membre',
		admin: 'Admin'
	}

	// Consulter d'un côté, gérer de l'autre : tout membre lit les trois premiers onglets,
	// l'admin du groupe trouve ses réglages dans le dernier.
	const TABS = ['Aperçu', 'Membres', 'Lieux', 'Gestion'] as const
	// `?gerer` (« Gérer le groupe ») plutôt que l'ancre : retoucher un lien vers l'ancre déjà
	// ouverte ne navigue pas, et ne ramènerait pas d'un autre onglet.
	const wantsManage = (url: URL | undefined) => data.canManage && !!url?.searchParams.has('gerer')
	let tab = $state<(typeof TABS)[number]>(wantsManage(page.url) ? 'Gestion' : 'Aperçu')
	function openTab(url: URL | undefined, fallback = tab) {
		const target = wantsManage(url) ? 'Gestion' : tabFromHash(TABS, url?.hash)
		tab = target && (target !== 'Gestion' || data.canManage) ? target : fallback
	}
	afterNavigate(({ to, type }) => openTab(to?.url, type === 'link' ? 'Aperçu' : tab))

	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`
	const facts = $derived(data.group ? [
		plural(data.group.member_count, 'membre'),
		plural(data.group.song_count, 'morceau', 'morceaux'),
		plural(data.group.session_count, 'session')
	].join(' · ') : '')
	type SessionRow = {
		id: number; date: string; start_time: string | null; duration_min: number | null; type: SessionType
		title: string | null; location: string | null; recording_count: number; total_duration_s: number; photo_version: number | null; song_titles: string[]
	}
	const lastSessions = $derived(data.lastSessions as unknown as SessionRow[])
	const figures = $derived(data.group ? [
		{ value: data.group.repertoire_count, label: 'au répertoire', href: '/songs' },
		{ value: data.group.recording_count, label: data.group.recording_count > 1 ? 'prises' : 'prise', href: '/sessions',
			title: data.group.video_only_count > 0 ? `dont ${data.group.video_only_count} vidéo seule` : undefined },
		{ value: data.group.recorded_s > 0 ? formatDurationLong(data.group.recorded_s) : '—', label: 'enregistrées', href: '/sessions' },
		{ value: data.group.playlist_count, label: data.group.playlist_count > 1 ? 'playlists' : 'playlist', href: '/playlists' }
	] : [])

	let busyMemberId = $state<number | null>(null)
	let logoError = $state<string | null>(null)
	let uploadingLogo = $state(false)
	let photoError = $state<string | null>(null)
	let uploadingPhoto = $state(false)

	const LINK_FIELDS = Object.keys(GROUP_LINK_LABELS) as GroupLinkField[]
	const LINK_PLACEHOLDERS: Record<GroupLinkField, string> = {
		youtube_url: 'youtube.com/@mongroupe',
		facebook_url: 'facebook.com/mongroupe',
		instagram_url: 'instagram.com/mongroupe'
	}
	const LOGO_MAX_BYTES = 2 * 1024 * 1024
	const PHOTO_MAX_BYTES = 8 * 1024 * 1024

	const groupLinks = $derived(
		data.group ? LINK_FIELDS.filter((f) => data.group[f]).map((f) => ({ field: f, url: data.group[f] as string })) : []
	)

	// Refus immédiat d'un fichier trop lourd, plutôt qu'après l'avoir envoyé :
	// le serveur applique de toute façon la même limite.
	function refuseTooLarge(e: Event, maxBytes: number, message: string): string | null {
		const input = e.currentTarget as HTMLInputElement
		const file = input.files?.[0]
		if (!file || file.size <= maxBytes) return null
		input.value = ''
		return message
	}

	function linkValue(field: GroupLinkField): string {
		const submitted = form?.action === 'updateLinks' && form && 'links' in form
			? (form.links as Record<string, string> | undefined)?.[field]
			: undefined
		return submitted ?? (data.group?.[field] as string | null) ?? ''
	}

	function formatCreatedAt(d: string | Date | null | undefined) {
		if (!d) return '—'
		return formatDateOnly(d, { day: 'numeric', month: 'long', year: 'numeric' })
	}

</script>

<!-- Une ancre tapée dans la barre d'adresse, page déjà ouverte : SvelteKit n'y voit pas de navigation. -->
<svelte:window onhashchange={() => { if (tabFromHash(TABS, location.hash)) openTab(new URL(location.hash, location.origin)) }} />

<svelte:head>
	<title>{data.group ? data.group.name : 'Mon groupe'}</title>
</svelte:head>

<main class="page page-wide">
	{#if !data.group}
		<h1>Mon groupe</h1>
		<p class="empty">Vous n'appartenez à aucun groupe actif.</p>
	{:else}
		<nav class="breadcrumb">
			<a href="/">Tableau de bord</a> /
			<span>{data.group.name}</span>
		</nav>

		<GroupSleeve
			id={data.group.id}
			name={data.group.name}
			photoVersion={data.group.photo_version}
			logoVersion={data.group.logo_version}
			{facts}
		>
			{#snippet actions()}
				{#each groupLinks as link}
					<a href={link.url} target="_blank" rel="noopener noreferrer" class="sleeve-btn">
						{GROUP_LINK_LABELS[link.field]} <Icon name="external" size="0.85rem" />
					</a>
				{/each}
			{/snippet}
		</GroupSleeve>

		<PageTabs label="Rubriques du groupe" bind:value={tab} tabs={[
			{ name: 'Aperçu' as const },
			{ name: 'Membres' as const, count: data.members.length },
			{ name: 'Lieux' as const, count: data.places.length },
			...(data.canManage ? [{ name: 'Gestion' as const }] : [])
		]} />

		{#if tab === 'Aperçu'}
			<ul class="figures">
				{#each figures as f}
					<li><a href={f.href} title={f.title}><strong>{f.value}</strong> {f.label}</a></li>
				{/each}
			</ul>

			{#if data.next}
				<section class="section">
					<h2 class="section-title">Prochaine activité</h2>
					<SessionCard
						href={activityHref(data.next)}
						date={data.next.date}
						type={data.next.type}
						title={data.next.title}
						time={formatEventTime(data.next.start_time, data.next.duration_min)}
						location={data.next.location}
						until={relativeDayLabel(data.next.date)}
						stats={null}
						groupName={data.group.name}
						groupLogo={data.group.logo_version ? groupLogoThumbnailUrl(data.group.id, data.group.logo_version) : null}
						photo={data.next.photo}
						members={data.next.members}
					/>
				</section>
			{/if}

			{#if lastSessions.length}
				<section class="section">
					<h2 class="section-title">Dernières sessions</h2>
					<ul class="sessions">
						{#each lastSessions as s (s.id)}
							<li>
								<SessionListRow
									id={s.id} date={s.date} time={formatEventTime(s.start_time, s.duration_min)} type={s.type}
									title={s.title} location={s.location} recordingCount={s.recording_count}
									durationS={s.total_duration_s} songTitles={s.song_titles}
									photoUrl={s.photo_version === null ? null : sessionPhotoUrl(s.id, s.photo_version)}
								/>
							</li>
						{/each}
					</ul>
					<a class="link-more" href="/sessions">Toutes les sessions <Icon name="chevron-right" size="0.9em" /></a>
				</section>
			{/if}

			<dl class="facts-list">
				<dt>Créé le</dt><dd>{formatCreatedAt(data.group.created_at)}</dd>
				<dt>Espace disque</dt><dd title="{data.audioBytes.toLocaleString('fr-FR')} octets">{formatBytes(data.audioBytes)}</dd>
			</dl>
		{:else if tab === 'Membres'}
			<ul class="gallery">
				{#each data.members as m (m.id)}
					<li class:inactive={!m.active}>
						<Avatar userId={m.id} name={m.display_name} version={m.avatar_version} size="5.5rem" full />
						<a class="member-name" href="/members/{m.id}">{m.display_name}</a>
						{#if m.instruments?.length}
							<span class="member-plays">{m.instruments.join(' · ')}</span>
						{:else if m.id === data.user?.id}
							<a href="/profile#groupes" class="member-plays own">Dire ce que vous jouez</a>
						{/if}
						{#if m.group_role === 'admin'}<span class="badge badge-group-admin">Admin</span>{/if}
					</li>
				{/each}
			</ul>
			{#if data.canManage}
				<button type="button" class="btn btn-secondary" onclick={() => (tab = 'Gestion')}><Icon name="plus" /> Inviter un membre</button>
			{/if}
		{:else if tab === 'Lieux'}
			<GroupPlaces
				places={data.places as GroupPlace[]}
				canManage={data.canManage}
				error={form?.error && ['addPlace', 'updatePlace', 'removePlace'].includes(form.action as string)
					? (form.error as string)
					: null}
			/>
		{:else}
			<section class="section">
				<h2 class="section-title">Nom du groupe</h2>
				<form
					method="POST"
					action="?/rename"
					class="links-form"
					use:enhance={() => ({ update }) => update({ reset: false })}
				>
					<label for="group-name">Nom</label>
					<input id="group-name" name="name" type="text" value={data.group.name} class="form-input" maxlength="80" required />
					<label for="group-short-name">Nom court</label>
					<input id="group-short-name" name="short_name" type="text" value={data.group.short_name ?? ''} class="form-input" maxlength={GROUP_SHORT_NAME_MAX} placeholder="Facultatif" autocomplete="off" aria-describedby="group-short-name-hint" />
					<div class="links-submit">
						<button type="submit" class="btn btn-primary">Enregistrer</button>
					</div>
				</form>
				<p id="group-short-name-hint" class="form-hint">Le nom court remplace le nom dans les menus, là où la place manque : {GROUP_SHORT_NAME_MAX} caractères au plus.</p>
				{#if form?.action === 'rename' && form?.error}
					<p class="message-error">{form.error}</p>
				{:else if form?.action === 'rename' && form && 'renamed' in form}
					<p class="message-ok">Nom enregistré.</p>
				{/if}
			</section>

			<section class="section">
				<h2 class="section-title">Membres ({data.members.length})</h2>
			<div class="table-scroll">
				<table class="data-table">
					<thead>
						<tr>
							<th>Nom</th>
							<th>Rôle dans le groupe</th>
							{#if data.canSeeGlobalRole}<th>Rôle global</th>{/if}
							{#if data.canManage}<th></th>{/if}
						</tr>
					</thead>
					<tbody>
						{#each data.members as m}
							<tr>
								<td class="name">
									<div class="member">
										<Avatar userId={m.id} name={m.display_name} version={m.avatar_version} size="2.25rem" />
										<div class="member-text">
											<a class="member-link" href="/members/{m.id}">{m.display_name}</a>
											{#if m.instruments?.length}
												<span class="member-instruments">{m.instruments.join(' · ')}</span>
											{:else if m.id === data.user?.id}
												<a href="/profile" class="member-instruments member-instruments-empty">Dire ce que vous jouez</a>
											{/if}
										</div>
									</div>
								</td>
								<td data-label="Groupe">
									{#if data.canAssignAdmin}
										<!-- Seul le superadmin peut attribuer ou retirer le rôle d'admin de groupe. -->
										<form
											method="POST"
											action="?/updateRole"
											use:enhance={({ formElement, cancel }) => {
												ask.intercept(formElement, cancel, groupRoleChangeRequest(formElement, m.display_name, m.group_role))
											}}
										>
											<input type="hidden" name="user_id" value={m.id} />
											<select
												name="role"
												class="form-input role-select"
												aria-label="Rôle de {m.display_name} dans le groupe"
												onchange={(e) => e.currentTarget.form?.requestSubmit()}
											>
												<option value="member" selected={m.group_role === 'member'}>Membre</option>
												<option value="admin" selected={m.group_role === 'admin'}>Admin</option>
											</select>
										</form>
									{:else}
										<span class="badge badge-group-{m.group_role}">
											{GROUP_ROLE_LABELS[m.group_role] ?? m.group_role}
										</span>
									{/if}
								</td>
								{#if data.canSeeGlobalRole}
									<td data-label="Global">
										<span class="badge badge-{m.global_role}">
											{ROLE_LABELS[m.global_role] ?? m.global_role}
										</span>
									</td>
								{/if}
								{#if data.canManage}
									<td class="actions">
										<!-- Retirer un admin de groupe revient à lui retirer son rôle :
										     le serveur le réserve au superadmin, l'écran suit la même règle. -->
										{#if m.group_role !== 'admin' || data.canAssignAdmin}
											<form
												method="POST"
												action="?/removeMember"
												use:enhance={({ formElement, cancel }) => {
													if (ask.intercept(formElement, cancel, removeMemberRequest(m.display_name, data.shareCounts[m.id]))) return
													busyMemberId = m.id
													return ({ update }) => { busyMemberId = null; return update() }
												}}
											>
												<input type="hidden" name="user_id" value={m.id} />
												<button type="submit" class="btn btn-danger btn-sm" disabled={busyMemberId === m.id}>
													{busyMemberId === m.id ? '…' : 'Retirer'}
												</button>
											</form>
										{/if}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

				{#if form?.error && (form?.action === 'removeMember' || form?.action === 'updateRole')}
					<p class="message-error">{form.error}</p>
				{/if}
			</section>

			<GroupInvitations
				invitations={data.invitations}
				canAssignAdmin={data.canAssignAdmin}
				available={data.canSendMail}
				days={data.invitationDays}
				result={form?.action === 'invitations' ? form : null}
			/>

			<!-- Ajout par pseudo exact : un admin de groupe n'a pas à voir l'annuaire
			     des comptes des autres groupes de la plateforme. -->
			<section class="section">
				<h2 class="section-title">Ajouter un compte existant</h2>
				<form method="POST" action="?/addMember" use:enhance class="add-form">
					<input
						name="nickname"
						type="text"
						class="form-input"
						placeholder="Pseudo du membre"
						aria-label="Pseudo du membre à ajouter"
						autocomplete="off"
						required
					/>
					<button type="submit" class="btn btn-primary">Ajouter</button>
				</form>
				<p class="form-hint">Le membre est ajouté avec le rôle « Membre ».</p>
				{#if form?.action === 'addMember' && form?.error}
					<p class="message-error">{form.error}</p>
				{:else if form?.action === 'addMember' && form?.added}
					<p class="message-ok">{form.added} a rejoint le groupe.</p>
				{/if}
			</section>

			<section class="section">
				<h2 class="section-title">Logo</h2>
				<div class="logo-editor">
					{#if data.group.logo_version}
						<img
							src={groupLogoUrl(data.group.id, data.group.logo_version)}
							alt="Logo actuel"
							class="logo-preview"
						/>
					{:else}
						<div class="logo-preview logo-empty">Aucun logo</div>
					{/if}

					<div class="logo-actions">
						<form
							method="POST"
							action="?/uploadLogo"
							enctype="multipart/form-data"
							class="add-form"
							use:enhance={() => {
								uploadingLogo = true
								return ({ update }) => { uploadingLogo = false; return update() }
							}}
						>
							<input
								name="logo"
								type="file"
								accept="image/png,image/jpeg,image/webp,image/gif"
								aria-label="Image du logo"
								class="input-file"
								onchange={(e) => (logoError = refuseTooLarge(e, LOGO_MAX_BYTES, 'Le logo ne peut pas dépasser 2 Mo.'))}
								required
							/>
							<button type="submit" class="btn btn-primary" disabled={uploadingLogo}>
								{uploadingLogo ? 'Envoi…' : data.group.logo_version ? 'Remplacer' : 'Envoyer'}
							</button>
						</form>
						<p class="form-hint">PNG, JPEG, WebP ou GIF, 2 Mo maximum. Une image carrée rend le mieux.</p>

						{#if data.group.logo_version}
							<form
								method="POST"
								action="?/removeLogo"
								use:enhance={({ formElement, cancel }) => {
									ask.intercept(formElement, cancel, {
										level: 'warning',
										title: 'Retirer le logo ?',
										message: "Le groupe n'aura plus de logo, ni dans la barre du haut ni dans l'aperçu des liens d'écoute. Un nouveau pourra être envoyé.",
										confirmLabel: 'Retirer le logo'
									})
								}}
							>
								<button type="submit" class="btn btn-danger btn-sm">Retirer le logo</button>
							</form>
						{/if}
					</div>
				</div>
				{#if logoError}
					<p class="message-error">{logoError}</p>
				{:else if (form?.action === 'uploadLogo' || form?.action === 'removeLogo') && form?.error}
					<p class="message-error">{form.error}</p>
				{/if}
			</section>

			<section class="section">
				<h2 class="section-title">Photo du groupe</h2>
				<div class="logo-editor">
					{#if data.group.photo_version}
						<img
							src={groupPhotoUrl(data.group.id, data.group.photo_version)}
							alt={data.group.name}
							class="photo-preview"
						/>
					{:else}
						<div class="photo-preview logo-empty">Aucune photo</div>
					{/if}

					<div class="logo-actions">
						<form
							method="POST"
							action="?/uploadPhoto"
							enctype="multipart/form-data"
							class="add-form"
							use:enhance={() => {
								uploadingPhoto = true
								return ({ update }) => { uploadingPhoto = false; return update() }
							}}
						>
							<input
								name="photo"
								type="file"
								accept="image/png,image/jpeg,image/webp,image/gif"
								aria-label="Photo du groupe"
								class="input-file"
								onchange={(e) => (photoError = refuseTooLarge(e, PHOTO_MAX_BYTES, 'La photo ne peut pas dépasser 8 Mo.'))}
								required
							/>
							<button type="submit" class="btn btn-primary" disabled={uploadingPhoto}>
								{uploadingPhoto ? 'Envoi…' : data.group.photo_version ? 'Remplacer' : 'Envoyer'}
							</button>
						</form>
						<p class="form-hint">
							En fond de la prochaine activité sur l'accueil, quand sa session n'a pas sa propre photo.
							Vue par les membres du groupe seulement. PNG, JPEG, WebP ou GIF, 8 Mo maximum.
						</p>

						{#if data.group.photo_version}
							<!-- Pas de confirmation : le vinyle revient, et la photo se redépose. -->
							<form method="POST" action="?/removePhoto" use:enhance>
								<button type="submit" class="btn btn-danger btn-sm">Retirer la photo</button>
							</form>
						{/if}
					</div>
				</div>
				{#if photoError}
					<p class="message-error">{photoError}</p>
				{:else if (form?.action === 'uploadPhoto' || form?.action === 'removePhoto') && form?.error}
					<p class="message-error">{form.error}</p>
				{/if}
			</section>

			<section class="section">
				<h2 class="section-title">Réseaux</h2>
				<form
					method="POST"
					action="?/updateLinks"
					class="links-form"
					use:enhance={() => ({ update }) => update({ reset: false })}
				>
					{#each LINK_FIELDS as field}
						<label for="link-{field}">{GROUP_LINK_LABELS[field]}</label>
						<input
							id="link-{field}"
							name={field}
							type="text"
							inputmode="url"
							class="form-input"
							placeholder={LINK_PLACEHOLDERS[field]}
							value={linkValue(field)}
							autocomplete="off"
						/>
					{/each}
					<div class="links-submit">
						<button type="submit" class="btn btn-primary">Enregistrer</button>
					</div>
				</form>
				<p class="form-hint">Laisser un champ vide retire le lien.</p>
				{#if form?.action === 'updateLinks' && form?.error}
					<p class="message-error">{form.error}</p>
				{:else if form?.action === 'updateLinks' && form && 'saved' in form}
					<p class="message-ok">Liens enregistrés.</p>
				{/if}
			</section>

			<p class="admin-links">
				<a class="link-more" href="/group/listens">Écoutes des prises <Icon name="chevron-right" size="0.9em" /></a>
				{#if isAdmin(data.user?.role)}
					<a class="link-more" href="/admin/groups/{data.group.id}">Gérer ce groupe dans l'administration <Icon name="chevron-right" size="0.9em" /></a>
				{/if}
			</p>
		{/if}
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
	.figures { list-style: none; margin: 0 0 2rem; padding: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: .8rem; }
	.figures a {
		display: flex; flex-direction: column; padding: .8rem 1rem; border: 1px solid var(--color-border-light); border-radius: var(--radius-card);
		color: var(--color-text-secondary); font-size: var(--text-sm); text-decoration: none;
	}
	.figures a:hover { border-color: var(--color-accent); }
	.figures strong { color: var(--color-text); font-size: var(--text-xl); letter-spacing: -.02em; }
	@media (max-width: 640px) { .figures { grid-template-columns: 1fr 1fr; gap: .6rem; } }

	.sessions { list-style: none; margin: 0 0 .6rem; padding: 0; container: session-rows / inline-size; }

	.gallery { list-style: none; margin: .5rem 0 1.75rem; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr)); gap: 1.6rem 1rem; }
	.gallery li { position: relative; display: flex; flex-direction: column; align-items: center; gap: .3rem; text-align: center; }
	.gallery .inactive { opacity: .55; }
	.member-name { margin-top: .35rem; color: var(--color-text); font-weight: 650; text-decoration: none; overflow-wrap: anywhere; }
	.member-name::after { content: ''; position: absolute; inset: 0; }
	.gallery li:hover .member-name { color: var(--color-accent-dark); }
	.member-plays { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.member-plays.own { position: relative; z-index: 1; }

	.admin-links { display: flex; flex-direction: column; align-items: flex-start; gap: .5rem; font-size: var(--text-sm); }

	.member { display: flex; align-items: center; gap: 0.65rem; }
	.member-text { display: flex; flex-direction: column; min-width: 0; }
	.member-link { color: inherit; text-decoration: none; }
	.member-link:hover { text-decoration: underline; }
	.member-instruments { font-size: var(--text-xs); color: var(--color-text-secondary); font-weight: 400; }
	.member-instruments-empty { color: var(--color-text-muted); }

	.section > .message-error,
	.section > .message-ok { margin-top: 0.5rem; }

	/* Fond blanc : un logo à fond transparent s'y lit comme dans l'aperçu d'un lien. */
	.logo-preview {
		border-radius: 50%;
		object-fit: cover;
		border: 1px solid var(--color-border-light);
		background: #fff;
		flex-shrink: 0;
	}

	.logo-preview { width: 96px; height: 96px; }

	.photo-preview {
		width: 12rem;
		aspect-ratio: 3 / 2;
		object-fit: cover;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-xl);
		flex-shrink: 0;
	}

	.logo-editor {
		display: flex;
		gap: 1.25rem;
		align-items: flex-start;
		flex-wrap: wrap;
	}

	.logo-empty {
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--color-text-muted);
		font-size: var(--text-xs);
		border-style: dashed;
	}

	.logo-actions {
		flex: 1 1 16rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.logo-actions .form-hint { margin: 0; }

	.input-file {
		flex: 1 1 12rem;
		min-width: 0;
		font-size: var(--text-sm);
	}

	.links-form {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.5rem 1rem;
		align-items: center;
	}
	.links-form label { font-weight: 600; color: var(--color-text-secondary); font-size: var(--text-sm); }
	.links-submit { grid-column: 2; }

	@media (max-width: 480px) {
		.links-form { grid-template-columns: 1fr; }
		.links-submit { grid-column: 1; }
	}

	.name { font-weight: 600; }

	.add-form { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.add-form .form-input { flex: 1 1 12rem; min-width: 0; }

	.role-select { padding: 0.2rem 0.4rem; font-size: var(--text-xs); }

	.actions { text-align: right; }

	/* Sous 640 px le tableau devient une pile de cartes (voir app.css) :
	   le nom prend toute la ligne, les rôles et le retrait se rangent dessous. */
	@media (max-width: 640px) {
		td.name { flex: 1 1 100%; font-size: var(--text-base); }
		td.actions { margin-left: auto; }

		/* Le sélecteur de rôle vit dans un <form> : en ligne, il reste sur la ligne du libellé. */
		td[data-label] form { display: inline-flex; vertical-align: middle; }
	}
</style>
