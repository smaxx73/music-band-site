<script lang="ts">
	import { formatEventTime } from '$lib/event-time'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData, Snapshot } from './$types'
	import { invalidateAll, goto } from '$app/navigation'
	import { tick, untrack } from 'svelte'
	import { page } from '$app/state'
	import { formatDateOnly, localDateOnly, relativeDayLabel, toDateOnly } from '$lib/date'
	import { searchKey, searchTerms } from '$lib/search'
	import Icon from '$lib/components/Icon.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import NewDateForm, { type CreatedDate } from '$lib/components/NewDateForm.svelte'
	import LibraryToolbar from '$lib/components/LibraryToolbar.svelte'
	import AgendaHeader from '$lib/components/AgendaHeader.svelte'
	import UpcomingRow from '$lib/components/UpcomingRow.svelte'
	import { activityHref } from '$lib/next-activity'
	import { sessionPhotoUrl } from '$lib/session-photo'
	import SessionCard from '$lib/components/SessionCard.svelte'
	import SessionListRow from '$lib/components/SessionListRow.svelte'
	import Menu from '$lib/components/Menu.svelte'
	import { groupLogoThumbnailUrl, SESSION_TYPES, formatDurationLong, sessionTypeLabel, type SessionType } from '$lib/types'

	let { data }: { data: PageData } = $props()


	type SessionRow = {
		id: number
		date: string
		start_time: string | null
		duration_min: number | null
		type: SessionType
		title: string | null
		location: string | null
		members: string[]
		song_count: number
		recording_count: number
		total_duration_s: number
		photo_version: number | null
		photo_veil: number | null
		notes: string | null
		song_titles: string[]
	}

	const sessions = $derived(data.sessions as unknown as SessionRow[])
	const activeGroup = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id) ?? null)
	const groupName = $derived(activeGroup?.name ?? null)
	const groupLogo = $derived(activeGroup?.logo_version ? groupLogoThumbnailUrl(activeGroup.id, activeGroup.logo_version) : null)

	// ─── À venir / passées ───
	// Jour civil de l'appareil : une session datée d'aujourd'hui est encore à venir —
	// c'est celle qu'on s'apprête à jouer, ou qu'on joue.
	const today = localDateOnly()

	// À venir : la plus proche d'abord, avec ou sans session — une date posée au calendrier
	// n'en a une qu'à sa première prise.
	const sessionById = $derived(new Map(sessions.map((s) => [s.id, s])))
	const upcoming = $derived(data.upcoming.filter((a) => a.date >= today))
	const next = $derived(upcoming.at(0))
	const later = $derived(upcoming.slice(1))
	const pastSessions = $derived(sessions.filter((s) => toDateOnly(s.date) < today))

	/** « Aujourd'hui », « Demain », « Dans 5 jours », « Dans 3 semaines ». */
	function untilLabel(date: string): string {
		return toDateOnly(date) <= today ? "Aujourd'hui" : relativeDayLabel(date, today)
	}

	// ─── Recherche dans les sessions passées (côté client : la liste complète est chargée) ───
	let typeFilter = $state<string>('all')
	let query = $state('')
	const terms = $derived(searchTerms(query))

	// Repliée par défaut : on parcourt la liste bien plus souvent qu'on n'y cherche, et
	// la barre de recherche n'a pas à occuper la hauteur de l'écran en l'attendant.
	let searchOpen = $state(false)
	let searchInput = $state<HTMLInputElement | null>(null)

	async function openSearch() {
		searchOpen = true
		await tick()
		searchInput?.focus()
	}

	// Refermer, c'est renoncer à la recherche : un filtre resté actif derrière une barre
	// repliée cacherait des sessions sans le dire.
	function closeSearch() {
		query = ''
		typeFilter = 'all'
		searchOpen = false
	}

	// Revenir d'une session à la liste retrouve la recherche telle qu'on l'avait laissée.
	export const snapshot: Snapshot<{ query: string; typeFilter: string; searchOpen: boolean }> = {
		capture: () => ({ query, typeFilter, searchOpen }),
		restore: (value) => {
			query = value.query
			typeFilter = value.typeFilter
			searchOpen = value.searchOpen
		}
	}

	const typeCounts = $derived.by(() => {
		const counts: Record<string, number> = { all: pastSessions.length }
		for (const s of pastSessions) counts[s.type] = (counts[s.type] ?? 0) + 1
		return counts
	})

	const filters = $derived([
		{ value: 'all', label: 'Toutes', count: typeCounts.all },
		...SESSION_TYPES.filter((type) => typeCounts[type]).map((type) => ({ value: type, label: sessionTypeLabel(type), count: typeCounts[type] }))
	])

	/**
	 * Tout ce qui peut aider à retrouver une session : ce qu'on y a joué, où, avec qui,
	 * et sa date en toutes lettres — « mars », « 2025 » ou « samedi » la retrouvent.
	 */
	const searchIndex = $derived(
		new Map(
			pastSessions.map((s) => [
				s.id,
				searchKey(
					[
						s.title,
						s.location,
						s.notes,
						sessionTypeLabel(s.type),
						formatDate(s.date),
						...(s.members ?? []),
						...(s.song_titles ?? [])
					]
						.filter(Boolean)
						.join('\n')
				)
			])
		)
	)

	// Chaque mot doit se trouver quelque part : « sunny elise » = Sunny joué chez Élise.
	const filteredSessions = $derived(
		pastSessions.filter((s) => {
			if (typeFilter !== 'all' && s.type !== typeFilter) return false
			if (terms.length === 0) return true
			const haystack = searchIndex.get(s.id) ?? ''
			return terms.every((t) => haystack.includes(t))
		})
	)

	/** Les morceaux joués que la recherche désigne : c'est souvent pour eux qu'on cherche. */
	function matchedSongs(s: SessionRow): string[] {
		if (terms.length === 0) return []
		return (s.song_titles ?? []).filter((title) => {
			const key = searchKey(title)
			return terms.some((t) => key.includes(t))
		})
	}

	function clearSearch() {
		query = ''
		typeFilter = 'all'
	}

	// ─── Repères temporels : par mois, les sessions arrivant triées par date décroissante ───
	// Un groupe qui répète deux fois par semaine fait une centaine de sessions par an :
	// l'année seule ne suffisait plus à s'y retrouver.
	type MonthGroup = {
		key: string // « 2026-11 », aussi l'ancre de la section
		year: string
		label: string // « Novembre 2026 »
		short: string // « nov. »
		sessions: SessionRow[]
		durationS: number
	}

	const sessionsByMonth = $derived.by(() => {
		const groups: MonthGroup[] = []
		for (const s of filteredSessions) {
			const key = toDateOnly(s.date).slice(0, 7)
			let last = groups[groups.length - 1]
			if (last?.key !== key) {
				const label = formatDateOnly(s.date, { month: 'long', year: 'numeric' })
				last = {
					key,
					year: key.slice(0, 4),
					label: label.charAt(0).toUpperCase() + label.slice(1),
					short: formatDateOnly(s.date, { month: 'short' }),
					sessions: [],
					durationS: 0
				}
				groups.push(last)
			}
			last.sessions.push(s)
			last.durationS += s.total_duration_s
		}
		return groups
	})

	const years = $derived.by(() => {
		const list: { year: string; count: number; firstKey: string }[] = []
		for (const m of sessionsByMonth) {
			const last = list[list.length - 1]
			if (last?.year === m.year) last.count += m.sessions.length
			else list.push({ year: m.year, count: m.sessions.length, firstKey: m.key })
		}
		return list
	})

	function monthSummary(m: MonthGroup) {
		const n = m.sessions.length
		return [`${n} session${n > 1 ? 's' : ''}`, m.durationS > 0 ? formatDurationLong(m.durationS) : null]
			.filter(Boolean)
			.join(' · ')
	}

	// ─── Mois en cours de lecture ───
	// La barre des mois reste collée en haut pendant le défilement et y allume le mois
	// qu'on lit : c'est ce qui dit où l'on est dans une longue liste.
	let activeKey = $state<string | null>(null)
	let monthNav = $state<HTMLElement | null>(null)
	let monthChips = $state<HTMLElement | null>(null)
	let monthNavHeight = $state(0)
	let yearMenuOpen = $state(false)
	// Un saut demandé (pastille, année) allume sa cible : sans cela, un mois court en
	// bas de page, qui ne peut pas monter jusqu'à la barre, n'aurait jamais sa pastille.
	let followScrollFrom = 0

	const activeMonth = $derived(
		sessionsByMonth.find((m) => m.key === activeKey) ?? sessionsByMonth[0] ?? null
	)
	const activeYear = $derived(activeMonth?.year ?? null)
	const monthsOfActiveYear = $derived(sessionsByMonth.filter((m) => m.year === activeYear))

	function updateActiveMonth() {
		if (!monthNav || performance.now() < followScrollFrom) return
		const sections = document.querySelectorAll<HTMLElement>('[data-month]')
		if (sections.length === 0) return
		const line = monthNav.getBoundingClientRect().bottom + 8
		let current = sections[0]
		for (const section of sections) {
			if (section.getBoundingClientRect().top <= line) current = section
		}
		activeKey = current.dataset.month ?? null
	}

	$effect(() => {
		let frame = 0
		const onScroll = () => {
			cancelAnimationFrame(frame)
			frame = requestAnimationFrame(updateActiveMonth)
		}
		window.addEventListener('scroll', onScroll, { passive: true })
		window.addEventListener('resize', onScroll)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener('scroll', onScroll)
			window.removeEventListener('resize', onScroll)
		}
	})

	// Une recherche change la liste des mois : le mois allumé se recalcule.
	$effect(() => {
		void sessionsByMonth
		tick().then(updateActiveMonth)
	})

	function jumpToMonth(key: string) {
		activeKey = key
		followScrollFrom = performance.now() + 400
		yearMenuOpen = false
		document.getElementById(`mois-${key}`)?.scrollIntoView({ block: 'start' })
	}

	// Au téléphone, les mois défilent de côté dans la barre : celui qu'on lit reste en vue.
	$effect(() => {
		const key = activeMonth?.key
		if (!monthChips || !key) return
		const chip = monthChips.querySelector<HTMLElement>(`[data-chip="${key}"]`)
		if (!chip) return
		const left = chip.offsetLeft - (monthChips.clientWidth - chip.offsetWidth) / 2
		monthChips.scrollTo({ left: Math.max(0, left) })
	})

	let showCreateModal = $state(false)
	let created = $state<CreatedDate | null>(null)

	function openCreateModal() {
		created = null
		showCreateModal = data.dateForm !== null
	}

	async function dateCreated(date: CreatedDate) {
		await invalidateAll()
		showCreateModal = false
		created = date
	}

	// `/sessions?nouvelle` : « Nouvelle date » du menu Ajouter et du tableau de bord
	// arrive ici, modale ouverte — y compris depuis /sessions même, d'où le suivi de l'URL.
	$effect(() => {
		if (!page.url.searchParams.has('nouvelle')) return
		untrack(openCreateModal)
		goto('/sessions', { replaceState: true, noScroll: true, keepFocus: true })
	})

	function formatDate(d: string | Date) {
		return formatDateOnly(d, {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		})
	}

	function sessionStats(s: SessionRow) {
		return [
			`${s.song_count} morceau${s.song_count > 1 ? 'x' : ''}`,
			`${s.recording_count} prise${s.recording_count > 1 ? 's' : ''}`,
			s.total_duration_s > 0 ? formatDurationLong(s.total_duration_s) : null
		].filter(Boolean).join(' · ')
	}
