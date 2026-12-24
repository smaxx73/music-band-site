<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte'
	import type { PageData, ActionData } from './$types'
	import type { Song } from '$lib/types'
	import { enhance } from '$app/forms'
	import { page } from '$app/state'
	import Modal from '$lib/components/Modal.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm } from '$lib/confirm-submit.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import AddToSetlistButton from '$lib/components/AddToSetlistButton.svelte'
	import LibraryAddCard from '$lib/components/LibraryAddCard.svelte'
	import LibraryCard from '$lib/components/LibraryCard.svelte'
	import LibraryToolbar from '$lib/components/LibraryToolbar.svelte'
	import SongTile from '$lib/components/SongTile.svelte'
	import { onMount } from 'svelte'
	import { formatDateOnly } from '$lib/date'
	import { LibraryViewChoice } from '$lib/library-view.svelte'
	import type { RecordingTrack } from '$lib/player.svelte'
	import SongListRow from '$lib/components/SongListRow.svelte'
	import SongFields from '$lib/components/SongFields.svelte'
	import type { IconName } from '$lib/icons'
	import { SONG_STATUS_LABELS, isPlaceholderSongTitle } from '$lib/songs'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	const ask = createSubmitConfirm()

	// La liste se lit par défaut ; le tableau (édition sur place, suppression) est le
	// mode édition, pour qu'on parcoure le référentiel sans une rangée de boutons par ligne.
	let editMode = $state(false)

	// En liste d'office : un répertoire se parcourt à ses titres, statuts et dates.
	const choice = new LibraryViewChoice('songs', 'list')
	onMount(() => choice.restore())

	function toggleEditMode() {
		editMode = !editMode
		if (!editMode) cancelEditing()
	}

	let editingId = $state<number | null>(null)
	let editError = $state<string | null>(null)

	function startEditing(id: number) {
		editError = null
		editingId = id
	}

	function cancelEditing() {
		editingId = null
		editError = null
	}

	// Fiche enregistrée, mais pochette du catalogue non importée : on le dit, sans défaire.
	let coverNotice = $state<string | null>(null)

	function readCoverError(data: unknown): string | null {
		const error = (data as { cover_error?: unknown } | undefined)?.cover_error
		return typeof error === 'string' ? `La pochette n'a pas pu être importée : ${error}` : null
	}

	let showCreateModal = $state(false)
	let createSuccess = $state(false)
	let createError = $state<string | null>(null)

	function openCreateModal() {
		createError = null
		createSuccess = false
		showCreateModal = true
	}

	// ─── Filtrage / tri (côté client : la liste complète est déjà chargée) ───
	type SongRow = Song & {
		take_count: number; cover_version: number | null; has_sheet: boolean; last_session: string | null
		listen: Pick<RecordingTrack, 'recordingId' | 'take' | 'sessionDate' | 'durationS'> | null
	}
	type SortKey = 'title' | 'take_count' | 'status' | 'release_year' | 'last_session'

	let search = $state('')
	// Pas un statut : les morceaux créés à la volée au classement d'une prise, sous un
	// titre provisoire. Le filtre existe pour qu'ils ne s'accumulent pas sans qu'on le voie ;
	// `?filtre=a_nommer` l'ouvre d'emblée (lien « À toi » du tableau de bord).
	const PLACEHOLDER_FILTER = 'a_nommer'
	let statusFilter = $state<string>(
		page.url.searchParams.get('filtre') === PLACEHOLDER_FILTER ? PLACEHOLDER_FILTER : 'all'
	)
	let sortKey = $state<SortKey>('title')
	let sortAsc = $state(true)

	const allSongs = $derived(data.songs as unknown as SongRow[])
	const trackOf = (s: SongRow): RecordingTrack | null => s.listen && { ...s.listen, songId: s.id, songTitle: s.title, coverVersion: s.cover_version }

	const statusCounts = $derived.by(() => {
		const counts: Record<string, number> = { all: allSongs.length }
		for (const s of allSongs) counts[s.status] = (counts[s.status] ?? 0) + 1
		counts[PLACEHOLDER_FILTER] = allSongs.filter((s) => isPlaceholderSongTitle(s.title)).length
		return counts
	})

	const filters = $derived([
		{ value: 'all', label: 'Tous', count: statusCounts.all },
		...Object.entries(SONG_STATUS_LABELS).filter(([value]) => statusCounts[value]).map(([value, label]) => ({ value, label, count: statusCounts[value] })),
		...(statusCounts[PLACEHOLDER_FILTER] ? [{ value: PLACEHOLDER_FILTER, label: 'À nommer', count: statusCounts[PLACEHOLDER_FILTER], dashed: true }] : [])
	])

	// Le nombre de prises et la dernière session sont plus parlants en décroissant ; le reste, dans
	// l'ordre de lecture (A → Z, du plus ancien au plus récent).
	function defaultSortAsc(key: SortKey): boolean {
		return key !== 'take_count' && key !== 'last_session'
	}

	function toggleSort(key: SortKey) {
		if (sortKey === key) sortAsc = !sortAsc
		else {
			sortKey = key
			sortAsc = defaultSortAsc(key)
		}
	}

	// Le sens se dit dans les mots du critère : « croissant » ne dit pas si l'on voit
	// d'abord les morceaux anciens ou récents.
	const SORT_DIRECTION_LABELS: Record<SortKey, [asc: string, desc: string]> = {
		title: ['De A à Z', 'De Z à A'],
		take_count: ['Le moins de prises d’abord', 'Le plus de prises d’abord'],
		status: ['Statut croissant', 'Statut décroissant'],
		release_year: ['Les plus anciens d’abord', 'Les plus récents d’abord'],
		last_session: ['Les moins récemment joués d’abord', 'Les derniers joués d’abord']
	}
	const sortDirectionLabel = $derived(SORT_DIRECTION_LABELS[sortKey][sortAsc ? 0 : 1])

	// La colonne triée porte une flèche du jeu d'icônes : les flèches typographiques
	// n'ont ni la même graisse ni la même hauteur d'une plateforme à l'autre.
	function sortIcon(key: SortKey): IconName | null {
		if (sortKey !== key) return null
		return sortAsc ? 'arrow-up' : 'arrow-down'
	}

	const visibleSongs = $derived.by(() => {
		const q = search.trim().toLowerCase()
		const rows = allSongs.filter((s) => {
			if (statusFilter === PLACEHOLDER_FILTER) {
				if (!isPlaceholderSongTitle(s.title)) return false
			} else if (statusFilter !== 'all' && s.status !== statusFilter) return false
			if (!q) return true
			return (
				s.title.toLowerCase().includes(q) ||
				(s.composer?.toLowerCase().includes(q) ?? false) ||
				(s.original_artist?.toLowerCase().includes(q) ?? false) ||
				(s.key?.toLowerCase().includes(q) ?? false)
			)
		})

		const dir = sortAsc ? 1 : -1
		return rows.sort((a, b) => {
			if (sortKey === 'take_count') {
				const diff = a.take_count - b.take_count
				return diff !== 0 ? diff * dir : a.title.localeCompare(b.title, 'fr')
			}
			if (sortKey === 'release_year') {
				// Sans année, le morceau reste en fin de liste dans les deux sens : le
				// placer en tête d'un tri décroissant cacherait les années connues.
				if (a.release_year === b.release_year) return a.title.localeCompare(b.title, 'fr')
				if (a.release_year === null) return 1
				if (b.release_year === null) return -1
				return (a.release_year - b.release_year) * dir
			}
			if (sortKey === 'last_session') {
				// Comme pour l'année : jamais joué reste en fin de liste dans les deux sens.
				if (a.last_session === b.last_session) return a.title.localeCompare(b.title, 'fr')
				if (a.last_session === null) return 1
				if (b.last_session === null) return -1
				return a.last_session.localeCompare(b.last_session) * dir
			}
			if (sortKey === 'status') {
				const diff = a.status.localeCompare(b.status, 'fr')
				return diff !== 0 ? diff * dir : a.title.localeCompare(b.title, 'fr')
			}
			return a.title.localeCompare(b.title, 'fr') * dir
		})
	})

	// En lecture, pas d'en-têtes de colonnes à cliquer : le tri se choisit dans la barre
	// de filtres, avec le sens le plus parlant pour chaque critère, que le bouton voisin
	// inverse.
	function chooseSort(key: SortKey) {
		sortKey = key
		sortAsc = defaultSortAsc(key)
	}

	const totalTakes = $derived(allSongs.reduce((n, s) => n + s.take_count, 0))
	const headerStats = $derived(
		[
			`${allSongs.length} morceau${allSongs.length > 1 ? 'x' : ''}`,
			statusCounts.au_repertoire ? `${statusCounts.au_repertoire} au répertoire` : null,
			`${totalTakes} prise${totalTakes > 1 ? 's' : ''}`
		]
			.filter(Boolean)
			.join(' · ')
	)
	function resetFilters() {
		search = ''
		statusFilter = 'all'
	}

	const cardFacts = (s: SongRow) => [
		`${s.take_count} prise${s.take_count > 1 ? 's' : ''}`,
		s.last_session ? formatDateOnly(s.last_session, { day: 'numeric', month: 'short' }) : null
	].filter(Boolean).join(' · ')

	const isFiltered = $derived(search.trim() !== '' || statusFilter !== 'all')
