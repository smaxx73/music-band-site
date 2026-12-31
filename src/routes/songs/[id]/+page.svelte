<script lang="ts">
	import { labelOf, labels } from '$lib/completeness'
	let completenessFilter = $state('')
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { formatDateOnly } from '$lib/date'
	import { isMeasured } from '$lib/chordpro'
	import SongChartPrototype from '$lib/components/SongChartPrototype.svelte'
	import RecordingRow from '$lib/components/RecordingRow.svelte'
	import AddToSetlistButton from '$lib/components/AddToSetlistButton.svelte'
	import SongCoverEditor from '$lib/components/SongCoverEditor.svelte'
	import SongAttachments from '$lib/components/SongAttachments.svelte'
	import SheetReference from '$lib/components/SheetReference.svelte'
	import SongReferenceGrid from '$lib/components/SongReferenceGrid.svelte'
	import SongTakesGrid from '$lib/components/SongTakesGrid.svelte'
	import SongSleeve from '$lib/components/SongSleeve.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongWave from '$lib/components/SongWave.svelte'
	import TakeWave from '$lib/components/TakeWave.svelte'
	import TrackGroupRow from '$lib/components/TrackGroupRow.svelte'
	import Menu from '$lib/components/Menu.svelte'
	import { canSharePublicly, formatDurationLong, sessionTypeLabel, type SessionType } from '$lib/types'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import type { RecordingListItem } from '$lib/types'
	import Icon from '$lib/components/Icon.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import SongFields from '$lib/components/SongFields.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'
	import { SONG_STATUS_LABELS, songCredit } from '$lib/songs'
	import { qualityClass } from '$lib/quality'
	import { recordingHref } from '$lib/recording-origin'
	import { readMeasuredSheet } from '$lib/measured-sheet'
	import { sheetGaps } from '$lib/sheet-reference'
	import { formatTimecode } from '$lib/youtube'
	import { tick } from 'svelte'
	import { afterNavigate, replaceState } from '$app/navigation'
	import { navigating, page } from '$app/state'
	import { scrollBehavior } from '$lib/motion'
	import { tabFromHash } from '$lib/page-tabs'
	import { enhance } from '$app/forms'

	import { measuredRange, songTempoLabel, type SongTempo } from '$lib/tempo'

	let { data }: { data: PageData } = $props()

	// Mode édition de la fiche, comme sur une session : « Modifier » dans l'en-tête, le
	// formulaire sous l'en-tête, rien d'appliqué avant « Enregistrer ».
	let editing = $state(false)
	let saving = $state(false)
	let editError = $state<string | null>(null)
	// Fiche enregistrée, mais pochette du catalogue non importée : on le dit, sans défaire.
	let coverNotice = $state<string | null>(null)
	const ask = createSubmitConfirm()

	function startEditing() {
		editError = null
		coverNotice = null
		editing = true
	}

	function cancelEditing() {
		editing = false
		editError = null
	}

	type Song = SongTempo & {
		id: number; title: string; composer: string | null
		key: string | null; release_year: number | null
		original_artist: string | null; reference_duration_s: number | null
		music_notes: string | null; status: string
		cover_version: number | null
	}
	// La vue morceau ajoute au socle partagé la session d'où vient la prise : c'est ce
	// qui la situe dans le temps, toutes sessions confondues.
	type SongRecording = RecordingListItem & {
		session_id: number
		session_date: string
		session_location: string | null
		session_type: SessionType
		session_title: string | null
	}
	type SessionGroup = {
		id: number; date: string; type: SessionType; title: string | null; location: string | null
		recordings: SongRecording[]
	}

	const song = $derived(data.song as unknown as Song)
	const allRecordings = $derived(data.recordings as unknown as SongRecording[])
	const recordings = $derived(allRecordings.filter(r => !completenessFilter || labelOf(r) === completenessFilter))
	// Le morceau est du groupe actif (le chargement filtre dessus) : c'est lui l'interprète.
	const groupName = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id)?.name ?? null)
	const credit = $derived(songCredit(song, groupName))
	const allowPublicShare = $derived(
		!!data.user?.current_group_id && canSharePublicly(data.user, { groupId: data.user.current_group_id })
	)

	function formatDate(d: string | Date) {
		return formatDateOnly(d, {
			day: 'numeric', month: 'long', year: 'numeric'
		})
	}

	function shortDate(d: string | Date) {
		return formatDateOnly(d, { day: 'numeric', month: 'short', year: 'numeric' })
	}

	function formatDuration(s: number | null) {
		if (!s) return '—'
		const m = Math.floor(s / 60)
		const sec = s % 60
		return `${m}:${String(sec).padStart(2, '0')}`
	}

	const reference = (r: SongRecording) => !!r.status && qualityClass(r.status) === 'reference'

	function trackOf(r: SongRecording): RecordingTrack {
		return {
			recordingId: r.id, songId: song.id, songTitle: song.title,
			take: r.take, sessionDate: r.session_date, durationS: r.duration_s, coverVersion: song.cover_version
		}
	}

	// « Tout écouter » : l'évolution du morceau, dans l'ordre de la page (récent d'abord).
	const tracks = $derived(recordings.filter((r) => r.file_path).map(trackOf))

	// Les prises se rangent sous leur session, dans l'ordre du chargement (récente d'abord).
	const sessions = $derived.by(() => {
		const byId = new Map<number, SessionGroup>()
		for (const r of recordings) {
			let group = byId.get(r.session_id)
			if (!group) {
				group = { id: r.session_id, date: r.session_date, type: r.session_type, title: r.session_title, location: r.session_location, recordings: [] }
				byId.set(r.session_id, group)
			}
			group.recordings.push(r)
		}
		return [...byId.values()]
	})

	// La prise qui représente un ensemble : sa référence, sinon sa dernière. Pour tout le
	// morceau, c'est la carte sous le bandeau ; pour une session repliée, son onde et son ▶ —
	// d'une session à l'autre, on parcourt ainsi la meilleure version de chaque répétition.
	function representative(list: SongRecording[]): SongRecording | null {
		const audio = list.filter((r) => r.file_path)
		return audio.find(reference) ?? audio.reduce<SongRecording | null>((last, r) => (!last || r.take > last.take ? r : last), null)
	}
	const featured = $derived(representative(recordings))
	const measured = $derived(measuredRange(allRecordings))

	const totalDurationS = $derived(recordings.reduce((n, r) => n + (r.duration_s ?? 0), 0))
	const durationOf = (list: SongRecording[]) => list.reduce((n, r) => n + (r.duration_s ?? 0), 0)
	const nowPlaying = $derived.by(() => {
		const r = recordings.find((r) => player.isRecording(r.id))
		return r ? `Prise ${r.take} · ${shortDate(r.session_date)}` : null
	})

	const meta = $derived([
		SONG_STATUS_LABELS[song.status] ?? song.status,
		songTempoLabel(song),
		song.key
	].filter((v): v is string => !!v))

	// Tout ce qui s'écrit du morceau est dans « Feuille » : la feuille, ce que les prises en disent,
	// les PDF. Les anciennes ancres y mènent.
	const tabs = ['Prises', 'Feuille', 'Infos'] as const
	type Tab = (typeof tabs)[number]
	const tabOf = (hash: string): Tab | null => /^#(paroles|grille|partitions)$/.test(hash) ? 'Feuille' : tabFromHash(tabs, hash)
	// Connu dès le départ en arrivant d'une autre page : revenir de l'atelier rend aussi l'endroit où l'on lisait.
	// L'ancre se lit dans la barre d'adresse : « précédent » rend à SvelteKit l'adresse d'avant `replaceState`.
	let tab = $state<Tab>((navigating.to && tabOf(location.hash)) || 'Prises')
	/** L'onglet reste dans l'adresse, pour qu'on y revienne. */
	function showTab(name: Tab) {
		tab = name
		replaceState(name === 'Prises' ? page.url.pathname : `#${name.toLowerCase()}`, page.state)
	}

	const measuredSheet = $derived(!!data.sheet?.manifest.some((block) => block.type === 'chordpro' && isMeasured(data.sheet?.contents[block.id] ?? '')))

	/** Ton choisi pour lire la feuille : « Jouer la feuille » l'ouvre dans le même. */
	let tone = $state(0)

	// La grille d'après les prises : la référence du morceau, ou ce que les prises ont en commun, dont on la tire.
	let gridOpen = $state(false)
	let gridView = $state<'reference' | 'takes'>('reference')

	// La référence est ce que le groupe a décidé, la feuille ce qu'il lit : on dit où elles diffèrent.
	const readSheet = $derived(tab === 'Feuille' && data.reference && data.sheet && measuredSheet
		? readMeasuredSheet(data.sheet.manifest.filter((block) => block.type === 'chordpro').map((block) => ({ label: block.label, source: data.sheet!.contents[block.id] ?? '' }))) : null)
	const gaps = $derived(readSheet && data.reference ? sheetGaps(readSheet, data.reference.grid) : null)
	function showGaps() {
		gridView = 'reference'
		return showDecisions()
	}
	async function showDecisions() {
		gridOpen = true
		await tick()
		document.getElementById('grille')?.scrollIntoView({ behavior: scrollBehavior() })
	}
	const audioTakes = $derived(allRecordings.filter((r) => r.file_path))
	/** Une fois ouverte, la grille commune reste montée : des choix en cours survivent au changement d'onglet. */
	let takesSeen = $state(false)
	const showsTakes = $derived(gridOpen && (gridView === 'takes' || (!data.reference && audioTakes.length > 1)))
	$effect(() => { if (showsTakes && tab === 'Feuille') takesSeen = true })

	// Par session, repliées : on déplie celle dont on veut réentendre les prises.
	let bySession = $state(true)
	let opened = $state<number[]>([])
	let viewMenuOpen = $state(false)
	const allOpen = $derived(sessions.length > 0 && sessions.every((g) => opened.includes(g.id)))
	const toggleSession = (id: number) => (opened = opened.includes(id) ? opened.filter((n) => n !== id) : [...opened, id])
	const listSummary = $derived([
		bySession ? `${sessions.length} session${sessions.length > 1 ? 's' : ''}` : `${recordings.length} prise${recordings.length > 1 ? 's' : ''}`,
		totalDurationS > 0 ? formatDurationLong(totalDurationS) : null
	].filter(Boolean).join(' · '))

	// SvelteKit réutilise la page en passant d'un morceau à l'autre.
	let displayedId: number | undefined
	afterNavigate(async ({ type }) => {
		if (displayedId !== song.id) {
			displayedId = song.id
			tab = 'Prises'
			bySession = true
			opened = []
			editing = false
			gridOpen = false
			gridView = 'reference'
			takesSeen = false
			tone = 0
		}
		// Un onglet s'ouvre par son ancre, et le programme d'une setlist vise les partitions.
		const hash = location.hash
		tab = tabOf(hash) ?? tab
		if (hash === '#grille') gridOpen = true
		if (type === 'popstate' || (hash !== '#grille' && hash !== '#partitions')) return
		await tick()
		document.getElementById(hash.slice(1))?.scrollIntoView()
	})
