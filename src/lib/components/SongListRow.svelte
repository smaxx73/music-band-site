<script lang="ts">
	import SongCover from '$lib/components/SongCover.svelte'
	import AddToSetlistButton from '$lib/components/AddToSetlistButton.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import TrackRow from '$lib/components/TrackRow.svelte'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import { isPlaceholderSongTitle } from '$lib/songs'
	import { songTempoLabel, type SongTempo } from '$lib/tempo'
	import { formatDateOnly, toDateOnly } from '$lib/date'

	type Song = SongTempo & {
		id: number
		title: string
		composer: string | null
		original_artist: string | null
		release_year: number | null
		key: string | null
		status: string
		take_count: number
		last_session: string | null
		cover_version: number | null
		has_sheet?: boolean
	}

	// Un morceau du référentiel, en lecture : une pochette à la place du numéro, et le
	// nombre de prises à la place de la durée. Toute la ligne mène au morceau ; corriger
	// la fiche ou la supprimer se fait dans le mode édition de la page (le tableau).
	let { song, statusLabel, track }: {
		song: Song
		statusLabel: string
		/** Ce que lance ▶ : sa prise de référence, sinon la dernière. */
		track: RecordingTrack | null
	} = $props()

	const origin = $derived(
		[
			song.composer,
			song.original_artist ? `reprise de ${song.original_artist}` : null,
			song.release_year ? String(song.release_year) : null
		]
			.filter(Boolean)
			.join(' · ')
	)
	const shortDate = (d: string) => formatDateOnly(d, toDateOnly(d).slice(0, 4) === String(new Date().getFullYear())
		? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' })
</script>

{#snippet lead()}<SongCover songId={song.id} title={song.title} size={48} coverVersion={song.cover_version} />{/snippet}

{#snippet title()}<a class="song-link" href="/songs/{song.id}">{song.title}</a>{/snippet}

{#snippet meta()}{origin || 'Compositeur inconnu'}{/snippet}

{#snippet tags()}
	{#if isPlaceholderSongTitle(song.title)}
		<span class="placeholder-tag" title="Titre provisoire, donné au classement d'une prise">à nommer</span>
	{/if}
	{#if song.key || songTempoLabel(song)}
		<span class="facts">{[song.key, songTempoLabel(song)].filter(Boolean).join(' · ')}</span>
	{/if}
	<span class="song-status {song.status}">{statusLabel}</span>
{/snippet}

<!-- Programmer depuis la liste reste à portée : on parcourt le référentiel pour bâtir
     une setlist bien plus souvent que pour corriger une fiche. -->
{#snippet actions()}
	<!-- Seulement quand la feuille existe : le raccourci vaut aussi indication. -->
	{#if song.has_sheet}
		<a class="sheet-shortcut" href="/songs/{song.id}/partition" title="Feuille de répétition" aria-label="Feuille de répétition de {song.title}">
			<Icon name="sheet" size="1.1rem" />
		</a>
	{/if}
	<span class="above setlist">
		<AddToSetlistButton songId={song.id} songStatus={song.status} buttonClass="btn btn-ghost btn-sm row-quiet" />
	</span>
	<span class="above play">
		{#if track}<PlayAllButton quiet tracks={[track]} label="Écouter {song.title}, prise {track.take}" />{/if}
	</span>
{/snippet}

{#snippet aside()}
	<span class="takes" class:none={song.take_count === 0}>{song.take_count} prise{song.take_count > 1 ? 's' : ''}</span>
	{#if song.last_session}<span class="last" title="Dernière session où il a été joué">{shortDate(song.last_session)}</span>{/if}
{/snippet}

<TrackRow current={!!track && player.isCurrent(track)} dimmed={song.status === 'abandonne'} {lead} {title} {meta} {tags} {actions} {aside} />

<style>
	/* Le lien du titre couvre toute la ligne, qui est positionnée (`TrackRow`). */
	.song-link { color: inherit; text-decoration: none; }
	.song-link::after { content: ''; position: absolute; inset: 0; border-radius: var(--radius-lg); }
	.song-link:focus-visible { outline: none; }
	.song-link:focus-visible::after { outline: 2px solid var(--color-accent); outline-offset: -2px; }

	@media (hover: hover) and (pointer: fine) {
		.song-link:hover { color: var(--color-accent-dark); }
		.sheet-shortcut:hover { color: var(--color-accent-dark); }
	}

	.facts { font-size: var(--text-xs); font-weight: 600; color: var(--color-text-secondary); white-space: nowrap; }

	.placeholder-tag {
		padding: 0.05rem 0.4rem;
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-sm);
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	/* Largeurs tenues : statuts, ▶ et nombres s'alignent d'une ligne à l'autre. */
	@media (min-width: 641px) {
		.song-status { min-width: 9rem; }
		.takes, .last { display: block; min-width: 4.4rem; }
	}
	@media (max-width: 640px) { .last::before { content: ' · '; } }
	.none { color: var(--color-text-muted); }
	.last { font-size: var(--text-xs); color: var(--color-text-muted); }

	/* Au-dessus du lien étendu : ces commandes restent cliquables pour elles-mêmes. */
	.sheet-shortcut, .above { position: relative; z-index: 1; display: flex; align-items: center; }
	.sheet-shortcut { padding: 0.4rem; color: var(--color-text-muted); }
	/* Sans prise, la place reste : les ▶ voisins s'alignent. */
	.play { width: 44px; }

	/* Au téléphone, la place va au titre : la setlist se compose depuis la page du morceau. */
	@media (max-width: 640px) { .setlist { display: none; } }
</style>
