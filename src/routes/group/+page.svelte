<script lang="ts">
	import type { PageData, ActionData } from './$types'
	import { tick, type ComponentProps } from 'svelte'
	import { enhance } from '$app/forms'
	import { formatDateOnly } from '$lib/date'
	import {
		formatBytes,
		formatDurationLong,
		GROUP_LINK_LABELS,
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
	import Menu from '$lib/components/Menu.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import SessionCard from '$lib/components/SessionCard.svelte'
	import SessionListRow from '$lib/components/SessionListRow.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'
	import { groupRoleChangeRequest, removeMemberRequest } from '$lib/group-roles'
	import GroupIdentity from '$lib/components/GroupIdentity.svelte'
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

	const listensFacts = $derived.by(() => {
		if (!data.listens?.takes) return ''
		const { takes, never } = data.listens
		return never > 0 ? `${plural(never, 'prise')} jamais ${never > 1 ? 'écoutées' : 'écoutée'}` : `${plural(takes, 'prise')}, toutes écoutées`
	})

	let busyMemberId = $state<number | null>(null)
	let menuMemberId = $state<number | null>(null)
	let addingByNickname = $state(false)
	let invitations = $state<GroupInvitations>()

	const LINK_FIELDS = Object.keys(GROUP_LINK_LABELS) as GroupLinkField[]
	const groupLinks = $derived(
		data.group ? LINK_FIELDS.filter((f) => data.group[f]).map((f) => ({ field: f, url: data.group[f] as string })) : []
	)

	function askRemoval(memberId: number) {
		menuMemberId = null
		;(document.getElementById(`remove-member-${memberId}`) as HTMLFormElement | null)?.requestSubmit()
	}

	// Sous la liste des membres : sans y amener, on arriverait en haut de l'onglet sans voir où inviter.
	async function invite() {
		tab = 'Gestion'
		await tick()
		invitations?.show()
	}

	// Le lien est en bas de l'onglet : la liste des lieux se lit depuis ses rubriques.
	async function openPlaces() {
		tab = 'Lieux'
		await tick()
		document.querySelector('.page-tabs')?.scrollIntoView({ block: 'start' })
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
			shortName={data.group.short_name}
			emblem={data.group.emblem}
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
				<button type="button" class="btn btn-secondary" onclick={invite}><Icon name="plus" /> Inviter un membre</button>
			{/if}
			<p class="leave"><a href="/profile#groupe-{data.group.id}">Quitter le groupe</a></p>
		{:else if tab === 'Lieux'}
			<GroupPlaces
				places={data.places as GroupPlace[]}
				canManage={data.canManage}
				error={form?.error && ['addPlace', 'updatePlace', 'removePlace'].includes(form.action as string)
					? (form.error as string)
					: null}
			/>
		{:else}
			<!-- En tête : c'est ce qu'un admin vient relire, le reste de l'onglet se règle rarement. -->
			<a class="listens" href="/group/listens">
				<span class="listens-icon"><Icon name="headphones" size="1.35rem" /></span>
				<span class="listens-text">
					<strong>Écoutes des prises</strong>
					<span>Qui a écouté quoi{listensFacts ? ` · ${listensFacts}` : ''}</span>
				</span>
				<Icon name="chevron-right" />
			</a>
			<a class="listens" href="/group/analyses">
				<span class="listens-icon"><Icon name="waveform" size="1.35rem" /></span>
				<span class="listens-text">
					<strong>Analyses des prises</strong>
					<span>{data.analyses ? `${data.analyses.done} sur ${data.analyses.done + data.analyses.missing} analysées` : ''}</span>
				</span>
				<Icon name="chevron-right" />
			</a>

			<section class="section">
				<h2 class="section-title">Membres ({data.members.length})</h2>
				<ul class="roster">
					{#each data.members as m (m.id)}
						<li>
							<Avatar userId={m.id} name={m.display_name} version={m.avatar_version} size="2.25rem" />
							<div class="roster-who">
								<a class="roster-name" href="/members/{m.id}">{m.display_name}</a>
								{#if m.instruments?.length}
									<span class="roster-plays">{m.instruments.join(' · ')}</span>
								{:else if m.id === data.user?.id}
									<a href="/profile#groupes" class="roster-plays">Dire ce que vous jouez</a>
								{/if}
							</div>
							<div class="roster-roles">
								{#if !m.active}<span class="badge badge-user" title="Ce compte ne peut plus se connecter">Inactif</span>{/if}
								{#if data.canSeeGlobalRole && m.global_role !== 'user'}
									<span class="badge badge-{m.global_role}" title="Rôle sur toute la plateforme">
										{ROLE_LABELS[m.global_role] ?? m.global_role}
									</span>
								{/if}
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
							</div>
							<div class="roster-menu">
								<!-- Retirer un admin de groupe revient à lui retirer son rôle :
								     le serveur le réserve au superadmin, l'écran suit la même règle. -->
								{#if m.group_role !== 'admin' || data.canAssignAdmin}
									<!-- Hors du menu, qui se referme avant la réponse à la confirmation. -->
									<form
										method="POST"
										action="?/removeMember"
										id="remove-member-{m.id}"
										hidden
										use:enhance={({ formElement, cancel }) => {
											if (ask.intercept(formElement, cancel, removeMemberRequest(m.display_name, data.shareCounts[m.id]))) return
											busyMemberId = m.id
											return async ({ update }) => { await update(); busyMemberId = null }
										}}
									>
										<input type="hidden" name="user_id" value={m.id} />
									</form>
									<Menu bind:open={() => menuMemberId === m.id, (open) => (menuMemberId = open ? m.id : null)} --menu-min-width="12rem">
										{#snippet trigger(menu)}
											<button {...menu} type="button" class="btn btn-ghost btn-sm btn-icon" title="Autres actions" aria-label="Autres actions sur {m.display_name}" disabled={busyMemberId === m.id}>
												<Icon name="more" />
											</button>
										{/snippet}
										<a href="/members/{m.id}" class="menu-item" role="menuitem"><Icon name="user" /> Voir sa fiche</a>
										<button type="button" class="menu-item" role="menuitem" onclick={() => askRemoval(m.id)}><Icon name="trash" /> Retirer du groupe…</button>
									</Menu>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
				{#if form?.error && (form?.action === 'removeMember' || form?.action === 'updateRole')}
					<p class="message-error" role="alert">{form.error}</p>
				{/if}
			</section>

			<GroupInvitations
				bind:this={invitations}
				invitations={data.invitations}
				canAssignAdmin={data.canAssignAdmin}
				available={data.canSendMail}
				days={data.invitationDays}
				result={form?.action === 'invitations' ? form : null}
			>
				<!-- Ajout par pseudo exact : un admin de groupe n'a pas à voir l'annuaire
				     des comptes des autres groupes de la plateforme. -->
				{#if data.canSendMail}
					<p class="by-nickname">
						Déjà un compte ?
						<button type="button" class="btn-link" aria-expanded={addingByNickname} onclick={() => (addingByNickname = !addingByNickname)}>Ajouter par pseudo</button>
					</p>
				{/if}
				{#if addingByNickname || !data.canSendMail}
					<div class="reveal">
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
							<button type="submit" class="btn btn-secondary">Ajouter</button>
						</form>
						<p class="form-hint">Le pseudo exact. Le membre est ajouté aussitôt, avec le rôle « Membre ».</p>
					</div>
				{/if}
				{#if form?.action === 'addMember' && form?.error}
					<p class="message-error" role="alert">{form.error}</p>
				{:else if form?.action === 'addMember' && form?.added}
					<p class="message-ok" role="status">{form.added} a rejoint le groupe.</p>
				{/if}
			</GroupInvitations>

			{#key data.group.id}
				<GroupIdentity group={data.group as ComponentProps<typeof GroupIdentity>['group']} />
			{/key}

			<p class="admin-links">
				<button type="button" class="link-more" onclick={openPlaces}>Gérer les lieux <Icon name="chevron-right" size="0.9em" /></button>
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

	.listens {
		display: flex; align-items: center; gap: .85rem; margin-bottom: 1.75rem; padding: .85rem 1rem;
		border: 1px solid var(--color-border-light); border-radius: var(--radius-card); color: var(--color-text); text-decoration: none;
	}
	.listens:has(+ .listens) { margin-bottom: var(--space-3); }
	.listens:hover { border-color: var(--color-accent); }
	.listens-icon { flex: none; display: grid; color: var(--color-accent-dark); }
	.listens-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
	.listens-text > span { color: var(--color-text-secondary); font-size: var(--text-sm); }

	.admin-links { display: flex; flex-direction: column; align-items: flex-start; gap: .5rem; font-size: var(--text-sm); }

	button.link-more { padding: 0; border: none; background: none; font: inherit; font-weight: 600; cursor: pointer; }

	.leave { margin: 1.25rem 0 0; font-size: var(--text-sm); }
	.leave a { color: var(--color-text-secondary); }

	.roster { list-style: none; margin: 0; padding: 0; }
	.roster li { display: flex; align-items: center; gap: 0.5rem 0.75rem; padding: 0.6rem 0; border-bottom: 1px solid var(--color-border-light); }
	.roster-who { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
	.roster-name { color: inherit; font-weight: 600; text-decoration: none; }
	.roster-name:hover { text-decoration: underline; }
	.roster-plays { font-size: var(--text-xs); color: var(--color-text-secondary); }
	.roster-roles { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.35rem; }
	.roster-roles form { margin: 0; }
	/* Même largeur sans menu : les rôles restent alignés d'une ligne à l'autre. */
	.roster-menu { flex: none; width: 2.75rem; display: flex; justify-content: flex-end; }
	.role-select { padding: 0.2rem 0.4rem; font-size: var(--text-xs); }

	.section > .message-error { margin-top: 0.5rem; }

	.by-nickname { margin: 0.75rem 0 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.add-form { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.6rem; }
	.add-form .form-input { flex: 1 1 12rem; min-width: 0; }
</style>
