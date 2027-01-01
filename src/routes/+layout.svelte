<script lang="ts">
	import '../app.css'
	import type { LayoutData } from './$types'
	import { onNavigate } from '$app/navigation'
	import { navigating, page, updated } from '$app/state'
	import { onMount } from 'svelte'
	import { canManageGroup, isAdmin } from '$lib/types'
	import MiniPlayer from '$lib/components/MiniPlayer.svelte'
	import NotificationsMenu from '$lib/components/NotificationsMenu.svelte'
	import GroupSwitcher from '$lib/components/GroupSwitcher.svelte'
	import AddMenu from '$lib/components/AddMenu.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import Avatar from '$lib/components/Avatar.svelte'
	import AdminModeBanner from '$lib/components/AdminModeBanner.svelte'
	import MusicJobBanner from '$lib/components/MusicJobBanner.svelte'
	import LegalLinks from '$lib/components/LegalLinks.svelte'
	import { APP_VERSION } from '$lib/version'
	import { loadSeen, markSeen, pendingReleases, whatsNew } from '$lib/whats-new.svelte'
	import { isPending, shareMusicJobs, type MusicJobInfo } from '$lib/music-jobs'
	import type { IconName } from '$lib/icons'
	import { recordingOrigin } from '$lib/recording-origin'
	import { pageMotion, sharedVisual } from '$lib/page-motion'
	import { REVIEW_YEAR } from '$lib/year-review'
	import { canTransition, runTransition } from '$lib/view-transition'

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props()

	// Une navigation rapide ne doit pas clignoter : l'indicateur n'apparaît que si le
	// réseau tarde, c'est là seulement que le membre se demande si son toucher a porté.
	let slowNavigation = $state(false)
	$effect(() => {
		if (!navigating.to) {
			slowNavigation = false
			return
		}
		const timer = setTimeout(() => (slowNavigation = true), 250)
		return () => clearTimeout(timer)
	})

	// D'une page à l'autre (voir « Transitions » dans docs/features.md). Appelé une fois les données
	// chargées : l'animation ne s'ajoute pas à l'attente du réseau.
	onNavigate((navigation) => {
		const { from, to } = navigation
		if (!from || !to || !canTransition()) return
		// Le balayage de retour d'un téléphone a déjà montré le trajet.
		if (navigation.type === 'popstate' && navigation.event.hasUAVisualTransition) return
		// Les barres, photographiées à part, passeraient devant la fenêtre ouverte.
		if (document.querySelector('.modal-backdrop, .mini-player [role=dialog]')) return

		const motion = pageMotion(
			{ path: from.url.pathname, route: from.route.id },
			{ path: to.url.pathname, route: to.route.id },
			navigation.type === 'popstate' ? navigation.delta : null
		)
		return new Promise<void>((resolve) => {
			// `resolve` laisse SvelteKit changer la page, une fois l'ancienne photographiée.
			runTransition(motion, () => {
				resolve()
				// Rejetée si une autre navigation prend la suite.
				return navigation.complete.catch(() => {})
			}, sharedVisual(from.url.pathname, to.url.pathname)).catch(() => resolve())
		})
	})

	// Fermeture locale ; une nouvelle annonce du serveur réaffiche le bandeau.
	let groupSwitchNotice = $derived(data.group_switched_to)

	// Fermé, le bandeau de mise à jour ne revient pas dans cet onglet : actualiser coupe
	// la lecture en cours et un formulaire entamé, c'est au membre de choisir son moment.
	let updateNoticeDismissed = $state(false)

	// Annonce adressée au membre (src/lib/server/announcements.ts) : fermée ici aussitôt, et
	// en base pour ne revenir sur aucun appareil. La suivante paraît à la navigation d'après.
	let closedAnnouncements = $state<string[]>([])
	let failedDismissal = $state<string | null>(null)
	const announcementKey = $derived(data.announcement ? `${data.user?.id}:${data.announcement.id}` : null)
	const announcement = $derived(
		announcementKey && !closedAnnouncements.includes(announcementKey) ? data.announcement : null
	)

	async function closeAnnouncement(id: string) {
		const key = announcementKey
		if (!key || closedAnnouncements.includes(key)) return
		closedAnnouncements = [...closedAnnouncements, key]
		failedDismissal = null
		try {
			// Suivre le lien peut quitter la page avant la réponse.
			const response = await fetch(`/api/announcements/${encodeURIComponent(id)}/dismissal`, {
				method: 'POST', keepalive: true
			})
			if (!response.ok) throw new Error()
		} catch {
			closedAnnouncements = closedAnnouncements.filter(item => item !== key)
			failedDismissal = key
		}
	}
	let bannersHeight = $state(0)

	// Lu une fois connecté seulement : un visiteur de l'accueil public n'a rien « vu » à mémoriser.
	$effect(() => {
		if (data.user) loadSeen()
	})
	const newReleases = $derived(pendingReleases())

	// Les non lues des autres groupes : rendues avec la page, puis sondées comme la cloche.
	// Une nouvelle valeur du serveur (navigation) reprend la main.
	// `raw` : un `$state` enveloppe ce qu'il garde, et `from` ne serait jamais égal à sa source.
	let polledUnread = $state.raw<{ from: unknown; value: Record<number, number> } | null>(null)
	const unreadByGroup = $derived(
		polledUnread && polledUnread.from === data.unread_by_group
			? polledUnread.value
			: (data.unread_by_group ?? {})
	)

	// Analyses de découpe laissées en route : rendues avec la page, puis suivies de près tant
	// qu'il en reste une en cours et que l'onglet se voit. Sinon, aucune requête.
	let polledJobs = $state.raw<{ from: unknown; value: MusicJobInfo[] } | null>(null)
	const musicJobs = $derived(
		polledJobs && polledJobs.from === data.music_jobs ? polledJobs.value : (data.music_jobs ?? [])
	)
	shareMusicJobs(() => musicJobs)
	const musicPending = $derived(musicJobs.some(isPending))
	$effect(() => {
		if (!musicPending) return
		async function refresh() {
			if (document.visibilityState !== 'visible') return
			const from = data.music_jobs
			try {
				const res = await fetch('/api/imports/music', { cache: 'no-store' })
				if (res.ok) polledJobs = { from, value: (await res.json()).jobs }
			} catch {
				// Hors ligne : le prochain tour réessaiera.
			}
		}
		const timer = setInterval(refresh, 5000)
		document.addEventListener('visibilitychange', refresh)
		return () => {
			clearInterval(timer)
			document.removeEventListener('visibilitychange', refresh)
		}
	})

	// Le cookie du groupe est commun aux onglets. Au retour dans cet onglet, on
	// recharge l'ensemble de la page si un autre onglet l'a changé.
	onMount(() => {
		let checking = false
		async function checkActiveGroup() {
			if (!data.user || checking || document.visibilityState !== 'visible') return
			checking = true
			try {
				const response = await fetch('/api/groups/switch', { cache: 'no-store' })
				if (!response.ok) return
				const { group_id } = await response.json()
				if (group_id !== data.user?.current_group_id) location.reload()
			} catch {
				// Hors ligne : le prochain retour dans l'onglet réessaiera.
			} finally {
				checking = false
			}
		}
		// Un onglet en arrière-plan voit ses minuteries ralenties, voire suspendues sur
		// téléphone : le retour dans l'onglet vérifie la version sans attendre le prochain tour.
		function checkUpdate() {
			if (document.visibilityState === 'visible' && !updated.current) updated.check()
		}
		async function refreshGroupUnread() {
			if (!data.user || data.user.groups.length < 2 || document.visibilityState !== 'visible') return
			try {
				const res = await fetch('/api/notifications?limit=1', { cache: 'no-store' })
				if (!res.ok) return
				const { unread_by_group } = await res.json()
				polledUnread = { from: data.unread_by_group, value: unread_by_group }
			} catch {
				// Hors ligne : la pastille garde sa valeur jusqu'au prochain tour.
			}
		}
		const unreadTimer = setInterval(refreshGroupUnread, 60_000)
		document.addEventListener('visibilitychange', refreshGroupUnread)
		window.addEventListener('focus', checkActiveGroup)
		document.addEventListener('visibilitychange', checkActiveGroup)
		document.addEventListener('visibilitychange', checkUpdate)
		return () => {
			clearInterval(unreadTimer)
			document.removeEventListener('visibilitychange', refreshGroupUnread)
			window.removeEventListener('focus', checkActiveGroup)
			document.removeEventListener('visibilitychange', checkActiveGroup)
			document.removeEventListener('visibilitychange', checkUpdate)
		}
	})

	// Une prise appartient à la page d'où on l'a ouverte : sous « Morceaux » depuis son
	// morceau, sous « Sessions » sinon (voir src/lib/recording-origin.ts).
	function sectionOf(url: URL) {
		if (!url.pathname.startsWith('/recording/')) return url.pathname
		return recordingOrigin(url) === 'song' ? '/songs/' : '/sessions/'
	}
	const sectionPath = $derived(sectionOf(page.url))
	// À l'œil, l'entrée touchée s'allume sans attendre sa page ; `aria-current` attend l'arrivée.
	const litPath = $derived(navigating.to ? sectionOf(navigating.to.url) : sectionPath)

	function inSection(prefix: string, path = sectionPath) {
		if (prefix === '/') return path === '/'
		return path === prefix || path.startsWith(prefix + '/')
	}
	const isLit = (section: string[]) => section.some((prefix) => inSection(prefix, litPath))

	// « page » sur la page même, « true » dans sa section (une session sous Sessions).
	function ariaCurrent(prefix: string, section = [prefix]): 'page' | 'true' | undefined {
		if (page.url.pathname === prefix) return 'page'
		return section.some((prefix) => inSection(prefix)) ? 'true' : undefined
	}

	const currentGroup = $derived(
		data.user?.groups.find((g) => g.id === data.user?.current_group_id)
	)

	type NavItem = { href: string; label: string; short: string; icon: IconName; section?: string[] }

	// Barre latérale (ordinateur) et rail (tablette) : `short` est le libellé du rail,
	// trop étroit pour « Tableau de bord ».
	const groupNav = $derived<NavItem[]>([
		{ href: '/', label: 'Tableau de bord', short: 'Accueil', icon: 'home' },
		{ href: '/fil', label: "Fil d'actualité", short: 'Fil', icon: 'feed' },
		// Deux vues, liste et calendrier (AgendaHeader.svelte), une seule entrée.
		{ href: '/sessions', label: 'Agenda', short: 'Agenda', icon: 'agenda', section: ['/sessions', '/agenda'] },
		{ href: '/songs', label: 'Morceaux', short: 'Morceaux', icon: 'music' },
		{ href: '/playlists', label: 'Playlists', short: 'Playlists', icon: 'playlist' },
		{ href: '/setlists', label: 'Setlists', short: 'Setlists', icon: 'list' },
		...(canManageGroup(data.user, data.user?.current_group_id)
			? [{ href: '/group?gerer', label: 'Gérer le groupe', short: 'Gérer', icon: 'settings', section: ['/group'] } satisfies NavItem]
			: []),
	])
	// Hors groupe : l'espace perso suit l'utilisateur quel que soit le groupe actif.
	const meNav: NavItem[] = [
		{ href: '/perso', label: 'Mon espace perso', short: 'Perso', icon: 'user' },
		{ href: `/bilan/${REVIEW_YEAR}`, label: `Mon bilan ${REVIEW_YEAR}`, short: 'Bilan', icon: 'music' },
		{ href: '/nouveautes', label: 'Nouveautés', short: 'Nouveau', icon: 'info' },
	]

	// Barre d'onglets (téléphone) : ce qu'on ouvre en répétition, le reste sous « Plus ».
	// Chaque onglet s'allume aussi sur les pages qu'il contient (une prise est sous Sessions).
	type Tab = { href: string; label: string; icon: IconName; section: string[] }
	const tabsBefore: Tab[] = [
		{ href: '/', label: 'Accueil', icon: 'home', section: ['/'] },
		{ href: '/sessions', label: 'Agenda', icon: 'agenda', section: ['/sessions', '/agenda'] },
	]
	const tabsAfter: Tab[] = [
		{ href: '/songs', label: 'Morceaux', icon: 'music', section: ['/songs'] },
		{
			href: '/plus',
			label: 'Plus',
			icon: 'grid',
			section: ['/plus', '/fil', '/playlists', '/setlists', '/perso', '/posts', '/group', '/members', '/profile', '/admin', '/mode-admin'],
		},
	]