</script>

<svelte:head>
	<title>{song.title} — Historique</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/songs">Morceaux</a> /
		<span>{song.title}</span>
	</nav>

	<SongSleeve
		songId={song.id}
		kicker={[credit.artist, credit.detail ?? (song.original_artist ? null : 'Composition')].filter(Boolean).join(' · ')}
		title={song.title}
		visualKey="song-{song.id}"
		{meta}
		coverUrl={song.cover_version ? `/api/songs/${song.id}/cover?v=${song.cover_version}` : null}
	>
		{#snippet actions()}
			{#if !editing}
				<PlayAllButton full tracks={tracks} label="Écouter toutes les prises de {song.title} à la suite" />
				<!-- Le bandeau sert à jouer, l'onglet « Feuille » à lire et à corriger. -->
				{#if data.sheet}
					<a class="sleeve-btn" href="/songs/{song.id}/jouer{tone ? `?ton=${tone}` : ''}" title="En pleine fenêtre, avec une prise ou sans"><Icon name="sheet" /> Jouer la feuille</a>
				{:else}
					<a class="sleeve-btn" href="/songs/{song.id}/partition?modifier"><Icon name="plus" /> Créer la feuille</a>
				{/if}
				<span class="sleeve-now">{nowPlaying ?? ''}</span>
				<!-- Une setlist programme des morceaux, pas des prises : l'action appartient à
				     la page du morceau, pas aux lignes de prises qui portent celle des playlists. -->
				<AddToSetlistButton songId={song.id} songStatus={song.status} buttonClass="btn btn-ghost mh-secondary" />
				<button class="btn btn-ghost mh-secondary" onclick={startEditing} title="Modifier la fiche">
					<Icon name="pencil" size="0.9rem" /> <span class="mh-label">Modifier</span>
				</button>
			{/if}
		{/snippet}
	</SongSleeve>

	{#if coverNotice}
		<p class="message-error" role="alert">{coverNotice}</p>
	{/if}

	{#if editing}
		<!-- Hors du formulaire (pas de <form> imbriqué ni de bouton qui l'envoie) : la
		     pochette s'enregistre d'elle-même, sans attendre « Enregistrer ». -->
		<div class="cover-row">
			<SongCoverEditor
				songId={song.id}
				title={song.title}
				coverVersion={song.cover_version}
				searchQuery={[song.title, song.original_artist].filter(Boolean).join(' ')}
				buttonClass="btn btn-ghost btn-sm"
			/>
		</div>
		<form
			method="POST"
			action="?/update"
			class="form-section edit-form"
			use:enhance={() => {
				editError = null
				saving = true
				return async ({ result, update }) => {
					saving = false
					if (result.type === 'failure') {
						editError = (result.data as { error?: string } | undefined)?.error ?? 'Erreur.'
						return
					}
					const coverError = (result.type === 'success' ? result.data?.cover_error : null) as unknown
					coverNotice = typeof coverError === 'string' ? `La pochette n'a pas pu être importée : ${coverError}` : null
					await update()
					editing = false
				}
			}}
		>
			{#if editError}
				<p class="message-error" role="alert">{editError}</p>
			{/if}
			<SongFields {song} />
			<div class="form-actions">
				<button type="submit" class="btn btn-primary" disabled={saving}>
					{saving ? 'Enregistrement…' : 'Enregistrer'}
				</button>
				<button type="button" class="btn btn-ghost" onclick={cancelEditing} disabled={saving}>
					Annuler
				</button>
				<!-- Le formulaire de suppression est à part (pas de formulaires imbriqués) : ce
				     bouton le désigne par son id. Mêmes règles que le tableau de /songs. -->
				{#if allRecordings.length === 0}
					<button type="submit" form="song-delete" class="btn btn-danger delete-song" disabled={saving}>
						Supprimer le morceau
					</button>
				{:else}
					<button type="button" class="btn btn-danger delete-song" disabled title="Des prises existent">
						Supprimer le morceau
					</button>
				{/if}
			</div>
		</form>
		{#if allRecordings.length === 0}
			<form
				id="song-delete"
				method="POST"
				action="?/delete"
				hidden
				use:enhance={({ formElement, cancel }) => {
					if (ask.intercept(formElement, cancel, {
						level: 'danger',
						title: 'Supprimer ce morceau ?',
						message: `« ${song.title} » sera retiré du référentiel, avec ses notes de jeu, sa pochette, sa feuille de répétition, ses accords décidés, ses partitions PDF et sa place dans les setlists. Cette action est irréversible.`,
						confirmLabel: 'Supprimer le morceau'
					})) return
					editError = null
					return async ({ result, update }) => {
						if (result.type === 'failure') {
							editError = (result.data as { error?: string } | undefined)?.error ?? 'Erreur.'
							return
						}
						await update()
					}
				}}
			></form>
		{/if}
	{:else}
		{#if featured}
			{@const isRef = reference(featured)}
			{@const track = trackOf(featured)}
			<!-- La prise qu'on réécouterait d'abord : celle de référence, sinon la dernière. -->
			<div class="featured" class:active={player.isRecording(featured.id)}>
				<span class="featured-icon" class:ref={isRef} aria-hidden="true">
					{#if isRef}★{:else}<Icon name="waveform" />{/if}
				</span>
				<span class="featured-text">
					<a href={recordingHref(featured.id, 'song')}>Prise {featured.take} · {isRef ? 'Référence' : 'Dernière'}</a>
					<small>{sessionTypeLabel(featured.session_type)} · {shortDate(featured.session_date)}</small>
				</span>
				<span class="featured-wave"><SongWave {track} /></span>
				{#if featured.duration_s}<span class="featured-duration">{formatTimecode(featured.duration_s)}</span>{/if}
				<PlayAllButton quiet tracks={[track]} label="Écouter la prise {featured.take}" />
			</div>
		{/if}

		<div id="feuille" class="tabs">
			<PageTabs label="Rubriques du morceau" bind:value={() => tab, showTab} tabs={[{ name: 'Prises', count: allRecordings.length }, { name: 'Feuille' }, { name: 'Infos' }]} />
		</div>

		{#if tab === 'Feuille'}
			{#if gaps && (gaps.unlike || gaps.places.length)}
				<p class="gap-notice">
					{gaps.unlike ? 'La feuille ressemble peu aux accords décidés du morceau.' : `La feuille diffère des accords décidés à ${gaps.places.length} endroit${gaps.places.length > 1 ? 's' : ''}.`}
					<button type="button" class="btn-link" onclick={showGaps}>Voir</button>
				</p>
			{/if}
			{#key song.id}
				<SongChartPrototype
					embedded
					songId={song.id}
					songTitle={song.title}
					songTempo={song.tempo_bpm}
					initialSheet={data.sheet}
					canMeasure={!!data.reference || audioTakes.length > 1}
					bind:readTranspose={tone}
					ondecide={data.reference || audioTakes.length ? showDecisions : undefined}
				/>
			{/key}
			{#if song.music_notes}
				<section class="part">
					<h2>Notes de jeu</h2>
					<p class="notes">{song.music_notes}</p>
				</section>
			{/if}
		{:else if tab === 'Infos'}
			<dl class="facts-list">
				<dt>Interprète</dt><dd>{credit.artist}</dd>
				<dt>{song.original_artist ? 'Reprise de' : 'Écrit par'}</dt>
				<dd>{song.original_artist ?? song.composer ?? 'Le groupe'}{#if song.original_artist && song.composer}{' · '}composé par {song.composer}{/if}</dd>
				<dt>Statut</dt><dd>{SONG_STATUS_LABELS[song.status] ?? song.status}</dd>
				<dt>Année</dt><dd>{song.release_year ?? '—'}</dd>
				<dt>Tonalité</dt><dd>{song.key ?? '—'}</dd>
				<dt>Tempo</dt><dd>
					{songTempoLabel(song) ?? '—'}{#if song.tempo_kind === 'multiple' && song.tempo_bpm}, départ à {song.tempo_bpm} BPM{/if}
					{#if measured}<span class="measured">· mesuré {measured.count > 1 ? `sur ${measured.count} prises` : 'sur une prise'} : {measured.low === measured.high ? measured.low : `${measured.low} à ${measured.high}`} BPM</span>{/if}
				</dd>
				<dt>Durée de référence</dt><dd>{formatDuration(song.reference_duration_s)}</dd>
			</dl>
			<button class="btn btn-secondary" onclick={startEditing}><Icon name="pencil" size="0.9rem" /> Modifier la fiche</button>
		{:else if allRecordings.length === 0}
			<EmptyState
				icon="waveform"
				title="Aucune prise de ce morceau"
				text="Ses prises s'afficheront ici, toutes sessions confondues, des plus récentes aux plus anciennes."
			>
				<a href="/upload?song_id={song.id}" class="btn btn-primary"><Icon name="plus" /> Ajouter une prise</a>
			</EmptyState>
		{:else}
			<label class="hint">Filtrer les prises
				<select class="form-input" style="width:auto" bind:value={completenessFilter}>
					<option value="">Toutes les prises</option>
					{#each Object.entries(labels) as [key, name]}<option value={key}>{name}</option>{/each}
				</select>
			</label>
			{#if !recordings.length}<p>Aucune prise avec cette étiquette.</p>{/if}
			<!-- Même ligne de tête que la vue session : l'affichage se règle rarement. -->
			<div class="list-head">
				<span class="list-summary">{listSummary}</span>
				<Menu bind:open={viewMenuOpen} --menu-min-width="13rem">
					{#snippet trigger(menu)}
						<button {...menu} type="button" class="list-view-button" aria-label="Affichage des prises : {bySession ? 'par session' : 'toutes les prises'}">
							{bySession ? 'Par session' : 'Toutes les prises'}<Icon name="chevron-down" size="0.9rem" />
						</button>
					{/snippet}
					{#each [true, false] as value}
						<button type="button" class="menu-item" role="menuitemradio" aria-checked={bySession === value}
							onclick={() => { bySession = value; viewMenuOpen = false }}>
							<span class="menu-check">{#if bySession === value}<Icon name="check" size="1rem" />{/if}</span>
							{value ? 'Par session' : 'Toutes les prises'}
						</button>
					{/each}
					{#if bySession && sessions.length > 1}
						<hr class="menu-separator" />
						<button type="button" class="menu-item" role="menuitem"
							onclick={() => { opened = allOpen ? [] : sessions.map((g) => g.id); viewMenuOpen = false }}>
							<span class="menu-check"></span>{allOpen ? 'Tout replier' : 'Tout déplier'}
						</button>
					{/if}
				</Menu>
			</div>

			{#if bySession}
				{#each sessions as group (group.id)}
					{@const rep = representative(group.recordings)}
					<TrackGroupRow
						id="session-{group.id}"
						open={opened.includes(group.id)}
						onToggle={() => toggleSession(group.id)}
						active={group.recordings.some((r) => player.isRecording(r.id))}
						count={group.recordings.length}
						countTitle={durationOf(group.recordings) ? formatDurationLong(durationOf(group.recordings)) : undefined}
						listen={rep ? trackOf(rep) : null}
						listenLabel={rep ? `Écouter la prise ${rep.take} du ${formatDate(group.date)}${reference(rep) ? ' (référence)' : ''}` : ''}
						tracks={group.recordings.filter((r) => r.file_path).map(trackOf)}
						more={{ href: `/sessions/${group.id}#song-${song.id}`, label: 'Voir la session' }}
					>
						{#snippet visual()}<SessionCover date={group.date} type={group.type} />{/snippet}
						{#snippet title()}{group.title ?? formatDate(group.date)}{#if group.recordings.some(reference)}<span class="star" title="Prise de référence">{' '}★</span>{/if}{/snippet}
						{#snippet subtitle()}{sessionTypeLabel(group.type)}{#if group.location}{' · '}{group.location}{/if}{/snippet}
						{#each group.recordings as r (r.id)}
							<div class="take" class:current={player.isRecording(r.id)}>
								<RecordingRow
									recording={r}
									songId={song.id}
									songTitle={song.title}
									sessionDate={r.session_date}
									{allowPublicShare}
									fromSong
								/>
								{#if r.file_path && player.isRecording(r.id)}<TakeWave track={trackOf(r)} />{/if}
							</div>
						{/each}
					</TrackGroupRow>
				{/each}
			{:else}
				<!-- À plat, des plus récentes aux plus anciennes : chaque prise porte sa session
				     en titre, comme une piste de playlist porte son morceau. -->
				<div class="recording-list">
					{#each recordings as r (r.id)}
						<RecordingRow
							recording={r}
							songId={song.id}
							songTitle={song.title}
							sessionDate={r.session_date}
							{allowPublicShare}
							session={{ id: r.session_id, label: formatDate(r.session_date), location: r.session_location }}
						/>
					{/each}
				</div>
			{/if}

			<!-- En fin de liste, comme dans une session : la prochaine prise du morceau. -->
			<a class="list-add-row" href="/upload?song_id={song.id}">
				<span class="list-add-slot"><Icon name="plus" /></span> Ajouter une prise de ce morceau
			</a>
		{/if}
	{/if}

	<!-- Masquée et non démontée : des choix en cours survivent au changement d'onglet. -->
	{#if data.reference || audioTakes.length}
		<section class="part" id="grille" hidden={tab !== 'Feuille' || editing}>
			<button type="button" class="part-toggle" aria-expanded={gridOpen} aria-controls="grille-contenu" onclick={() => (gridOpen = !gridOpen)}>
				<Icon name={gridOpen ? 'chevron-down' : 'chevron-right'} />
				<span class="part-text">
					<span class="part-title">Décider d’après les prises</span>
					<span class="part-hint">{data.reference ? 'Accords déjà décidés, à revoir' : 'Accords pas encore décidés, à choisir'} ensemble en écoutant {audioTakes.length > 1 ? `vos ${audioTakes.length} prises` : 'votre prise'}</span>
				</span>
			</button>
			<div id="grille-contenu" class="part-body" hidden={!gridOpen}>
				{#if data.reference && audioTakes.length > 1}
					<div class="grid-head">
						{#if data.reference && audioTakes.length > 1}
							<div class="grid-views" role="group" aria-label="Accords du morceau">
								<button type="button" aria-pressed={gridView === 'reference'} onclick={() => (gridView = 'reference')}>Accords décidés</button>
								<button type="button" aria-pressed={gridView === 'takes'} onclick={() => (gridView = 'takes')}>Ce qu’on joue</button>
							</div>
						{/if}
					</div>
				{/if}
				{#if gridOpen && !showsTakes}
					{#if gaps && readSheet && data.sheet}
						{#key song.id}<SheetReference songId={song.id} saved={data.sheet} sheet={readSheet} {gaps} ontakes={audioTakes.length > 1 ? () => (gridView = 'takes') : undefined} />{/key}
					{/if}
					<SongReferenceGrid songId={song.id} reference={data.reference} canRemove={data.can_remove_reference} take={representative(allRecordings)} />
				{/if}
				{#key song.id}
					{#if takesSeen}
						<div hidden={!showsTakes}>
							<SongTakesGrid
								songId={song.id} reference={data.reference}
								trackOf={(id) => { const r = allRecordings.find((r) => r.id === id); return r ? trackOf(r) : null }}
								onvalidated={() => (gridView = 'reference')}
							/>
						</div>
					{/if}
				{/key}
			</div>
		</section>
	{/if}

	{#if tab === 'Feuille' && !editing}
		<div class="part" id="partitions">
			<SongAttachments
				songId={song.id}
				attachments={data.attachments}
				user={data.user}
				groupId={data.user?.current_group_id}
			/>
		</div>
	{/if}

	<ConfirmDialog
		open={ask.pending !== null}
		level={ask.pending?.level}
		title={ask.pending?.title ?? ''}
		message={ask.pending?.message ?? ''}
		confirmLabel={ask.pending?.confirmLabel}
		onConfirm={ask.confirm}
		onCancel={ask.dismiss}
	/>
</main>

<style>
	.cover-row { margin-bottom: 0.5rem; }
	.edit-form { margin-bottom: 1.5rem; }

	.form-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}

	/* La suppression s'écarte des deux autres : on ne la touche pas en visant « Annuler ». */
	.delete-song { margin-left: auto; }

	.message-error { margin: 1rem 0; }

	.tabs, .part { scroll-margin-top: calc(var(--top-bar-h) + var(--banners-h, 0px) + .5rem); }
	.part { margin-top: 1.75rem; }
	.part h2 { margin: 0 0 .5rem; font-size: var(--text-base); font-weight: 600; }
	.notes { margin: 0; white-space: pre-wrap; line-height: 1.5; overflow-wrap: anywhere; color: var(--color-text-secondary); }
	.part-toggle {
		display: flex; align-items: center; gap: .75rem; width: 100%; padding: .75rem .9rem; text-align: left; cursor: pointer;
		border: 1px solid var(--color-border-light); border-radius: var(--radius-card); background: var(--color-bg); color: var(--color-text); font: inherit;
	}
	.part-toggle:hover { border-color: var(--color-accent); }
	.part-text { display: flex; flex-direction: column; min-width: 0; }
	.part-title { font-weight: 600; }
	.gap-notice { margin: 0 0 var(--space-3); color: var(--color-text-secondary); font-size: var(--text-sm); }
	.part-hint { color: var(--color-text-secondary); font-size: var(--text-sm); }
	.part-body { margin-top: var(--space-3); }
	.grid-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); margin-bottom: var(--space-3); }
	.grid-views { display: inline-flex; padding: 3px; border-radius: var(--radius-xl); background: var(--color-bg-muted); }
	.grid-views button {
		min-height: 36px; padding: 0 .9rem; border: 0; border-radius: var(--radius-lg); background: none;
		color: var(--color-text-secondary); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer;
	}
	.grid-views button[aria-pressed=true] { background: var(--color-bg); color: var(--color-text); box-shadow: 0 1px 2px rgb(44 43 40 / .15); }

	/* Même carte que celle des présents d'une session, sous le bandeau. */
	.featured {
		display: flex; align-items: center; gap: 1rem; margin: 1.25rem 0 .4rem; padding: .8rem 1rem;
		border: 1px solid var(--color-border-light); border-radius: var(--radius-card); background: var(--color-bg);
		container-type: inline-size;
	}
	.featured-icon {
		display: grid; place-items: center; width: 46px; height: 46px; flex-shrink: 0; border-radius: 50%;
		background: var(--color-bg-subtle); color: var(--color-text-secondary); font-size: 1.4rem;
	}
	.featured-icon.ref { background: var(--color-accent-light); color: var(--color-accent-dark); }
	.featured-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
	.featured-text a { font-weight: 650; color: var(--color-text); text-decoration: none; }
	.featured-text a:hover { color: var(--color-accent-dark); }
	.featured-text small { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.active .featured-text a { color: var(--color-accent-dark); }
	.featured-wave { flex: 0 1 20rem; min-width: 6rem; }
	.featured-duration { color: var(--color-text-secondary); font-variant-numeric: tabular-nums; }
	@container (max-width: 560px) { .featured-wave { display: none; } }

	.measured { color: var(--color-text-secondary); font-size: var(--text-sm); }

	.star { color: var(--color-accent-dark); }
	.take { padding: .3rem .8rem; border-top: 1px solid var(--color-border-light); margin-top: .2rem; }
	.current { background: var(--color-accent-light); border-radius: .7rem; }
	@media (max-width: 640px) {
		/* Le mini-lecteur nomme déjà la prise : la place va aux commandes. */
		.sleeve-now { display: none; }
		.take { padding-inline: .25rem; }
		.featured { gap: .7rem; padding: .7rem .8rem; }
	}
</style>
