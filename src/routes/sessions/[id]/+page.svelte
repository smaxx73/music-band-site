<script lang="ts">
	import type { Participant } from '$lib/participants'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData } from './$types'
	import { songAlbumArtist } from '$lib/songs'
	import { formatDateOnly, localDateOnly } from '$lib/date'
	import SessionEditor from '$lib/components/SessionEditor.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import DeletionRequestDialog from '$lib/components/DeletionRequestDialog.svelte'
	import RecordingRow from '$lib/components/RecordingRow.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import EventAttendance from '$lib/components/EventAttendance.svelte'
	import EventProgram from '$lib/components/EventProgram.svelte'
	import Avatar from '$lib/components/Avatar.svelte'
	import MembersInput from '$lib/components/MembersInput.svelte'
	import TakeWave from '$lib/components/TakeWave.svelte'
	import SongWave from '$lib/components/SongWave.svelte'
	import { qualityClass } from '$lib/quality'
	import { sessionTypeLabel } from '$lib/types'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import { canDeleteGroupContent, canSharePublicly, formatDurationLong } from '$lib/types'
	import type { RecordingListItem, SessionType } from '$lib/types'
	import { afterNavigate, invalidateAll } from '$app/navigation'
	import Icon from '$lib/components/Icon.svelte'
	import Menu from '$lib/components/Menu.svelte'

	let { data }: { data: PageData } = $props()

	// La session est du groupe actif : c'est lui l'interprète de chaque morceau.
	const groupName = $derived(data.user?.groups.find((g) => g.id === data.user?.current_group_id)?.name ?? null)

	type Song = {
		id: number; title: string; composer: string | null; original_artist: string | null
		status: string; cover_version: number | null
	}
	// La vue session ajoute au socle partagé l'auteur du dépôt : c'est lui qui décide
	// du droit de suppression (voir canDeleteGroupContent).
	type SessionRecording = RecordingListItem & { depositedAt: number | null; uploaded_by_user_id: number | null }
	type Group = { song: Song; recordings: SessionRecording[] }

	type SessionData = {
		id: number; start_time: string | null; duration_min: number | null; date: string; type: SessionType; title: string | null
		location: string | null; location_lat: number | null; location_lon: number | null
		notes: string | null; members: string[]; participants: Participant[]
		created_by_user_id: number | null
	}

	// $derived inscriptible : les mises à jour optimistes locales sont écrasées
	// dès que `data` est rechargé (navigation, invalidation).
	let session = $derived(data.session as unknown as SessionData)
	let groups = $derived(data.groups as unknown as Group[])
	let attendance = $derived(data.attendance)
	const allowPublicShare = $derived(
		!!data.user?.current_group_id && canSharePublicly(data.user, { groupId: data.user.current_group_id })
	)

	// Mêmes règles qu'à l'API : l'auteur d'un contenu, ou un administrateur du groupe.
	// L'écran n'affiche donc que des actions que le serveur acceptera.
	const canDeleteSession = $derived(
		canDeleteGroupContent(data.user, data.user?.current_group_id, session.created_by_user_id)
	)
	const canDeleteRecording = (r: SessionRecording) =>
		canDeleteGroupContent(data.user, data.user?.current_group_id, r.uploaded_by_user_id)

	type AdjacentSession = { id: number; date: string; title: string | null; type: string }
	const prevSession = $derived(data.prevSession as unknown as AdjacentSession | null)
	const nextSession = $derived(data.nextSession as unknown as AdjacentSession | null)

	function shortDate(d: string | Date) {
		return formatDateOnly(d, { day: 'numeric', month: 'short', year: '2-digit' })
	}

	function trackFor(group: Group, r: SessionRecording): RecordingTrack {
		return {
			recordingId: r.id, songId: group.song.id, songTitle: group.song.title,
			take: r.take, sessionDate: session.date, durationS: r.duration_s
		}
	}

	function groupTracks(group: Group) {
		return group.recordings.filter(r => r.file_path).map(r => trackFor(group, r))
	}

	function reference(r: SessionRecording) {
		return r.status && qualityClass(r.status) === 'reference'
	}

	const timeline = $derived(groups.flatMap(group => group.recordings.map(r => ({ group, r })))
		.sort((a, b) => (a.r.depositedAt ?? Infinity) - (b.r.depositedAt ?? Infinity) || a.r.id - b.r.id))
	const sessionTracks = $derived(timeline.filter(({ r }) => r.file_path).map(({ group, r }) => trackFor(group, r)))
	// Une ligne par morceau, repliée d'office : la session se lit d'un écran, et l'on
	// déplie le morceau dont on veut comparer les prises.
	let opened = $state<number[]>([])
	const allOpen = $derived(groups.length > 0 && groups.every(g => opened.includes(g.song.id)))
	const toggleSong = (id: number) => opened = opened.includes(id) ? opened.filter(n => n !== id) : [...opened, id]
	// Ce que joue la barre du bas, s'il vient de cette session : le bandeau le nomme.
	const nowPlaying = $derived(sessionTracks.find(t => player.isCurrent(t))?.songTitle ?? null)
	let chronological = $state(false)
	let tab = $state('Prises')
	let draft = $state<Participant[] | null>(null)
	const present = $derived(session.participants.filter(p => p.attended))
	const future = $derived(session.date > localDateOnly())
	const expected = $derived(attendance?.members.filter(m => m.response === 'present') ?? [])
	const roster = $derived(future ? expected : present)
	// « 4 sur 6 » : sur la liste de la session une fois jouée, sur les membres avant.
	const rosterTotal = $derived(future ? attendance?.members.length ?? 0 : session.participants.length)
	const pending = $derived(session.participants.filter(p => p.attended === null).length)
	const tabs = ['Prises', 'Participants', 'Programme', 'Infos']
	const depositDate = new Intl.DateTimeFormat('fr-FR', {
		day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris'
	})

	// SvelteKit réutilise la page en naviguant vers une autre session.
	let displayedId: number | undefined
	let editor = $state<ReturnType<typeof SessionEditor>>()
	afterNavigate(({ to }) => {
		if (displayedId !== session.id) {
			displayedId = session.id
			resetView()
		}
		// Liens du tableau de bord : lire le programme, ou l'écrire.
		if (to?.url.hash === '#programme') tab = 'Programme'
		if (to?.url.hash === '#preparer') editor?.startEditSession()
		const match = to?.url.hash.match(/^#song-(\d+)$/)
		if (!match) return
		const id = Number(match[1])
		tab = 'Prises'
		chronological = false
		if (!opened.includes(id)) opened = [...opened, id]
		requestAnimationFrame(() => document.getElementById('song-' + id)?.scrollIntoView())
	})

	function resetView() {
		tab = 'Prises'
		opened = []
		chronological = false
		editMode = false
		draft = null
		sessionError = null
	}

	function groupDurationS(group: Group) {
		return group.recordings.reduce((n, r) => n + (r.duration_s ?? 0), 0)
	}

	const takeCount = $derived(groups.reduce((n, g) => n + g.recordings.length, 0))
	const totalDurationS = $derived(groups.reduce((n, g) => n + groupDurationS(g), 0))
	// Le récapitulatif quitte le bandeau pour la tête de la liste qu'il résume.
	const listSummary = $derived([
		chronological ? `${takeCount} prise${takeCount > 1 ? 's' : ''}` : `${groups.length} morceau${groups.length > 1 ? 'x' : ''}`,
		totalDurationS > 0 ? formatDurationLong(totalDurationS) : null
	].filter(Boolean).join(' · '))
	let viewMenuOpen = $state(false)

	// L'onde d'une ligne de morceau : la prise qui joue, sinon celle de référence, sinon la
	// dernière. Celle qu'on réécouterait d'abord.
	function waveTrack(group: Group): RecordingTrack | null {
		const audio = group.recordings.filter(r => r.file_path)
		const r = audio.find(r => player.isRecording(r.id)) ?? audio.find(reference)
			?? audio.reduce<SessionRecording | null>((last, r) => (!last || r.take > last.take ? r : last), null)
		return r ? trackFor(group, r) : null
	}


	let sessionSaving = $state(false)
	let sessionError = $state<string | null>(null)
	async function saveSession(patch: { participants: Participant[] } | {
		date: string
		type: SessionType
		title: string | null
		location: string | null
		location_coords: { lat: number; lon: number } | null
		participants?: Participant[]
		notes: string | null
	}) {
		sessionSaving = true
		sessionError = null
		try {
			const res = await fetch(`/api/sessions/${session.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(patch)
			})
			const json = await res.json()
			if (!res.ok) { sessionError = json.error ?? 'Erreur.'; return false }
			session = json as SessionData
			await invalidateAll()
			return true
		} catch {
			sessionError = 'Erreur réseau.'
			return false
		} finally {
			sessionSaving = false
		}
	}

	function formatDate(d: string | Date) {
		return formatDateOnly(d, {
			weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
		})
	}

	// La ligne enregistre elle-même la qualité ; la page n'a qu'à refléter le résultat
	// dans sa copie locale, que `data` réécrasera à la prochaine invalidation.
	function applyQuality(id: number, status: string | null) {
		groups = groups.map((g) => ({
			...g,
			recordings: g.recordings.map((r) => (r.id === id ? { ...r, status } : r))
		}))
	}

	// Un seul mode édition : « Modifier » ouvre la fiche de la session et donne en même
	// temps aux prises leur bouton de suppression.
	let editMode = $state(false)
	let deletingRecordingId = $state<number | null>(null)
	let deleting = $state(false)
	let deleteError = $state<string | null>(null)
	let sessionDeleteError = $state<string | null>(null)
	// Quitter l'édition oublie un échec de suppression : il ne doit pas réapparaître à la suivante.
	$effect(() => {
		if (!editMode) sessionDeleteError = null
	})

	// Une seule confirmation pour les deux suppressions de la page.
	let pendingDelete = $state<
		| { kind: 'recording'; id: number; songTitle: string; take: number; shareCount: number }
		| { kind: 'session' }
		| null
	>(null)

	// Une prise qu'on ne peut pas supprimer se demande à qui le peut (déposant, admins).
	let deletionRequest = $state<{ id: number; label: string } | null>(null)

	// Ce qui cesse de marcher hors du groupe se dit : qui a reçu le lien ne sera pas prévenu.
	function publicLinksNotice(count: number): string {
		if (count === 0) return ''
		return count > 1
			? ` Les ${count} liens d'écoute publics cesseront de fonctionner.`
			: " Le lien d'écoute public cessera de fonctionner."
	}

	const sessionShareCount = $derived(
		groups.reduce((n, g) => n + g.recordings.reduce((m, r) => m + r.share_count, 0), 0)
	)

	const deleteDialog = $derived.by(() => {
		if (pendingDelete?.kind === 'recording') {
			return {
				title: 'Supprimer cette prise ?',
				message: `La prise ${pendingDelete.take} de « ${pendingDelete.songTitle} » sera supprimée avec son fichier audio, ses commentaires et sa place dans les playlists.${publicLinksNotice(pendingDelete.shareCount)} Les autres prises du morceau gardent leur numéro. Cette action est irréversible.`,
				confirmLabel: 'Supprimer la prise'
			}
		}
		const photo = data.photo ? ', sa photo de bandeau' : ''
		return {
			title: 'Supprimer cette session ?',
			message: takeCount > 0
				? `La session sera supprimée avec ses ${takeCount} prise${takeCount > 1 ? 's' : ''}, leurs fichiers audio, leurs commentaires et leur place dans les playlists${photo}, ainsi que son événement d’agenda.${publicLinksNotice(sessionShareCount)} Les morceaux restent au référentiel. Cette action est irréversible.`
				: `La session sera supprimée${photo}, avec son événement d’agenda. Cette action est irréversible.`,
			confirmLabel: 'Supprimer la session'
		}
	})

	function confirmDelete() {
		const target = pendingDelete
		pendingDelete = null
		if (target?.kind === 'recording') deleteRecording(target.id)
		else if (target?.kind === 'session') deleteSession()
	}

	async function deleteRecording(id: number) {
		deletingRecordingId = id
		deleteError = null
		try {
			const res = await fetch(`/api/recordings/${id}`, { method: 'DELETE' })
			const json = await res.json()
			if (!res.ok) { deleteError = json.error ?? 'Erreur.'; return }
			groups = groups
				.map((g) => ({ ...g, recordings: g.recordings.filter((r) => r.id !== id) }))
				.filter((g) => g.recordings.length > 0)
		} catch {
			deleteError = 'Erreur réseau.'
		} finally {
			deletingRecordingId = null
		}
	}

	async function deleteSession() {
		deleting = true
		sessionDeleteError = null
		try {
			const res = await fetch(`/api/sessions/${session.id}`, { method: 'DELETE' })
			const json = await res.json()
			if (!res.ok) { sessionDeleteError = json.error ?? 'Erreur.'; return }
			window.location.href = '/sessions'
		} catch {
			sessionDeleteError = 'Erreur réseau.'
		} finally {
			deleting = false
		}
	}
</script>

<svelte:head>
	<title>{session.title ?? formatDate(session.date)}</title>
</svelte:head>

<main class="page page-wide">
	<div class="breadcrumb-row">
		<nav class="breadcrumb">
			<a href="/sessions">Sessions</a> /
			<span>{formatDate(session.date)}</span>
		</nav>
		<div class="session-nav">
			{#if prevSession}
				<a
					href="/sessions/{prevSession.id}"
					class="btn btn-secondary btn-sm"
					title="Session précédente : {prevSession.title ?? shortDate(prevSession.date)}"
				><Icon name="chevron-left" size="0.9em" />{shortDate(prevSession.date)}</a>
			{/if}
			{#if nextSession}
				<a
					href="/sessions/{nextSession.id}"
					class="btn btn-secondary btn-sm"
					title="Session suivante : {nextSession.title ?? shortDate(nextSession.date)}"
				>{shortDate(nextSession.date)}<Icon name="chevron-right" size="0.9em" /></a>
			{/if}
		</div>
	</div>

	{#key session.id}
		<SessionEditor
			bind:this={editor}
			{groupName}
			participantDraft={draft !== null}
			program={data.program}
			songs={data.songs}
			setlists={data.setlists}
			responses={attendance?.members ?? []}
			session={session}
			groupMembers={data.groupMembers}
			bind:editing={editMode}
			saving={sessionSaving}
			error={sessionError ?? sessionDeleteError}
			onSave={saveSession}
			photo={data.photo}
			place={data.place}
		>
			{#snippet actions()}
				<PlayAllButton full series tracks={sessionTracks} label="Écouter toute la session à la suite" />
				<span class="now">{nowPlaying ?? ''}</span>
			{/snippet}
			{#snippet dangerActions()}
				{#if canDeleteSession}
					<button type="button" class="btn btn-danger" onclick={() => (pendingDelete = { kind: 'session' })} disabled={deleting}>
						{deleting ? 'Suppression…' : 'Supprimer la session'}
					</button>
				{/if}
			{/snippet}
		</SessionEditor>
	{/key}

	{#if !editMode}
		{#if draft && tab !== 'Participants'}
			<button class="btn btn-secondary btn-sm" onclick={() => tab = 'Participants'}>Présences non enregistrées · Revenir</button>
		{:else if tab !== 'Participants'}
			<button class="roster" onclick={() => tab = 'Participants'}>
				<span class="pile">
					{#each roster.slice(0, 5) as person}
						<Avatar userId={person.user_id} name={person.name}
							version={data.groupMembers.find(m => m.user_id === person.user_id)?.avatar_version} />
					{/each}
				</span>
				<span class="grow">
					<strong>{roster.length}{#if rosterTotal}{' sur '}{rosterTotal}{/if} {future ? 'prévu' : 'présent'}{roster.length > 1 ? 's' : ''}</strong>
					<small>{pending && !future ? pending + ' à vérifier' : roster.map(p => p.name).join(', ') || 'Voir les participants'}</small>
				</span>
				<Icon name="chevron-right" />
			</button>
		{/if}
		<nav class="sections" aria-label="Rubriques de la session">
			{#each tabs as name}
				<button aria-pressed={tab === name} onclick={() => tab = name}>
					{name}{#if name === 'Prises'}{' · '}{takeCount}{/if}{#if name === 'Participants'}{#if session.participants.length}{' · '}{session.participants.length}{/if}{#if draft} *{/if}{/if}
				</button>
			{/each}
		</nav>
	{/if}

	{#if !editMode && tab === 'Participants'}
		{#if !future}
			<MembersInput bind:participants={() => draft ?? session.participants, value => draft = value}
				suggestions={data.groupMembers} responses={attendance?.members ?? []} disabled={sessionSaving} />
			{#if draft}
				<div class="tools draft">
					<button class="btn btn-primary" disabled={sessionSaving} onclick={async () => {
						if (draft && await saveSession({ participants: draft })) draft = null
					}}>Enregistrer les présences</button>
					<button class="btn btn-secondary" disabled={sessionSaving} onclick={() => { draft = null; sessionError = null }}>Annuler</button>
				</div>
				{#if sessionError}<p class="message-error" role="alert">{sessionError}</p>{/if}
			{/if}
		{:else}
			<p class="muted">Les présences réelles pourront être renseignées le jour de l’activité.</p>
		{/if}
		{#if data.user && attendance && (attendance.requested || attendance.members.some(m => m.response) || session.date >= localDateOnly())}
			<details open={session.date >= localDateOnly()}>
				<summary>Présences prévues et messages</summary>
				<EventAttendance {attendance} userId={data.user.id} upcoming={session.date >= localDateOnly()} onchange={(value) => attendance = value} />
			</details>
		{/if}
	{:else if !editMode && tab === 'Programme'}
		{#if data.program.length}
			<EventProgram songs={data.program} />
		{:else}
			<p class="muted">Aucun morceau prévu. Utilise « Modifier » pour préparer le programme.</p>
		{/if}
	{:else if !editMode && tab === 'Infos'}
		<h2>{sessionTypeLabel(session.type)} · {formatDate(session.date)}</h2>
		<p class="notes">{session.notes || 'Aucune note pour cette session.'}</p>
	{:else}
		<!-- Avant la liste, pas après : sous une session de vingt prises, il fallait tout faire
		     défiler pour le trouver. Même place et même poids que sur la page d'un morceau. -->
		{#if groups.length === 0}
			<!-- L'enregistreur classe dans la session du jour : il ne se propose que le jour même. -->
			{@const today = String(session.date).slice(0, 10) === localDateOnly()}
			<EmptyState
				icon="waveform"
				title="Aucune prise dans cette session"
				text={today
					? 'Dépose les fichiers de la session, ou enregistre directement depuis le téléphone.'
					: "Dépose les fichiers de la session : un enregistrement entier se découpe sur les blancs."}
			>
				<a href="/upload?session_id={session.id}" class="btn btn-primary"><Icon name="plus" /> Ajouter une prise</a>
				{#if today}<a href="/record?session_id={session.id}" class="btn btn-secondary"><Icon name="mic" /> Enregistrer</a>{/if}
			</EmptyState>
		{:else}
			<!-- L'affichage se règle rarement : un menu sur la ligne de la liste, plutôt que
			     trois commandes de même poids entre les onglets et les morceaux. -->
			<div class="list-head">
				<span class="summary">{listSummary}</span>
				<Menu bind:open={viewMenuOpen} --menu-min-width="13rem">
					{#snippet trigger(menu)}
						<button {...menu} type="button" class="view-button" aria-label="Affichage des prises : {chronological ? 'ordre de dépôt' : 'par morceau'}">
							{chronological ? 'Ordre de dépôt' : 'Par morceau'}<Icon name="chevron-down" size="0.9rem" />
						</button>
					{/snippet}
					{#each [false, true] as value}
						<button type="button" class="menu-item" role="menuitemradio" aria-checked={chronological === value}
							onclick={() => { chronological = value; viewMenuOpen = false }}>
							<span class="check">{#if chronological === value}<Icon name="check" size="1rem" />{/if}</span>
							{value ? 'Ordre de dépôt' : 'Par morceau'}
						</button>
					{/each}
					{#if !chronological && groups.length > 1}
						<hr />
						<button type="button" class="menu-item" role="menuitem"
							onclick={() => { opened = allOpen ? [] : groups.map(g => g.song.id); viewMenuOpen = false }}>
							<span class="check"></span>{allOpen ? 'Tout replier' : 'Tout déplier'}
						</button>
					{/if}
				</Menu>
			</div>

			{#if chronological}
				{#each timeline as { group, r } (r.id)}
					{@render take(group, r)}
				{/each}
			{:else}
				{#each groups as group (group.song.id)}
					{@const id = group.song.id}
					{@const open = opened.includes(id)}
					{@const tracks = groupTracks(group)}
					{@const wave = waveTrack(group)}
					{@const count = group.recordings.length}
					{@const active = group.recordings.some(r => player.isRecording(r.id))}
					<section class="song-section" id="song-{id}" class:active class:open>
						<div class="song-head">
							<button class="toggle" aria-expanded={open} onclick={() => toggleSong(id)}>
								<SongCover songId={id} title={group.song.title} size={46} coverVersion={group.song.cover_version} />
								<span class="song-title">{group.song.title}{#if group.recordings.some(reference)}<span class="star" title="Prise de référence">{' '}★</span>{/if}</span>
								<span class="wave-slot">{#if wave}<SongWave track={wave} />{/if}</span>
								<span class="count" title={groupDurationS(group) ? formatDurationLong(groupDurationS(group)) : undefined}>{count} prise{count > 1 ? 's' : ''}</span>
								<span class="chevron" class:rotated={open}><Icon name="chevron-down" size="0.9em" /></span>
							</button>
							{#if tracks.length}
								<PlayAllButton quiet series {tracks} label="Écouter les prises de {group.song.title} à la suite" />
							{:else}
								<span class="play-slot"></span>
							{/if}
						</div>
						{#if open}
							<a class="artist" href="/songs/{id}">Voir le morceau · {songAlbumArtist(group.song, groupName)}</a>
							{#each group.recordings as r (r.id)}
								{@render take(group, r)}
							{/each}
						{/if}
					</section>
				{/each}
			{/if}
			<!-- En fin de liste, comme la prochaine piste : repliée, la liste est courte.
			     « + Ajouter » de la navigation vise aussi cette session. -->
			<a class="add-take" href="/upload?session_id={session.id}">
				<span class="add-slot"><Icon name="plus" /></span> Ajouter une prise à cette session
			</a>
		{/if}
	{/if}

	{#snippet take(group: Group, r: SessionRecording)}
		<div class="take" class:current={player.isRecording(r.id)}>
			{#if chronological}<a class="take-song" href="/songs/{group.song.id}">{group.song.title}</a>{/if}
			<RecordingRow
				recording={r}
				songId={group.song.id}
				songTitle={group.song.title}
				sessionDate={String(session.date)}
				deposited={r.depositedAt ? depositDate.format(r.depositedAt) : null}
				{allowPublicShare}
				editableQuality
				{editMode}
				canDelete={canDeleteRecording(r)}
				deleting={deletingRecordingId === r.id}
				onQualityChange={(status) => applyQuality(r.id, status)}
				onDelete={() => (pendingDelete = { kind: 'recording', id: r.id, songTitle: group.song.title, take: r.take, shareCount: r.share_count })}
				onRequestDelete={() => (deletionRequest = { id: r.id, label: `${group.song.title} — prise ${r.take}` })}
			/>
			<!-- Une forme d'onde par prise doublait la hauteur de la liste : seule celle du lecteur, en pause comprise. -->
			{#if r.file_path && player.isRecording(r.id)}<TakeWave track={trackFor(group, r)} />{/if}
		</div>
	{/snippet}

	{#if deleteError}
		<p class="message-error" style="margin-top: 0.5rem;">{deleteError}</p>
	{/if}

	<ConfirmDialog
		open={pendingDelete !== null}
		level="danger"
		title={deleteDialog.title}
		message={deleteDialog.message}
		confirmLabel={deleteDialog.confirmLabel}
		onConfirm={confirmDelete}
		onCancel={() => (pendingDelete = null)}
	/>

	{#if deletionRequest}
		<DeletionRequestDialog
			recordingId={deletionRequest.id}
			label={deletionRequest.label}
			onClose={() => (deletionRequest = null)}
		/>
	{/if}
</main>

<style>
	/* Les prises ne sont plus un tableau à faire tenir : chaque ligne se replie seule.
	   La largeur est donc celle d'un texte confortable, pas celle de huit colonnes. */

	.breadcrumb-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
	}

	.session-nav {
		display: flex;
		gap: 0.4rem;
		margin-bottom: 1.25rem;
	}

	.roster, .song-head, .toggle, .tools, .sections, .pile {
		display: flex; align-items: center; gap: .75rem;
	}
	.roster, .toggle, .sections button {
		background: transparent; border: 0; cursor: pointer; color: inherit; font: inherit; text-align: left; padding: 0;
	}
	.roster { width: 100%; padding: .8rem 1rem; border: 1px solid var(--color-border-light); border-radius: .9rem; background: white; }
	.roster:hover { border-color: var(--color-accent); }
	.pile { gap: 0; }
	.pile :global(.avatar:nth-child(3n + 2)) { --avatar-bg: #cce9dd; --avatar-fg: #23583b; }
	.pile :global(.avatar:nth-child(3n)) { --avatar-bg: #e6d6ee; --avatar-fg: #653a75; }
	.pile:empty { display: none; }
	.pile :global(.avatar + .avatar) { margin-left: -.55rem; box-shadow: 0 0 0 2px white; }
	.grow { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	small, .artist { display: block; font-size: var(--text-sm); font-weight: 400; color: var(--color-text-secondary); margin-top: .2rem; }
	.sections { gap: clamp(.55rem, 3vw, 2rem); border-bottom: 1px solid var(--color-border-light); margin: .4rem 0 1rem; flex-wrap: wrap; }
	.sections button { font-weight: 600; padding: .8rem 0; border-bottom: 2px solid transparent; }
	.sections button[aria-pressed=true] { border-color: currentColor; color: var(--color-accent-dark); }
	.tools { flex-wrap: wrap; margin: 1rem 0; font-size: var(--text-sm); }
	.draft { background: var(--color-bg); padding: .5rem 0; }
	.list-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin: -.4rem 0 .2rem; font-size: var(--text-sm); }
	.summary { color: var(--color-text-secondary); }
	.view-button {
		display: inline-flex; align-items: center; gap: .3rem; min-height: 44px; padding: 0 .2rem 0 .5rem;
		border: 0; background: none; font: inherit; font-weight: 600; color: var(--color-text); cursor: pointer; border-radius: var(--radius-sm);
	}
	.view-button:hover { color: var(--color-accent-dark); }
	.check { display: inline-grid; width: 1rem; color: var(--color-accent-dark); }
	hr { border: 0; border-top: 1px solid var(--color-border-light); margin: .3rem 0; }
	.add-take {
		display: flex; align-items: center; gap: clamp(.6rem, 2cqi, 1.1rem); min-height: 52px; margin-top: .55rem;
		color: var(--color-text-secondary); font-weight: 600; text-decoration: none; border-radius: .6rem;
	}
	.add-take:hover { color: var(--color-accent-dark); }
	.add-slot {
		display: grid; place-items: center; width: 46px; height: 46px; flex-shrink: 0;
		border: 1.5px dashed currentColor; border-radius: var(--radius-sm);
	}
	h2 { font-size: var(--text-lg); line-height: 1.25; margin: 0; overflow-wrap: anywhere; }
	.song-section { border-bottom: 1px solid var(--color-border-light); padding: .55rem 0; container-type: inline-size; }
	.song-section.open { padding-bottom: .9rem; }
	.song-head { min-width: 0; gap: .5rem; }
	.toggle { flex: 1; min-width: 0; min-height: 52px; gap: clamp(.6rem, 2cqi, 1.1rem); border-radius: .6rem; }
	.song-title { flex: 1; min-width: 0; font-size: var(--text-lg); font-weight: 650; line-height: 1.25; overflow-wrap: anywhere; }
	/* L'onde n'a de place que sur une ligne large : au téléphone, le titre passe avant. */
	.wave-slot { flex: 0 1 20rem; min-width: 6rem; }
	.count { color: var(--color-text-secondary); white-space: nowrap; min-width: 4.6em; text-align: right; }
	.chevron { display: grid; color: var(--color-text-muted); transition: transform .15s; }
	.play-slot { width: 44px; flex-shrink: 0; }
	.rotated { transform: rotate(180deg); }
	.active .song-title, .star { color: var(--color-accent-dark); }
	@media (hover: hover) { .toggle:hover .song-title { color: var(--color-accent-dark); } }
	.open .artist { margin: .1rem 0 .4rem calc(46px + clamp(.6rem, 2cqi, 1.1rem)); }
	.now { flex: 1; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 4px #1d0f1b; }
	@container (max-width: 600px) {
		.wave-slot { display: none; }
		.open .artist { margin-left: 0; }
	}
	.take { padding: .3rem .8rem; border-top: 1px solid var(--color-border-light); margin-top: .2rem; }
	.current { background: var(--color-accent-light); border-radius: .7rem; }
	.take-song { display: block; font-weight: 650; overflow-wrap: anywhere; }
	.notes { white-space: pre-wrap; overflow-wrap: anywhere; }
	summary { cursor: pointer; font-weight: 600; padding: 1rem 0; }
	@media (max-width: 640px) {
		.breadcrumb-row { gap: .25rem; }
		.breadcrumb { margin-bottom: .5rem; }
		.sections { font-size: clamp(.75rem, 3.45vw, .95rem); justify-content: space-between; gap: .35rem; }
		.tools { gap: .45rem; }
		.take { padding-inline: .25rem; }
		.song-title { font-size: 1rem; }
	}
</style>
