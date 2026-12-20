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
	import { qualityClass } from '$lib/quality'
	import { sessionTypeLabel } from '$lib/types'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import { canDeleteGroupContent, canSharePublicly, formatDurationLong } from '$lib/types'
	import type { RecordingListItem, SessionType } from '$lib/types'
	import { afterNavigate, invalidateAll } from '$app/navigation'
	import Icon from '$lib/components/Icon.svelte'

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
	const multiple = $derived(groups.filter(g => g.recordings.length > 1).map(g => g.song.id))
	// Tout est déplié d'office : on retient ce que le membre a replié.
	let collapsed = $state<number[]>([])
	const allOpen = $derived(!multiple.some(id => collapsed.includes(id)))
	let chronological = $state(false)
	let tab = $state('Prises')
	let draft = $state<Participant[] | null>(null)
	const present = $derived(session.participants.filter(p => p.attended))
	const future = $derived(session.date > localDateOnly())
	const expected = $derived(attendance?.members.filter(m => m.response === 'present') ?? [])
	const roster = $derived(future ? expected : present)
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
		collapsed = collapsed.filter(n => n !== id)
		requestAnimationFrame(() => document.getElementById('song-' + id)?.scrollIntoView())
	})

	function resetView() {
		tab = 'Prises'
		collapsed = []
		chronological = false
		editMode = false
		draft = null
		sessionError = null
	}

	function groupDurationS(group: Group) {
		return group.recordings.reduce((n, r) => n + (r.duration_s ?? 0), 0)
	}

	const takeCount = $derived(groups.reduce((n, g) => n + g.recordings.length, 0))
	const totalDurationS = $derived(
		groups.reduce((n, g) => n + g.recordings.reduce((m, r) => m + (r.duration_s ?? 0), 0), 0)
	)

	// Récapitulatif porté par l'en-tête : ce qu'a produit la session, d'un coup d'œil.
	const sessionStats = $derived(
		groups.length === 0
			? null
			: [
					`${groups.length} morceau${groups.length > 1 ? 'x' : ''}`,
					`${takeCount} prise${takeCount > 1 ? 's' : ''}`,
					totalDurationS > 0 ? formatDurationLong(totalDurationS) : null
				]
					.filter(Boolean)
					.join(' · ')
	)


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
			stats={sessionStats}
			photo={data.photo}
			place={data.place}
		>
			{#snippet actions()}
				<PlayAllButton full series tracks={sessionTracks} label="Écouter toute la session à la suite" />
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
					<strong>{roster.length} {future ? 'prévu' : 'présent'}{roster.length > 1 ? 's' : ''}</strong>
					<small>{pending && !future ? pending + ' à confirmer' : roster.map(p => p.name).join(', ') || 'Voir les participants'}</small>
				</span>
				<Icon name="chevron-right" />
			</button>
		{/if}
		<nav class="sections" aria-label="Rubriques de la session">
			{#each tabs as name}
				<button aria-pressed={tab === name} onclick={() => tab = name}>
					{name}{#if name === 'Prises'}{' · '}{takeCount}{/if}{#if name === 'Participants' && draft} *{/if}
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
			<div class="tools">
				<div class="switch">
					<button aria-pressed={!chronological} onclick={() => chronological = false}>Par morceau</button>
					<button aria-pressed={chronological} onclick={() => chronological = true}>Ordre de dépôt</button>
				</div>
				{#if !chronological && multiple.length}
					<button class="btn btn-ghost btn-sm" onclick={() => collapsed = allOpen ? [...multiple] : []}>
						{allOpen ? 'Tout replier' : 'Tout déplier'}
					</button>
				{/if}
				<a href="/upload?session_id={session.id}" class="btn btn-primary btn-sm"><Icon name="plus" /> Ajouter une prise</a>
			</div>

			{#if chronological}
				{#each timeline as { group, r } (r.id)}
					{@render take(group, r)}
				{/each}
			{:else}
				{#each groups as group (group.song.id)}
					{@const id = group.song.id}
					{@const single = group.recordings.length === 1}
					{@const open = single || !collapsed.includes(id)}
					{@const active = group.recordings.some(r => player.isRecording(r.id))}
					<section class="song-section" id="song-{id}" class:active>
						<header class="song-head">
							<SongCover songId={id} title={group.song.title} size={46} coverVersion={group.song.cover_version} />
							<div class="grow">
								{#if single}
									<h2><a href="/songs/{id}">{group.song.title}</a></h2>
								{:else}
									<h2><button class="toggle" aria-expanded={open}
										onclick={() => collapsed = open ? [...collapsed, id] : collapsed.filter(n => n !== id)}>
										<span class="grow">{group.song.title}
											{#if group.recordings.some(reference)}<span class="star" title="Prise de référence">★</span>{/if}
											<small>{group.recordings.length} prises{#if groupDurationS(group)}{' · '}{formatDurationLong(groupDurationS(group))}{/if}</small>
										</span>
										<span class:rotated={open}><Icon name="chevron-down" /></span>
									</button></h2>
								{/if}
							</div>
							{#if !single}
								<PlayAllButton series tracks={groupTracks(group)} label="Écouter les prises de {group.song.title} à la suite" />
							{/if}
						</header>
						{#if open}
							{#if !single}<a class="artist" href="/songs/{id}">Voir le morceau · {songAlbumArtist(group.song, groupName)}</a>{/if}
							{#each group.recordings as r (r.id)}
								{@render take(group, r)}
							{/each}
						{/if}
					</section>
				{/each}
			{/if}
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

	.roster, .song-head, .toggle, .tools, .switch, .sections, .pile {
		display: flex; align-items: center; gap: .75rem;
	}
	.roster, .toggle, .sections button, .switch button {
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
	.tools a { margin-left: auto; }
	.switch { background: var(--color-bg-muted); border-radius: .7rem; gap: 0; padding: .2rem; }
	.switch button { padding: .55rem .7rem; border-radius: .5rem; }
	.switch button[aria-pressed=true] { background: white; font-weight: 600; }
	.song-section { border-bottom: 1px solid var(--color-border-light); padding: .8rem 0; }
	.song-head { min-width: 0; }
	h2 { font-size: var(--text-lg); line-height: 1.25; margin: 0; overflow-wrap: anywhere; }
	h2 a { color: inherit; }
	.toggle { width: 100%; min-height: 46px; }
	.rotated { transform: rotate(180deg); }
	.active h2, .toggle:hover, .star { color: var(--color-accent-dark); }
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
		.tools a { margin-left: 0; }
		.switch { flex: 1 0 100%; }
		.switch button { flex: 1; text-align: center; }
		.take { padding-inline: .25rem; }
		.song-head { gap: .55rem; }
		h2 { font-size: 1rem; }
	}
</style>
