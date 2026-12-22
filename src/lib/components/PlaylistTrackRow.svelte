<script lang="ts">
	import TakeLabel from '$lib/components/TakeLabel.svelte'
	import { formatDateOnly } from '$lib/date'
	import { qualityClass } from '$lib/quality'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import SongWave from '$lib/components/SongWave.svelte'
	import TrackLead from '$lib/components/TrackLead.svelte'
	import TrackRow from '$lib/components/TrackRow.svelte'

	type Item = import('$lib/completeness').TakeInfo & {
		recording_id: number
		take: number
		duration_s: number | null
		recording_status: string | null
		note: string | null
		song_id: number
		song_title: string
		cover_version: number | null
		session_date: string
		session_location: string | null
	}

	// Une piste de playlist, en lecture : titrée par son morceau, comme une prise en vue
	// morceau l'est par sa session. Réordonner et retirer, c'est le mode édition de la
	// page (`PlaylistQueue`).
	let {
		item,
		position,
		track,
		following
	}: {
		item: Item
		position: number
		track: RecordingTrack
		/** La playlist à partir de cette piste : son ▶ l'enchaîne jusqu'au bout. */
		following: RecordingTrack[]
	} = $props()

	const current = $derived(player.isCurrent(track))

	function formatDuration(s: number | null) {
		if (!s) return '—'
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
	}
</script>

{#snippet lead()}
	<span class="lead">
		<TrackLead number={position} {current} playing={current && player.isPlaying} />
		<SongCover songId={item.song_id} title={item.song_title} size={44} coverVersion={item.cover_version} />
	</span>
{/snippet}

{#snippet title()}<a class="row-link" href="/songs/{item.song_id}">{item.song_title}</a>{/snippet}

<!-- « Prise n » mène au lecteur complet, comme en vue morceau : le titre, lui, est
     le morceau. -->
{#snippet meta()}
	<a class="row-link" href="/recording/{item.recording_id}">Prise {item.take}</a> · {formatDateOnly(item.session_date, { day: 'numeric', month: 'short', year: 'numeric' })}
	{#if item.session_location} · {item.session_location}{/if}
{/snippet}

{#snippet wave()}<SongWave {track} />{/snippet}

{#snippet tags()}
	<TakeLabel take={item} />
	{#if item.recording_status}
		<span class="badge badge-quality-{qualityClass(item.recording_status)}">{item.recording_status}</span>
	{/if}
{/snippet}

{#snippet actions()}
	<a
		href="/recording/{item.recording_id}"
		class="btn btn-ghost btn-sm btn-icon full-player"
		title="Ouvrir le lecteur complet"
		aria-label="Ouvrir le lecteur complet"
	><Icon name="waveform" /></a>
	<PlayAllButton quiet tracks={following} follow={[track]} label="Écouter {item.song_title}, prise {item.take}, puis la suite" />
{/snippet}

{#snippet aside()}{formatDuration(item.duration_s)}{/snippet}

{#snippet note()}<p class="note">{item.note}</p>{/snippet}

<TrackRow {current} {lead} {title} {meta} {wave} {tags} {actions} {aside} below={item.note ? note : undefined} />

<style>
	.lead { display: flex; align-items: center; gap: .35rem; }
	/* « Prise n » y mène déjà : au téléphone, la place va au titre. */
	@media (max-width: 640px) { .full-player { display: none; } }
	.note {
		margin: 0;
		font-size: var(--text-xs);
		font-style: italic;
		color: var(--color-text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