</script>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href="/brand/bandstash-icone.svg" />
	<meta name="application-name" content="BandStash" />
</svelte:head>

{#snippet navLink(item: NavItem)}
	<li>
		<a href={item.href} class="sidebar-link" class:active={isLit(item.section ?? [item.href])} aria-current={ariaCurrent(item.href, item.section)}>
			<Icon name={item.icon} class="nav-icon" size="1rem" />
			<span class="nav-label">{item.label}</span>
			<span class="nav-short" aria-hidden="true">{item.short}</span>
		</a>
	</li>
{/snippet}

{#snippet tab(item: Tab)}
	<a href={item.href} class="tab" class:lit={isLit(item.section)} aria-current={ariaCurrent(item.href, item.section)}>
		<span class="tab-pill"><Icon name={item.icon} size="1.35rem" /></span>
		{item.label}
	</a>
{/snippet}

{#if data.user}
	<div class="app-shell">
		<header class="app-top-bar">
			<!-- Le logo mène à la présentation, à toutes les largeurs : le tableau de bord a déjà son
			     entrée de menu et son onglet. -->
			<a href="/accueil" class="brand" class:brand-always={!currentGroup} aria-label="Découvrir BandStash">
				<!-- Version en service : c'est elle qu'on cite pour signaler un souci. -->
				<span class="brand-text">
					<img src="/brand/bandstash-inverse.svg" alt="" width="144" height="16" />
					<span class="brand-version">v{APP_VERSION}</span>
				</span>
			</a>
			<!-- Au téléphone, la barre latérale n'existe plus : le groupe actif prend la
			     place du nom BandStash, et le logo se réduit à son vinyle, à droite. -->
			<div class="bar-group">
				<GroupSwitcher user={data.user} groups={data.user.groups} currentGroupId={data.user.current_group_id} {unreadByGroup} variant="bar" />
			</div>
			<div class="top-spacer"></div>
			{#if data.user.current_group_id}
				<!-- Recréé à chaque bascule de groupe : liste, pastille locale et requêtes en
				     vol appartiennent au groupe précédent et ne doivent pas lui survivre. -->
				{#key data.user.current_group_id}
					<NotificationsMenu
						groupId={data.user.current_group_id}
						initialUnread={data.unread_notifications ?? 0}
					/>
				{/key}
			{/if}
			<a
				href="/profile"
				class="user-avatar"
				class:active={isLit(['/profile'])}
				aria-current={ariaCurrent('/profile')}
				title="{data.user.display_name} — mon profil"
			><Avatar userId={data.user.id} name={data.user.display_name} version={data.user.avatar_version} size="27px" /></a>
			{#if currentGroup}
				<a href="/accueil" class="brand-mark" aria-label="Découvrir BandStash">
					<img src="/brand/bandstash-icone-inverse.svg" alt="" width="30" height="30" />
				</a>
			{/if}
		</header>

		<div class="app-body">
			<!-- Ordinateur : barre latérale complète. Tablette : rail d'icônes. Téléphone :
			     masquée, remplacée par la barre d'onglets du bas. -->
			<nav class="app-sidebar" aria-label="Navigation principale">
				<div class="sidebar-group">
					<GroupSwitcher user={data.user} groups={data.user.groups} currentGroupId={data.user.current_group_id} {unreadByGroup} variant="sidebar" />
				</div>
				<div class="sidebar-add">
					<AddMenu variant="sidebar" hasGroup={!!data.user.current_group_id} />
				</div>

				<!-- Seule cette partie défile : le groupe et « Ajouter », au-dessus, ouvrent des
				     menus qui débordent sur la page, et un conteneur qui défile les couperait. -->
				<div class="sidebar-scroll">
					<p class="sidebar-section" id="nav-group">Groupe</p>
					<ul class="sidebar-nav" aria-labelledby="nav-group">
						{#each groupNav as item (item.href)}{@render navLink(item)}{/each}
					</ul>
					<p class="sidebar-section" id="nav-me">Moi</p>
					<ul class="sidebar-nav" aria-labelledby="nav-me">
						{#each meNav as item (item.href)}{@render navLink(item)}{/each}
					</ul>

					<div class="sidebar-spacer"></div>

					<!-- Le rail n'a pas la place du compte ni des liens légaux : ils sont sous « Plus ». -->
					<ul class="sidebar-nav rail-only">
						{@render navLink({ href: '/plus', label: 'Plus', short: 'Plus', icon: 'grid' })}
					</ul>

					<div class="full-only">
						{#if isAdmin(data.user.granted_role)}
							<ul class="sidebar-nav">
								{#if data.user.admin_until}
									{@render navLink({ href: '/admin', label: 'Admin', short: 'Admin', icon: 'settings' })}
								{:else}
									{@render navLink({ href: '/mode-admin', label: 'Mode admin', short: 'Admin', icon: 'lock' })}
								{/if}
							</ul>
						{/if}

						<div class="sidebar-account">
							<a href="/profile" class="sidebar-user" class:active={isLit(['/profile'])} aria-current={ariaCurrent('/profile')}>
								<span class="sidebar-avatar"><Avatar userId={data.user.id} name={data.user.display_name} version={data.user.avatar_version} size="21px" /></span>
								<span class="sidebar-username">{data.user.display_name}</span>
							</a>
							<form method="POST" action="/logout">
								<button type="submit" class="sidebar-logout" title="Se déconnecter">
									<Icon name="power" size="0.95rem" label="Se déconnecter" />
								</button>
							</form>
						</div>

						<div class="sidebar-legal">
							<LegalLinks compact home />
						</div>
					</div>
				</div>
			</nav>

			<div class="app-content" style="--banners-h: {bannersHeight}px">
				<!-- Collés sous la barre du haut : un bandeau qui défile avec la page se
				     manque dès qu'on a quitté le haut. Leur hauteur est publiée pour que
				     les éléments collés des pages (lecteur d'une prise) se calent dessous. -->
				<div class="app-banners" bind:clientHeight={bannersHeight}>
				{#if data.user.admin_until}<AdminModeBanner until={data.user.admin_until} />{/if}
				{#if updated.current && !updateNoticeDismissed}
					<!-- L'application chargée dans l'onglet n'est plus celle du serveur : ses
					     liens peuvent viser des fichiers qui n'existent plus. -->
					<div class="app-banner" role="status">
						<span>
							Une nouvelle version de BandStash est en ligne.
							<button type="button" class="btn-link" onclick={() => location.reload()}>Actualiser la page</button>
						</span>
						<button
							type="button"
							class="app-banner-close"
							aria-label="Fermer le bandeau de mise à jour"
							title="Fermer"
							onclick={() => (updateNoticeDismissed = true)}
						>
							<Icon name="close" size="1rem" />
						</button>
					</div>
				{/if}
				<MusicJobBanner jobs={musicJobs} />
				{#if newReleases.length > 0}
					<!-- Une version est sortie depuis la dernière visite de ce navigateur : le dire une
					     fois, le détail vit sur /nouveautes (qui marque aussi la version comme vue). -->
					<div class="app-banner" role="status">
						<span>
							Du nouveau dans BandStash depuis la v{whatsNew.seen}.
							<a href="/nouveautes" class="btn-link">Voir les nouveautés</a>
						</span>
						<button
							type="button"
							class="app-banner-close"
							aria-label="Fermer le bandeau des nouveautés"
							title="Fermer"
							onclick={markSeen}
						>
							<Icon name="close" size="1rem" />
						</button>
					</div>
				{/if}
				{#if announcement}
					{@const a = announcement}
					<div class="app-banner app-banner-announcement" role="status">
						<Icon name="info" size="1rem" />
						<span>
							{a.message}
							{#if failedDismissal === announcementKey}
								<strong>Fermeture non enregistrée. Réessaie dans un instant.</strong>
							{/if}
							{#if a.link}
								<a href={a.link.href} class="btn-link" onclick={() => closeAnnouncement(a.id)}>{a.link.label}</a>
							{/if}
						</span>
						<button
							type="button"
							class="app-banner-close"
							aria-label="Fermer l'annonce"
							title="Fermer"
							onclick={() => closeAnnouncement(a.id)}
						>
							<Icon name="close" size="1rem" />
						</button>
					</div>
				{/if}
				{#if groupSwitchNotice}
					<!-- Un lien reçu visait un autre groupe : la bascule a déjà eu lieu, mais
					     elle vaut pour tous les onglets — la taire serait plus déroutant. -->
					<div class="app-banner">
						<span>Groupe actif basculé sur <strong>{groupSwitchNotice}</strong> pour ouvrir ce lien.</span>
						<button
							type="button"
							class="app-banner-close"
							aria-label="Fermer le bandeau de changement de groupe"
							title="Fermer"
							onclick={() => (groupSwitchNotice = null)}
						>
							<Icon name="close" size="1rem" />
						</button>
					</div>
				{/if}
				</div>
				<!-- Pas sur une invitation, qui propose justement d'entrer dans un groupe. -->
				{#if data.user.groups.length === 0 && !page.url.pathname.startsWith('/invitation/')}
					<div class="no-group-banner">
						{#if isAdmin(data.user.granted_role)}
							Aucun groupe configuré. <a href="/admin/groups">Créer un groupe</a>
						{:else}
							Vous n'appartenez à aucun groupe. Contactez un administrateur.
						{/if}
					</div>
				{/if}
				{@render children()}
			</div>
		</div>

		<MiniPlayer />

		<nav class="tab-bar" aria-label="Navigation principale">
			{#each tabsBefore as item (item.href)}{@render tab(item)}{/each}
			<div class="tab-add">
				<AddMenu variant="tab" hasGroup={!!data.user.current_group_id} />
			</div>
			{#each tabsAfter as item (item.href)}{@render tab(item)}{/each}
		</nav>
	</div>
{:else}
	{@render children()}
{/if}

{#if slowNavigation}
	<div class="nav-progress" role="progressbar" aria-label="Chargement de la page"></div>
{/if}

<style>
	/* Barre indéterminée collée en haut de la fenêtre, au-dessus de tout (menus, modales). */
	.nav-progress {
		position: fixed;
		inset: 0 0 auto 0;
		height: 3px;
		z-index: 1000;
		overflow: hidden;
		background: var(--color-accent-light);
		pointer-events: none;
	}

	.nav-progress::before {
		content: '';
		position: absolute;
		inset: 0;
		width: 40%;
		background: var(--color-accent);
		animation: nav-progress-slide 1.1s ease-in-out infinite;
	}

	@keyframes nav-progress-slide {
		from { transform: translateX(-100%); }
		to { transform: translateX(250%); }
	}

	@media (prefers-reduced-motion: reduce) {
		.nav-progress::before { width: 100%; animation: none; opacity: 0.7; }
	}

	/* Trois mises en page, réglées ici seules :
	   - ordinateur (≥ 1024 px) : barre latérale complète, en sections ;
	   - tablette (641–1023 px) : rail d'icônes à court libellé, qui rend la largeur au contenu ;
	   - téléphone (≤ 640 px) : barre d'onglets en bas, groupe actif dans la barre du haut. */

	/* ─── Barre du haut ──────────────────────────── */
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 700;
		font-size: var(--text-base);
		color: #fff;
		text-decoration: none;
		white-space: nowrap;
		flex-shrink: 0;
		letter-spacing: -0.01em;
	}

	.brand-text {
		gap: 2px;
		display: flex;
		flex-direction: column;
		line-height: 1.1;
	}
	.brand-version {
		font-size: var(--text-2xs);
		font-weight: 400;
		letter-spacing: 0;
		color: var(--color-on-ink);
		font-variant-numeric: tabular-nums;
	}

	.bar-group { display: none; align-items: center; min-width: 0; }

	.brand-mark {
		display: none;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 38px;
		height: 44px;
	}

	.top-spacer { flex: 1; }

	.user-avatar {
		width: 30px;
		height: 30px;
		border-radius: 50%;
		display: flex;
		flex-shrink: 0;
		border: 1.5px solid var(--color-accent);
		text-decoration: none;
		transition: filter var(--motion-fast);
	}

	.user-avatar:hover,
	.user-avatar.active {
		filter: brightness(1.08);
		box-shadow: 0 0 0 2px rgba(226, 94, 54, 0.35);
	}

	/* ─── Barre latérale ─────────────────────────── */
	/* Au-dessus du contenu, que ses menus recouvrent. */
	.app-sidebar {
		overflow: visible;
		z-index: 20;
	}

	.sidebar-scroll {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		width: 100%;
	}

	.sidebar-group { margin-bottom: 10px; }
	.sidebar-add { margin-bottom: 6px; }

	.sidebar-section {
		margin: 12px 10px 4px;
		font-size: var(--text-2xs);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-on-ink);
	}

	.sidebar-nav {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.sidebar-link {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 10px;
		border-radius: var(--radius-md);
		font-size: var(--text-sm);
		color: var(--color-on-ink);
		text-decoration: none;
		transition: background var(--motion-fast), color var(--motion-fast);
	}

	.sidebar-link:hover {
		background: rgba(255,255,255,0.07);
		color: var(--color-on-ink-hover);
	}

	/* Teinté plutôt que plein : du blanc sur l'orange plein se lit mal, et l'orange plein
	   reste ainsi à « + Ajouter », juste au-dessus. Même marque que dans le rail. */
	.sidebar-link.active {
		background: rgba(226, 94, 54, 0.22);
		color: #fff;
	}
	.sidebar-link.active :global(.nav-icon) { color: var(--color-nav-active); opacity: 1; }

	/* L'icône est rendue par Icon.svelte : le style scopé ne l'atteint qu'en passant
	   par `:global`, gardé sous `.sidebar-link` pour ne pas devenir une règle globale. */
	.sidebar-link :global(.nav-icon) {
		opacity: 0.85;
		flex-shrink: 0;
	}

	.nav-short,
	.rail-only { display: none; }

	.sidebar-spacer { flex: 1; }

	.sidebar-account {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 6px;
		border-top: 1px solid rgba(255,255,255,0.08);
	}

	.sidebar-legal {
		padding: 0.25rem 12px 0.5rem;
		color: var(--color-on-ink);
	}

	.sidebar-account form {
		margin: 0;
		flex-shrink: 0;
	}

	.sidebar-user {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 4px;
		flex: 1;
		min-width: 0;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-lg);
	}

	.sidebar-user:hover,
	.sidebar-user.active {
		background: rgba(255,255,255,0.08);
	}

	.sidebar-logout {
		flex-shrink: 0;
		width: 24px;
		height: 24px;
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		border-radius: var(--radius-lg);
		color: var(--color-on-ink);
		font-size: var(--text-sm);
		cursor: pointer;
		transition: background var(--motion-fast), color var(--motion-fast);
	}

	.sidebar-logout:hover {
		background: rgba(255,255,255,0.08);
		color: #fff;
	}

	.sidebar-avatar {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		border: 1.5px solid var(--color-on-ink);
		display: flex;
		flex-shrink: 0;
		--avatar-bg: transparent;
		--avatar-fg: var(--color-on-ink);
	}

	.sidebar-username {
		font-size: var(--text-xs);
		color: var(--color-on-ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* ─── Barre d'onglets (téléphone) ────────────── */
	.tab-bar { display: none; }

	/* ─── Bandeaux d'information (`.app-banner`, src/app.css) ─ */
	.app-banners {
		position: sticky;
		top: var(--top-bar-h);
		z-index: 30;
	}

	/* Une annonce s'adresse au membre : teintée, pour ne pas se lire comme un avis système. */
	.app-banner-announcement {
		background: var(--color-accent-light);
		color: var(--color-text);
	}
	.app-banner-announcement > :global(svg) { flex-shrink: 0; color: var(--color-accent-dark); }

	/* ─── No-group banner ────────────────────────── */
	.no-group-banner {
		background: var(--color-warning-bg);
		border-bottom: 1px solid var(--color-warning-border);
		padding: 0.5rem 1rem;
		font-size: var(--text-sm);
		text-align: center;
		color: var(--color-warning-text);
	}

	.no-group-banner a {
		color: inherit;
		font-weight: 600;
	}

	/* ─── Tablette : la barre latérale devient un rail ─ */
	@media (min-width: 641px) and (max-width: 1023px) {
		.app-sidebar {
			width: 76px;
			align-items: center;
			padding: 10px 6px;
		}

		.sidebar-section,
		.full-only { display: none; }

		/* Le libellé complet reste le nom du lien pour les lecteurs d'écran ; à l'œil,
		   c'est le court qui s'affiche sous l'icône. */
		.nav-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.rail-only,
		.nav-short { display: flex; }

		.sidebar-nav { width: 100%; }

		.sidebar-link {
			flex-direction: column;
			gap: 3px;
			padding: 6px 0;
			font-size: var(--text-2xs);
			text-align: center;
		}

		/* Le groupe se réduit à sa pastille, l'ajout à son « + ». Leur nom reste dans
		   l'`aria-label` du bouton. */
		.sidebar-group :global(.gs-text),
		.sidebar-group :global(.gs-chevron),
		.sidebar-add :global(.add-label) { display: none; }

		.sidebar-group :global(.gs-trigger) {
			justify-content: center;
			padding: 4px;
			border: none;
			background: transparent;
		}

		.sidebar-group :global(.gs-trigger .gs-badge) {
			width: 40px;
			height: 40px;
			box-shadow: 0 0 0 2px var(--color-accent);
		}

		/* Le conteneur du menu prend toute la largeur du rail (le panneau s'y ancre) :
		   c'est lui qui centre le bouton. Rond, comme au centre de la barre d'onglets. */
		.sidebar-add { width: 100%; }
		.sidebar-add :global(.add-menu-sidebar) { justify-content: center; }

		.sidebar-add :global(.add-trigger-sidebar) {
			width: 44px;
			height: 44px;
			min-height: 0;
			border-radius: 50%;
			box-shadow: 0 4px 12px rgba(226, 94, 54, 0.35);
		}

		.sidebar-add :global(.add-trigger-sidebar svg) { width: 1.35rem; height: 1.35rem; }
	}

	/* ─── Téléphone : barre d'onglets en bas ─────── */
	@media (max-width: 640px) {
		.app-top-bar {
			padding: 0 0.4rem 0 0.6rem;
			gap: 0.4rem;
		}

		.brand:not(.brand-always),
		.user-avatar,
		.app-sidebar { display: none; }

		.bar-group,
		.brand-mark { display: flex; }

		.app-body { flex-direction: column; }

		.tab-bar {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 96;
			height: var(--footer-actions-h);
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			align-items: center;
			padding: 0 0.25rem;
			background: var(--color-nav);
			border-top: 1px solid rgba(255,255,255,0.08);
		}

		.tab {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 2px;
			min-height: 48px;
			justify-content: center;
			color: var(--color-on-ink);
			font-size: var(--text-2xs);
			font-weight: 500;
			text-decoration: none;
		}

		.tab-pill {
			display: flex;
			align-items: center;
			justify-content: center;
			width: 52px;
			height: 28px;
			border-radius: var(--radius-pill);
		}

		.tab.lit { color: #fff; font-weight: 600; }
		.tab.lit .tab-pill {
			background: rgba(226, 94, 54, 0.28);
			color: var(--color-nav-active);
		}

		.tab-add { display: flex; justify-content: center; }

		/* Pendant une captation, plus d'onglet à portée du pouce : la prise passe avant. */
		.app-shell:has(:global([data-capturing])) { --footer-actions-h: 0px; }
		.app-shell:has(:global([data-capturing])) .tab-bar { display: none; }

		/* Pendant la saisie d'une date dans le calendrier : un écran de passage, tout aux champs. */
		.app-shell:has(:global([data-entering])) { --footer-actions-h: 0px; --top-bar-h: 0px; }
		.app-shell:has(:global([data-entering])) :is(.app-top-bar, .app-banners, .tab-bar) { display: none; }
	}
</style>