</script>

<svelte:head>
	<title>Agenda</title>
</svelte:head>

<main class="page page-wide agenda-list">
	<AgendaHeader oncreate={openCreateModal} disabled={!data.dateForm} />

	{#if created}
		<p class="message-success">
			Date ajoutée : {created.label}, {formatDate(created.date)}.
			<a href="/agenda?date={created.date}">Voir dans le calendrier</a>
		</p>
	{/if}

	{#if sessions.length === 0 && upcoming.length === 0}
		<EmptyState
			icon="calendar"
			title="Aucune session pour l'instant"
			text="Une session réunit les prises d'une répétition, d'un concert ou d'un passage en studio. Elle se crée aussi d'elle-même au premier envoi."
		>
			<a href="/upload" class="btn btn-secondary"><Icon name="upload" /> Envoyer une prise</a>
		</EmptyState>
	{:else}
		{#if next}
			{@const session = next.session_id === null ? undefined : sessionById.get(next.session_id)}
			<section class="next" aria-label="Prochaine date">
				<SessionCard
					href={activityHref(next)}
					date={next.date}
					type={next.type}
					title={next.title}
					time={formatEventTime(next.start_time, next.duration_min)}
					location={next.location}
					until={untilLabel(next.date)}
					stats={session && session.recording_count > 0 ? sessionStats(session) : null}
					{groupName}
					{groupLogo}
					photo={next.photo}
					members={next.members}
				/>
			</section>
		{/if}

		<div class="columns" class:split={later.length > 0}>
			{#if later.length > 0}
				<section class="period later" aria-labelledby="later-heading">
					<div class="period-bar">
						<h2 class="period-heading" id="later-heading">
							Ensuite
							<span class="period-count">{later.length}</span>
						</h2>
					</div>
					<ul class="later-rows">
						{#each later as s (s.event_id)}
							<li>
								<UpcomingRow
									href={activityHref(s)}
									date={s.date}
									type={s.type}
									title={s.title}
									time={formatEventTime(s.start_time, s.duration_min)}
									location={s.location}
									until={untilLabel(s.date)}
									members={s.members}
									photoUrl={s.photo?.url}
								/>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<section class="period past" aria-labelledby="past-heading">
				<div class="period-bar">
					<h2 class="period-heading" id="past-heading">
						Passées
						<span class="period-count">{pastSessions.length}</span>
					</h2>
					{#if pastSessions.length > 0}
						<button
							type="button"
							class="btn btn-ghost btn-sm"
							aria-expanded={searchOpen}
							aria-controls="session-search"
							onclick={() => (searchOpen ? closeSearch() : openSearch())}
						>
							<Icon name={searchOpen ? 'close' : 'search'} size="0.9rem" />
							{searchOpen ? 'Fermer' : 'Rechercher'}
						</button>
					{/if}
				</div>

				{#if pastSessions.length === 0}
					<p class="empty">Aucune session passée pour l'instant.</p>
				{:else}
					{#if searchOpen}
						<div id="session-search">
							<LibraryToolbar
								bind:query
								bind:filter={typeFilter}
								bind:input={searchInput}
								{filters}
								placeholder="Morceau joué, lieu, présent, titre, mois…"
								searchLabel="Rechercher une session passée"
								onEscape={closeSearch}
							/>
						</div>
					{/if}

					{#if terms.length > 0 || typeFilter !== 'all'}
						<p class="results" aria-live="polite">
							{#if filteredSessions.length === 0}
								Aucune session passée ne correspond.
							{:else}
								{filteredSessions.length} session{filteredSessions.length > 1 ? 's' : ''}
								trouvée{filteredSessions.length > 1 ? 's' : ''}.
							{/if}
							<button type="button" class="btn-link" onclick={clearSearch}>Tout afficher</button>
						</p>
					{/if}

					{#if sessionsByMonth.length > 1}
						<nav
							class="month-nav"
							aria-label="Aller à un mois"
							bind:this={monthNav}
							bind:offsetHeight={monthNavHeight}
						>
							{#if years.length > 1}
								<Menu bind:open={yearMenuOpen} --menu-min-width="9rem">
									{#snippet trigger(menu)}
										<button {...menu} type="button" class="year-button" aria-label="Année {activeYear}, changer d'année">
											{activeYear}
											<Icon name="chevron-down" size="0.9rem" />
										</button>
									{/snippet}
									{#each years as y (y.year)}
										<button
											type="button"
											class="menu-item"
											role="menuitem"
											aria-current={y.year === activeYear ? 'true' : undefined}
											onclick={() => jumpToMonth(y.firstKey)}
										>
											<span class="year-option">{y.year}</span>
											<span class="year-option-count">
												{y.count} session{y.count > 1 ? 's' : ''}
											</span>
										</button>
									{/each}
								</Menu>
							{:else}
								<span class="year-label">{activeYear}</span>
							{/if}
							<span class="month-nav-sep" aria-hidden="true"></span>
							<!-- Le mois seul : « nov. 7 » se lisait « 7 novembre ». Le nombre de
							     sessions est dans l'intitulé du mois, et au survol. -->
							<div class="month-chips" bind:this={monthChips}>
								{#each monthsOfActiveYear as m (m.key)}
									<a
										href="#mois-{m.key}"
										class="filter-pill"
										class:active={m.key === activeMonth?.key}
										aria-current={m.key === activeMonth?.key ? 'true' : undefined}
										data-chip={m.key}
										title="{m.label} · {monthSummary(m)}"
										onclick={(e) => {
											e.preventDefault()
											jumpToMonth(m.key)
										}}
									>{m.short}</a>
								{/each}
							</div>
						</nav>
					{/if}

					<div class="months" style="--month-nav-h: {monthNavHeight}px">
						{#each sessionsByMonth as m (m.key)}
							<section class="month-group" id="mois-{m.key}" data-month={m.key} aria-labelledby="titre-mois-{m.key}">
								<h3 class="month-heading" id="titre-mois-{m.key}">
									<span>{m.label}</span>
									<span class="month-summary">{monthSummary(m)}</span>
								</h3>

								<ul class="session-rows">
									{#each m.sessions as s (s.id)}
										<li>
											<SessionListRow
												id={s.id}
												date={s.date} time={formatEventTime(s.start_time, s.duration_min)}
												type={s.type ?? 'repetition'}
												title={s.title}
												location={s.location}
												recordingCount={s.recording_count}
												durationS={s.total_duration_s}
												songTitles={s.song_titles ?? []}
												highlighted={matchedSongs(s)}
												photoUrl={s.photo_version === null ? null : sessionPhotoUrl(s.id, s.photo_version)}
											/>
										</li>
									{/each}
								</ul>
							</section>
						{/each}
					</div>
				{/if}
			</section>
		</div>
	{/if}
</main>

{#if showCreateModal && data.dateForm}
	<Modal title="Nouvelle date" onClose={() => (showCreateModal = false)}>
		<NewDateForm
			modal
			date={today}
			type="repetition"
			options={data.dateForm}
			oncreated={dateCreated}
			oncancel={() => (showCreateModal = false)}
		/>
	</Modal>
{/if}

<style>
	.message-success { margin-bottom: 1rem; }

	.period { margin-bottom: 2.25rem; }

	.period-heading {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font-size: var(--text-lg);
		margin: 0 0 0.9rem;
	}

	.period-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		/* Avec ou sans bouton, les deux intitulés côte à côte restent à la même hauteur. */
		min-height: 36px;
		margin-bottom: 0.9rem;
	}

	.period-bar .period-heading { margin: 0; }

	.period-count {
		font-size: var(--text-sm);
		font-weight: 400;
		color: var(--color-text-muted);
	}

	.results {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
		margin: 0 0 1rem;
	}

	.results .btn-link { margin-left: 0.35rem; }

	/* ─── Barre des mois, collée sous la barre du haut (et ses bandeaux) ─── */
	.month-nav {
		position: sticky;
		top: calc(var(--top-bar-h) + var(--banners-h, 0px));
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.6rem 0;
		background: var(--color-bg);
		border-bottom: 1px solid var(--color-border-light);
	}

	.year-button,
	.year-label {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-height: 32px;
		padding: 0 0.6rem;
		font-size: var(--text-sm);
		font-weight: 700;
		color: var(--color-text);
		white-space: nowrap;
	}

	.year-button {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--color-bg);
		font-family: inherit;
		cursor: pointer;
	}

	.year-button:hover { border-color: var(--color-text-muted); }

	.year-label { padding: 0 0.1rem; }

	.year-option { font-weight: 700; }

	.year-option-count {
		margin-left: auto;
		padding-left: 1rem;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.menu-item[aria-current] { background: var(--color-bg-subtle); }

	.month-nav-sep {
		flex-shrink: 0;
		width: 1px;
		height: 20px;
		background: var(--color-border-light);
	}

	/* Une ligne qui défile de côté plutôt que deux rangées : douze mois ne tiennent pas
	   dans la colonne, et une barre collée sur deux rangées mangerait l'écran. */
	.month-chips {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		gap: 0.3rem;
		overflow-x: auto;
		scrollbar-width: thin;
		/* Le focus clavier d'une pastille ne doit pas être rogné par le défilement. */
		padding: 3px 2px;
	}

	@media (pointer: coarse) {
		.month-chips { scrollbar-width: none; }
		.month-chips::-webkit-scrollbar { display: none; }
	}

	.month-chips .filter-pill { flex-shrink: 0; white-space: nowrap; }

	.month-group {
		margin-top: 1.4rem;
		/* Un saut au mois ne doit pas glisser son intitulé sous les barres collées. */
		scroll-margin-top: calc(var(--top-bar-h) + var(--banners-h, 0px) + var(--month-nav-h, 0px) + 0.5rem);
	}

	.month-heading {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.75rem;
		margin: 0 0 0.25rem;
		padding: 0 0.625rem 0.35rem;
		border-bottom: 1px solid var(--color-border-light);
		font-size: var(--text-sm);
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--color-text-muted);
	}

	.month-summary {
		font-size: var(--text-xs);
		font-weight: 400;
		letter-spacing: 0;
		white-space: nowrap;
	}

	.session-rows {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		container: session-rows / inline-size;
	}

	.next { margin-bottom: 2rem; }

	.later-rows { list-style: none; margin: 0; padding: 0; }

	/* Même largeur et même colonne de droite que le calendrier : rien ne se décale d'une vue
	   à l'autre, et les dates suivantes ne repoussent plus les sessions passées. */
	@media (min-width: 1200px) {
		.agenda-list { max-width: var(--page-split); }
		.split { display: grid; grid-template-columns: minmax(0, 1fr) 380px; column-gap: 1.5rem; align-items: start; }
		.later { grid-column: 2; grid-row: 1; }
		.past { grid-column: 1; grid-row: 1; }
	}
</style>