</script>

<svelte:head>
	<title>Morceaux</title>
</svelte:head>

<main class="page page-wide">
	<div class="page-header">
		<h1>Morceaux</h1>
		<div class="page-actions">
			{#if allSongs.length > 0}
				<!-- En édition, « Terminer » prend le ton principal : c'est l'état dont on sort. -->
				<button class="btn {editMode ? 'btn-primary' : 'btn-secondary'} edit" aria-pressed={editMode} onclick={toggleEditMode} title={editMode ? undefined : 'Modifier le référentiel'}>
					<Icon name={editMode ? 'check' : 'pencil'} size="0.9rem" /> <span>{editMode ? 'Terminer' : 'Modifier'}</span>
				</button>
			{/if}
		</div>
	</div>

	{#if createSuccess}
		<p class="message-success">Morceau ajouté.</p>
	{/if}
	{#if coverNotice}
		<p class="message-error">{coverNotice}</p>
	{/if}

	<!-- Liste des morceaux -->
	<section class="songs-list">
		{#if allSongs.length === 0}
			<EmptyState
				icon="music"
				title="Aucun morceau pour l'instant"
				text="Le référentiel rassemble les morceaux du groupe, compositions et reprises. Chaque prise s'y rattache."
			>
				<button type="button" class="btn btn-primary" onclick={openCreateModal}><Icon name="plus" /> Nouveau morceau</button>
			</EmptyState>
		{:else}
			<LibraryToolbar
				bind:query={search}
				bind:filter={statusFilter}
				{filters}
				choice={editMode ? undefined : choice}
				placeholder="Titre, compositeur, artiste, tonalité…"
				searchLabel="Rechercher un morceau"
			>
				{#snippet extra()}
					<!-- Présent dans les deux modes : le tableau n'a pas de colonne pour l'année ni
					     pour la dernière session, seul ce sélecteur permet d'y trier par elles. -->
					<div class="sort">
						<select
							class="form-input"
							aria-label="Trier par"
							value={sortKey}
							onchange={(e) => chooseSort(e.currentTarget.value as SortKey)}
						>
							<option value="title">Titre</option>
							<option value="last_session">Dernière session</option>
							<option value="take_count">Nombre de prises</option>
							<option value="release_year">Année</option>
							<option value="status">Statut</option>
						</select>
						<button
							type="button"
							class="btn btn-ghost btn-icon"
							aria-label="{sortDirectionLabel} — inverser l'ordre"
							title="{sortDirectionLabel} — inverser l'ordre"
							onclick={() => (sortAsc = !sortAsc)}
						>
							<Icon name={sortAsc ? 'arrow-up' : 'arrow-down'} size="0.95rem" />
						</button>
					</div>
				{/snippet}
			</LibraryToolbar>

			<p class="list-summary result-count" aria-live="polite">
				{#if isFiltered}
					{visibleSongs.length} morceau{visibleSongs.length > 1 ? 'x' : ''} sur {allSongs.length}
					· <button class="btn-link" onclick={resetFilters}>Réinitialiser</button>
				{:else}{headerStats}{/if}
			</p>

			{#if visibleSongs.length === 0}
				<p class="empty">
					Aucun morceau ne correspond.
					<button class="btn-link" onclick={resetFilters}>Réinitialiser les filtres</button>
				</p>
				{#if !editMode}
					<button type="button" class="btn btn-secondary" onclick={openCreateModal}><Icon name="plus" /> Nouveau morceau</button>
				{/if}
			{:else if !editMode}
				{#if choice.view === 'grid'}
					<ul class="library grid">
						<!-- Pas parmi des résultats : la case s'y lirait comme l'un d'eux. -->
						{#if !isFiltered}<LibraryAddCard label="Nouveau morceau" onclick={openCreateModal} />{/if}
						{#each visibleSongs as song (song.id)}
							{@const track = trackOf(song)}
							<LibraryCard
								href="/songs/{song.id}"
								title={song.title}
								visualKey={song.cover_version ? `song-${song.id}` : undefined}
								facts={cardFacts(song)}
								dimmed={song.status === 'abandonne'}
								tracks={track ? [track] : []}
								playLabel="Écouter {song.title}{track ? `, prise ${track.take}` : ''}"
							>
								{#snippet visual()}<SongTile {song} large />{/snippet}
								{#snippet note()}<span class="song-status {song.status}">{SONG_STATUS_LABELS[song.status] ?? song.status}</span>{/snippet}
							</LibraryCard>
						{/each}
					</ul>
				{:else}
					<div class="song-list">
						{#if !isFiltered}
							<button type="button" class="list-add-row add-song" onclick={openCreateModal}>
								<span class="list-add-slot"><Icon name="plus" /></span> Nouveau morceau
							</button>
						{/if}
						{#each visibleSongs as song (song.id)}
							<SongListRow {song} track={trackOf(song)} statusLabel={SONG_STATUS_LABELS[song.status] ?? song.status} />
						{/each}
					</div>
				{/if}
			{:else}
			<div class="table-scroll">
				<table class="data-table">
					<thead>
						<tr>
							<th>
								<button class="th-sort" onclick={() => toggleSort('title')}>
									Titre
									{#if sortIcon('title')}<Icon name={sortIcon('title')!} size="0.75rem" />{/if}
								</button>
							</th>
							<th>Compositeur</th>
							<th>Tonalité</th>
							<th>
								<button class="th-sort" onclick={() => toggleSort('status')}>
									Statut
									{#if sortIcon('status')}<Icon name={sortIcon('status')!} size="0.75rem" />{/if}
								</button>
							</th>
							<th>
								<button class="th-sort" onclick={() => toggleSort('take_count')}>
									Prises
									{#if sortIcon('take_count')}<Icon name={sortIcon('take_count')!} size="0.75rem" />{/if}
								</button>
							</th>
							<th>Actions</th>
						</tr>
					</thead>
					<tbody>
						{#each visibleSongs as song (song.id)}
							{@const isEditing = editingId === song.id}
							{@const isAbandoned = song.status === 'abandonne'}

							{#if isEditing}
								<!-- Ligne d'édition inline -->
								<tr class="editing-row">
									<td colspan="6">
										{#if editError}
											<p class="message-error">{editError}</p>
										{/if}
										<form
											method="POST"
											action="?/update"
											class="inline-edit-form"
											use:enhance={() => {
												editError = null
												return async ({ result, update }) => {
													if (result.type === 'failure') {
														editError = (result.data as { error?: string } | undefined)?.error ?? 'Erreur.'
														return
													}
													coverNotice = result.type === 'success' ? readCoverError(result.data) : null
													await update()
													editingId = null
												}
											}}
										>
											<input type="hidden" name="id" value={song.id} />
											<SongFields {song} />
											<div class="inline-actions">
												<button type="submit" class="btn btn-primary">Enregistrer</button>
												<button type="button" class="btn btn-ghost" onclick={cancelEditing}>
													Annuler
												</button>
											</div>
										</form>
									</td>
								</tr>
							{:else}
								<!-- Ligne normale -->
								<tr class:abandoned={isAbandoned}>
									<td class="title">
										<a href="/songs/{song.id}">{song.title}</a>
										{#if isPlaceholderSongTitle(song.title)}
											<span class="placeholder-tag" title="Titre provisoire, donné au classement d'une prise">à nommer</span>
										{/if}
										{#if song.release_year}<span class="year-tag">{song.release_year}</span>{/if}
									</td>
									<td data-label="Compositeur">
										{song.composer ?? '—'}
										{#if song.original_artist}
											<span class="original-artist">reprise de {song.original_artist}</span>
										{/if}
									</td>
									<td data-label="Tonalité">{song.key ?? '—'}</td>
									<td class="status-cell">
										<span class="badge badge-{song.status}">
											{SONG_STATUS_LABELS[song.status] ?? song.status}
										</span>
									</td>
									<td class="center" data-label="Prises">{song.take_count}</td>
									<td class="actions-cell">
										<!-- Programmer avant d'entretenir : on parcourt le référentiel pour
										     bâtir une setlist bien plus souvent que pour corriger une fiche.
										     Le bouton s'efface de lui-même sur un morceau abandonné. -->
										<AddToSetlistButton
											songId={song.id}
											songStatus={song.status}
											label="Setlist"
											buttonClass="btn btn-sm"
										/>
										<button class="btn btn-sm" onclick={() => startEditing(song.id)}> Modifier </button>

										{#if song.take_count === 0}
											<form
												method="POST"
												action="?/delete"
												use:enhance={({ formElement, cancel }) => {
													ask.intercept(formElement, cancel, {
														level: 'danger',
														title: 'Supprimer ce morceau ?',
														message: `« ${song.title} » sera retiré du référentiel, avec ses paroles, ses notes, sa pochette, sa feuille de répétition et sa place dans les setlists. Cette action est irréversible.`,
														confirmLabel: 'Supprimer le morceau'
													})
												}}
											>
												<input type="hidden" name="id" value={song.id} />
												<button type="submit" class="btn btn-sm btn-danger">Supprimer</button>
											</form>
										{:else}
											<button class="btn btn-sm btn-danger" disabled title="Des prises existent">
												Supprimer
											</button>
										{/if}
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
			{/if}
		{/if}

		{#if form?.action === 'delete' && form.error}
			<p class="message-error">{form.error}</p>
		{/if}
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
</main>

<!-- Modale d'ajout -->
{#if showCreateModal}
	<Modal title="Ajouter un morceau" onClose={() => (showCreateModal = false)}>
		<form
			method="POST"
			action="?/create"
			use:enhance={() => {
				createError = null
				return async ({ result, update }) => {
					// En cas d'échec, on garde la saisie de l'utilisateur dans la modale
					if (result.type === 'failure') {
						createError = (result.data as { error?: string } | undefined)?.error ?? 'Erreur.'
						return
					}
					coverNotice = result.type === 'success' ? readCoverError(result.data) : null
					await update()
					showCreateModal = false
					createSuccess = true
				}
			}}
		>
			<div class="modal-body">
				{#if createError}
					<p class="message-error">{createError}</p>
				{/if}
				<SongFields />
			</div>
			<div class="modal-footer">
				<button type="button" class="btn btn-ghost" onclick={() => (showCreateModal = false)}>
					Annuler
				</button>
				<button type="submit" class="btn btn-primary">Ajouter</button>
			</div>
		</form>
	</Modal>
{/if}

<style>
	/* Calée sur les lignes de morceaux (`TrackRow`) : même retrait, même taille que le disque. */
	.add-song { gap: .75rem; margin: 0 0 2px; padding: .4rem .3rem; }
	.add-song .list-add-slot { width: 48px; height: 48px; }

	.sort { display: flex; align-items: center; gap: .2rem; }
	.sort select { width: auto; min-height: 42px; padding-block: .25rem; font-size: var(--text-sm); }
	/* Au téléphone, « Modifier » se réduit à son crayon : le titre et les actions tiennent sur une ligne. */
	@media (max-width: 640px) { .edit:not([aria-pressed=true]) span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
	.result-count { margin: 0 0 .75rem; font-size: var(--text-sm); }

	.placeholder-tag {
		margin-left: 0.35rem;
		padding: 0.05rem 0.4rem;
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-pill);
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		white-space: nowrap;
	}

	.th-sort {
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}

	.th-sort:hover { text-decoration: underline; }

	section {
		margin-bottom: 3rem;
	}

	.message-success { margin: 0 0 1.5rem; }

	td.center { text-align: center; }
	td.title { font-weight: 600; }
	td.title a { color: inherit; text-decoration: none; }
	td.title a:hover { text-decoration: underline; }

	.year-tag {
		margin-left: 0.35rem;
		font-size: var(--text-2xs);
		font-weight: 400;
		color: var(--color-text-muted);
	}

	.original-artist {
		display: block;
		font-size: var(--text-xs);
		font-weight: 400;
		color: var(--color-text-muted);
		font-style: italic;
	}

	tr.abandoned td { opacity: 0.5; }

	.editing-row td {
		background: var(--color-bg-subtle);
		padding: 1rem 0.75rem;
	}

	.inline-edit-form :global(.fields-create) { margin-bottom: 0.5rem; }

	.inline-actions { display: flex; gap: 0.5rem; }

	.actions-cell {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.actions-cell form { margin: 0; }

	.empty { font-size: var(--text-sm); }
	.message-error { margin: 0 0 0.5rem; }

	/* ─── Responsive ───────────────────── */
	@media (max-width: 640px) {
		/* La table devient une pile de cartes */
		td.title,
		td.status-cell,
		td.actions-cell,
		.editing-row td {
			flex: 1 1 100%;
		}

		td.title { font-size: var(--text-base); }
		td.center { text-align: left; }

		.actions-cell { margin-top: 0.35rem; }
		.actions-cell > * { flex: 1; }
		.actions-cell .btn { width: 100%; }
		/* Le bouton de setlist vient d'un composant : le scope du parent ne l'atteint
		   qu'en le nommant, sinon il resterait seul à sa largeur naturelle. */
		.actions-cell :global(.setlist-add-button) { flex: 1; width: 100%; }

		.editing-row td { padding: 0.75rem; }
		.inline-actions .btn { flex: 1; }
	}
</style>
