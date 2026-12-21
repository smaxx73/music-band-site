<script lang="ts">
	import type { PageData } from './$types'
	import { formatDateOnly, formatDateTime, nearDayLabel } from '$lib/date'
	import { formatTimecode } from '$lib/youtube'
	import { sessionTypeLabel } from '$lib/types'
	import Icon from '$lib/components/Icon.svelte'
	import MemberSleeve from '$lib/components/MemberSleeve.svelte'
	import PageTabs from '$lib/components/PageTabs.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import SongWave from '$lib/components/SongWave.svelte'
	import TrackRow from '$lib/components/TrackRow.svelte'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import type { MemberRecording } from '$lib/server/members'
	import type { SessionType } from '$lib/types'
	import { afterNavigate } from '$app/navigation'

	let { data }: { data: PageData } = $props()

	const member = $derived(data.member)
	const activity = $derived(data.activity)

	const GROUP_ROLE_LABELS: Record<string, string> = { member: 'Membre', admin: 'Admin du groupe' }
	const POST_KIND_LABELS: Record<string, string> = {
		recording: 'Enregistrement',
		youtube: 'Vidéo',
		song_suggestion: 'Suggestion de morceau'
	}

	// Les chiffres qui ont quelque chose à dire : un zéro n'apprend rien sur quelqu'un.
	const stats = $derived(
		[
			[activity.counts.recordings, 'prise déposée', 'prises déposées'],
			[activity.counts.comments, 'commentaire', 'commentaires'],
			[activity.participations.length, 'participation', 'participations'],
			[activity.counts.sessions, 'session créée', 'sessions créées'],
			[activity.counts.posts, 'publication', 'publications']
		]
			.filter(([n]) => (n as number) > 0)
			.map(([n, one, many]) => `${n} ${(n as number) > 1 ? many : one}`)
	)

	// Une rubrique vide n'apprend rien : seules celles qui ont un contenu ont leur onglet.
	const tabs = $derived([
		{ name: 'Prises' as const, count: activity.counts.recordings, shown: activity.recordings.length },
		{ name: 'Sessions' as const, count: activity.participations.length, shown: activity.participations.length },
		{ name: 'Commentaires' as const, count: activity.counts.comments, shown: activity.comments.length },
		{ name: 'Publications' as const, count: activity.counts.posts, shown: activity.posts.length },
		{ name: 'Absences' as const, count: activity.unavailabilities.length, shown: activity.unavailabilities.length }
	].filter((t) => t.shown > 0))
	type Tab = (typeof tabs)[number]['name']
	let chosen = $state<Tab | null>(null)
	const tab = $derived<Tab | null>(tabs.some((t) => t.name === chosen) ? chosen : (tabs[0]?.name ?? null))
	let shownId: number | undefined
	afterNavigate(() => {
		if (shownId !== member.id) chosen = null
		shownId = member.id
	})

	const trackOf = (r: MemberRecording): RecordingTrack => ({
		recordingId: r.id, songId: r.song_id, songTitle: r.song_title, take: r.take,
		sessionDate: r.session_date, durationS: r.duration_s, coverVersion: r.cover_version
	})
	const tracks = $derived(activity.recordings.filter((r) => r.has_audio).map(trackOf))

	const facts = $derived([
		`@${member.nickname}`,
		GROUP_ROLE_LABELS[member.group_role] ?? member.group_role,
		member.joined_at ? `dans le groupe depuis ${formatDateOnly(member.joined_at, { month: 'long', year: 'numeric' })}` : null
	].filter(Boolean).join(' · '))

	function sessionLabel(rec: { session_date: string; session_type: string; session_title: string | null }) {
		const date = formatDateOnly(rec.session_date, { day: 'numeric', month: 'short', year: 'numeric' })
		return rec.session_title ? `${rec.session_title} (${date})` : `${sessionTypeLabel(rec.session_type)} du ${date}`
	}

	function truncate(text: string, max = 140) {
		return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
	}
</script>

<svelte:head>
	<title>{member.display_name}</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/group">{data.groupName || 'Groupe'}</a> /
		<span>{member.display_name}</span>
	</nav>

	<MemberSleeve
		userId={member.id}
		name={member.display_name}
		version={member.avatar_version}
		kicker={['Membre', data.groupName].filter(Boolean).join(' · ')}
		{facts}
		instruments={member.instruments}
	>
		{#snippet actions()}
			{#if data.isSelf}
				<a href="/profile" class="sleeve-btn"><Icon name="pencil" size="0.9rem" /> Modifier mon profil</a>
			{/if}
		{/snippet}
	</MemberSleeve>

	{#if !member.active}
		<p class="message-info inactive">Ce compte est désactivé.</p>
	{/if}
	{#if stats.length}<p class="stats">{stats.join(' · ')}</p>{/if}

	{#if tab === null}
		<p class="empty">Rien de déposé ni de commenté dans {data.groupName} pour l'instant.</p>
	{:else}
		<PageTabs label="Rubriques du membre" {tabs} bind:value={() => tab, (name) => (chosen = name)} />

		{#if tab === 'Prises'}
			{#each activity.recordings as rec (rec.id)}
				{@const track = trackOf(rec)}
				<TrackRow current={player.isCurrent(track)}>
					{#snippet lead()}<SongCover songId={rec.song_id} title={rec.song_title} size={44} coverVersion={rec.cover_version} />{/snippet}
					{#snippet title()}
						{#if rec.has_video}<Icon name="video" size="0.85rem" label="Vidéo" />{/if}
						<a class="row-link" href="/recording/{rec.id}">{rec.song_title}</a>
					{/snippet}
					{#snippet meta()}Prise {rec.take} · <a class="row-link" href="/sessions/{rec.session_id}">{sessionLabel(rec)}</a>{/snippet}
					{#snippet wave()}{#if rec.has_audio}<SongWave {track} />{/if}{/snippet}
					{#snippet tags()}
						{#if rec.comment_count > 0}<a class="comments" href="/recording/{rec.id}" title="{rec.comment_count} commentaire{rec.comment_count > 1 ? 's' : ''}"><Icon name="comment" size="0.85rem" /> {rec.comment_count}</a>{/if}
					{/snippet}
					{#snippet actions()}
						{#if rec.has_audio}<PlayAllButton quiet tracks={tracks.slice(tracks.findIndex((t) => t.recordingId === rec.id))} follow={[track]} label="Écouter {rec.song_title}, prise {rec.take}" />{/if}
					{/snippet}
					{#snippet aside()}{#if rec.duration_s}{formatTimecode(rec.duration_s)}{/if}{/snippet}
				</TrackRow>
			{/each}
			{#if activity.counts.recordings > activity.recordings.length}
				<p class="muted small">Les {activity.recordings.length} dernières sur {activity.counts.recordings}.</p>
			{/if}
		{:else if tab === 'Sessions'}
			<ul class="rows">
				{#each activity.participations as item (item.session_id)}
					<li>
						<a class="session" href="/sessions/{item.session_id}">
							<span class="cover"><SessionCover date={item.session_date} type={item.session_type as SessionType} /></span>
							<span class="entry-text">
								<strong>{item.session_title ?? formatDateOnly(item.session_date, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
								<span class="muted small">{sessionTypeLabel(item.session_type)}{#if item.session_title}{' · '}{formatDateOnly(item.session_date, { day: 'numeric', month: 'long', year: 'numeric' })}{/if}</span>
							</span>
							<Icon name="chevron-right" size="1rem" />
						</a>
					</li>
				{/each}
			</ul>
		{:else if tab === 'Commentaires'}
			<ul class="rows">
				{#each activity.comments as c (c.id)}
					<li>
						<a class="entry" href={c.href}>
							<span class="entry-head">
								<span class="entry-title">{c.target_label}</span>
								<span class="muted small">{formatDateTime(c.created_at)}</span>
							</span>
							<span class="entry-body">{truncate(c.content)}</span>
						</a>
					</li>
				{/each}
			</ul>
			{#if activity.counts.comments > activity.comments.length}
				<p class="muted small">Les {activity.comments.length} derniers sur {activity.counts.comments}.</p>
			{/if}
		{:else if tab === 'Publications'}
			<ul class="rows">
				{#each activity.posts as p (p.id)}
					<li>
						<a class="entry" href="/posts/{p.id}">
							<span class="entry-head">
								<span class="entry-title">{p.title}</span>
								<span class="muted small">{POST_KIND_LABELS[p.type] ?? ''} · {formatDateTime(p.created_at)}</span>
							</span>
							{#if p.message}<span class="entry-body">{truncate(p.message)}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<ul class="rows">
				{#each activity.unavailabilities as u}
					<li>
						<a class="entry" href="/agenda?date={u.date}">
							<span class="entry-head">
								<span class="entry-title">
									{nearDayLabel(u.date) ?? formatDateOnly(u.date, { weekday: 'long', day: 'numeric', month: 'long' })}
								</span>
								{#if u.busy}<span class="muted small">Pris ce jour-là</span>
								{:else if u.title}<span class="muted small">{u.title}</span>{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</main>

<style>
	.stats { margin: 1rem 0 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.inactive { margin: 1rem 0 0; }
	.empty { margin-top: 1.5rem; }
	.muted { color: var(--color-text-muted); }
	.small { font-size: var(--text-xs); }

	.comments { display: inline-flex; align-items: center; gap: .3rem; font-size: var(--text-xs); color: var(--color-text-secondary); text-decoration: none; }
	.comments:hover { color: var(--color-accent-dark); }

	.rows { list-style: none; margin: 0; padding: 0; }
	.rows li { border-bottom: 1px solid var(--color-border-light); }
	.session, .entry { color: inherit; text-decoration: none; border-radius: var(--radius-sm); }
	.session:hover, .entry:hover { background: var(--color-bg-subtle); }
	.session { display: flex; align-items: center; gap: .9rem; padding: .5rem .3rem; }
	.cover { width: 46px; height: 46px; flex-shrink: 0; border-radius: var(--radius-sm); overflow: hidden; }
	.entry-text { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
	.entry-text strong::first-letter { text-transform: uppercase; }
	.entry { display: flex; flex-direction: column; gap: .15rem; padding: .7rem .3rem; }
	.entry-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem .6rem; }
	.entry-title { font-weight: 600; }
	.entry-body { font-size: var(--text-sm); color: var(--color-text-secondary); overflow-wrap: anywhere; }
</style>
