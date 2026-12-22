<script lang="ts">
	import { goto } from '$app/navigation'
	import { formatDateOnly, formatDateTime, formatDateTimeFull } from '$lib/date'
	import CommentsPanel from '$lib/components/CommentsPanel.svelte'
	import PostReactions from '$lib/components/PostReactions.svelte'
	import RecordingPlaybackActions from '$lib/components/RecordingPlaybackActions.svelte'
	import YouTubeEmbed from '$lib/components/YouTubeEmbed.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import Avatar from '$lib/components/Avatar.svelte'
	import Cassette from '$lib/components/Cassette.svelte'
	import { setlistPhotoUrl } from '$lib/session-photo'
	import ConcertScene from '$lib/components/ConcertScene.svelte'
	import PlaylistCover from '$lib/components/PlaylistCover.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import type { MentionMember } from '$lib/components/MentionTextarea.svelte'
	import { formatTimecode } from '$lib/youtube'
	import { commentParts } from '$lib/comment-content'
	import {
		formatSetlistDuration,
		personalAudioUrl,
		postKindLabel,
		postTitle,
		sessionTypeLabel,
		type FeedCommentTarget,
		type FeedItem,
		type SessionType
	} from '$lib/types'

	let { item, members }: { item: FeedItem; members: MentionMember[] } = $props()

	/** Au-delà, une carte de prises renvoie à la session : elle annonce, elle ne liste pas tout. */
	const RECORDINGS_SHOWN = 5
	const SONG_PILLS_SHOWN = 8
	/** Une carte de commentaires montre la fin de la discussion ; le reste se lit sur place. */
	const COMMENTS_SHOWN = 5

	// Un seul auteur, encore membre : son nom mène à sa page. Une carte de commentaires à
	// plusieurs voix n'a pas de page à elle.
	const authorPage = $derived.by(() => {
		if (item.kind === 'comments' && item.authors.length > 1) return null
		const id = item.author_user_id
		return id !== null && members.some((m) => m.id === id) ? `/members/${id}` : null
	})

	// Ce que l'auteur a fait, dit comme une phrase : c'est la ligne qu'on lit en premier.
	const action = $derived.by(() => {
		switch (item.kind) {
			case 'post': {
				if (item.post.type === 'song_suggestion') return 'suggère un morceau'
				return postKindLabel(item.post) === 'Vidéo' ? 'a partagé une vidéo' : 'a partagé un enregistrement'
			}
			case 'session': return 'a créé une session'
			case 'recordings': {
				const n = item.recordings.length
				return n === 1 ? 'a ajouté une prise' : `a ajouté ${n} prises`
			}
			case 'setlist': return 'a créé une setlist'
			case 'playlist': return 'a créé une playlist'
			case 'comments': {
				const n = item.comments.length
				const verb = item.authors.length > 1 ? 'ont commenté' : 'a commenté'
				return n > 1 && item.authors.length === 1 ? `${verb} ${n} fois` : verb
			}
		}
	})

	// « Marc », « Marc et Julie », « Marc, Julie et 2 autres » — le plus récent d'abord.
	const authorLabel = $derived.by(() => {
		if (item.kind !== 'comments') return item.author
		const [a, b, c, ...rest] = item.authors
		if (!b) return a
		if (!c) return `${a} et ${b}`
		if (rest.length === 0) return `${a}, ${b} et ${c}`
		return `${a}, ${b} et ${rest.length + 1} autres`
	})

	function targetPath(target: FeedCommentTarget) {
		switch (target.kind) {
			case 'recording': return `/recording/${target.id}`
			case 'setlist': return `/setlists/${target.id}`
			case 'post': return `/posts/${target.id}`
		}
	}

	// Sur le commentaire lui-même, au repère de la prise s'il en a un.
	function commentHref(target: FeedCommentTarget, comment: { id: number; timestamp_s: number | null }) {
		const t = comment.timestamp_s !== null ? `?t=${Math.floor(comment.timestamp_s)}` : ''
		return `${targetPath(target)}${t}#comment-${comment.id}`
	}

	const href = $derived.by(() => {
		switch (item.kind) {
			case 'post': return `/posts/${item.post.id}`
			case 'session': return `/sessions/${item.session.id}`
			case 'recordings': return `/sessions/${item.session.id}`
			case 'setlist': return `/setlists/${item.setlist.id}`
			case 'playlist': return `/playlists/${item.playlist.id}`
			case 'comments': return targetPath(item.target)
		}
	})

	function sessionLabel(session: { date: string; type: string; title: string | null }) {
		const date = formatDateOnly(session.date, { day: 'numeric', month: 'long', year: 'numeric' })
		return session.title ? `${session.title} (${date})` : `${sessionTypeLabel(session.type)} du ${date}`
	}

	// ─── Suggestion → référentiel ──────────────────────────────────────────
	// $derived inscriptible : l'ajout depuis la carte la met à jour sans recharger le fil.
	let suggestionSongId = $derived(item.kind === 'post' ? item.post.song_id : null)
	let addingSong = $state(false)
	let addError = $state<string | null>(null)

	async function addToSongs(postId: number) {
		addingSong = true
		addError = null
		try {
			const res = await fetch(`/api/posts/${postId}/song`, { method: 'POST' })
			const json = await res.json().catch(() => ({}))
			if (res.ok) { suggestionSongId = json.song_id; return }
			// Déjà là : on y mène plutôt que d'afficher une erreur sans issue.
			if (res.status === 409 && json.song_id) { await goto(`/songs/${json.song_id}`); return }
			addError = json.error ?? `Erreur ${res.status}`
		} catch {
			addError = 'Erreur réseau.'
		} finally {
			addingSong = false
		}
	}
</script>

<article class="feed-card">
	<header class="card-head">
		<Avatar userId={item.author_user_id} name={item.author} version={item.author_avatar_version} size="2.2rem" />
		<div class="head-text">
			<p class="head-line">
				{#if authorPage}<a class="author-link" href={authorPage}><strong>{authorLabel}</strong></a>{:else}<strong>{authorLabel}</strong>{/if}
				{action}
			</p>
			<a class="head-time" href={href} title={formatDateTimeFull(item.at)}>{formatDateTime(item.at)}</a>
		</div>
	</header>

	{#if item.kind === 'post'}
		{@const post = item.post}
		{#if post.message}<p class="message">{post.message}</p>{/if}

		{#if post.type === 'song_suggestion'}
			<div class="suggestion">
				<p class="suggestion-title"><Icon name="music" size="1rem" /> <strong>{post.song_title}</strong>{#if post.song_artist}<span class="muted"> — {post.song_artist}</span>{/if}</p>
				{#if post.youtube_video_id}<YouTubeEmbed videoId={post.youtube_video_id} />{/if}
				<div class="suggestion-actions">
					{#if suggestionSongId !== null}
						<a class="btn btn-secondary btn-sm" href="/songs/{suggestionSongId}"><Icon name="music" size="0.85rem" /> Voir le morceau</a>
					{:else}
						<button class="btn btn-secondary btn-sm" onclick={() => addToSongs(post.id)} disabled={addingSong}>
							<Icon name="plus" size="0.85rem" /> {addingSong ? 'Ajout…' : 'Ajouter au référentiel'}
						</button>
					{/if}
					{#if addError}<span class="error">{addError}</span>{/if}
				</div>
			</div>
		{:else}
			<div class="media-head">
				{#if post.recording_has_audio && post.personal_recording_id !== null}<span class="tape"><Cassette seed={post.personal_recording_id} /></span>{/if}
				<a class="media-title" href="/posts/{post.id}">{postTitle(post)}</a>
			</div>
			{#if post.recording_has_audio && post.personal_recording_id !== null}
				<!-- Lecteur natif, chargé au clic : un fil peut porter dix enregistrements, et une
				     waveform par carte coûterait dix fichiers avant qu'on ait choisi quoi écouter.
				     La page de la publication garde la waveform et l'ancrage des commentaires. -->
				<audio class="audio" controls preload="none" src={personalAudioUrl(post.personal_recording_id)}></audio>
			{/if}
			{#if post.youtube_video_id}<YouTubeEmbed videoId={post.youtube_video_id} />{/if}
		{/if}

		<div class="card-actions">
			<PostReactions postId={post.id} reactions={item.reactions} />
		</div>

		<div class="card-comments">
			<CommentsPanel thread={{ kind: 'post', id: post.id, anchorable: false }} comments={item.comments} {members} inline />
		</div>

	{:else if item.kind === 'session'}
		{@const session = item.session}
		<a class="block-link" href="/sessions/{session.id}">
			<span class="visual"><SessionCover date={session.date} type={session.type as SessionType} /></span>
			<span class="block-text">
				<span class="block-title">{session.title ?? sessionLabel(session)}</span>
				<span class="muted small">{session.title ? sessionTypeLabel(session.type) : ''}{session.title && session.location ? ' · ' : ''}{session.location ?? ''}</span>
			</span>
		</a>
		{#if session.song_titles.length > 0}
			<div class="pills">
				{#each session.song_titles.slice(0, SONG_PILLS_SHOWN) as title}<span class="pill">{title}</span>{/each}
				{#if session.song_titles.length > SONG_PILLS_SHOWN}<span class="pill muted">+{session.song_titles.length - SONG_PILLS_SHOWN}</span>{/if}
			</div>
		{/if}
		{#if session.recording_count > 0}
			<p class="muted small">{session.recording_count} prise{session.recording_count > 1 ? 's' : ''}</p>
		{/if}

	{:else if item.kind === 'recordings'}
		<p class="context">dans <a href="/sessions/{item.session.id}">{sessionLabel(item.session)}</a></p>
		<ul class="takes">
			{#each item.recordings.slice(0, RECORDINGS_SHOWN) as rec (rec.id)}
				<li class="take">
					<SongCover songId={rec.song_id} title={rec.song_title} size={38} coverVersion={rec.cover_version} />
					<div class="take-text">
						<a class="take-song" href="/recording/{rec.id}">
							{#if rec.has_video}<Icon name="video" size="0.85rem" label="Vidéo" />{/if}
							{rec.song_title}
						</a>
						<span class="muted small">
							Prise {rec.take}{#if rec.duration_s} · {formatTimecode(rec.duration_s)}{/if}
							{#if rec.comment_count > 0}
								· <a class="muted" href="/recording/{rec.id}#commenter"><Icon name="comment" size="0.8rem" /> {rec.comment_count}</a>
							{/if}
						</span>
					</div>
					<RecordingPlaybackActions
						recordingId={rec.id}
						songId={rec.song_id}
						songTitle={rec.song_title}
						take={rec.take}
						sessionDate={item.session.date}
						durationS={rec.duration_s}
						hasAudio={rec.has_audio}
					/>
				</li>
			{/each}
		</ul>
		{#if item.recordings.length > RECORDINGS_SHOWN}
			<a class="link-more" href="/sessions/{item.session.id}">
				Voir les {item.recordings.length - RECORDINGS_SHOWN} autres prises dans la session <Icon name="chevron-right" size="0.9em" />
			</a>
		{/if}

	{:else if item.kind === 'setlist'}
		{@const setlist = item.setlist}
		<a class="block-link" href="/setlists/{setlist.id}">
			<span class="visual">
				{#if setlist.photo_version !== null}<img src={setlistPhotoUrl(setlist.id, setlist.photo_version, 'thumb')} alt="" loading="lazy" />
				{:else}<ConcertScene seed={setlist.id} />{/if}
			</span>
			<span class="block-text">
				<span class="block-title">{setlist.name}</span>
				<span class="muted small">
					{setlist.song_count} morceau{setlist.song_count > 1 ? 'x' : ''}
					{#if setlist.song_count > 0} · {formatSetlistDuration({ total_s: setlist.total_duration_s, missing: setlist.missing_duration_count })}{/if}
				</span>
			</span>
		</a>
		{#if setlist.description}<p class="message">{setlist.description}</p>{/if}
		{#if setlist.song_titles.length > 0}
			<ol class="programme">
				{#each setlist.song_titles.slice(0, SONG_PILLS_SHOWN) as title}<li>{title}</li>{/each}
			</ol>
			{#if setlist.song_titles.length > SONG_PILLS_SHOWN}
				<a class="link-more" href="/setlists/{setlist.id}">Voir tout le programme <Icon name="chevron-right" size="0.9em" /></a>
			{/if}
		{/if}

		<div class="card-comments">
			<CommentsPanel thread={{ kind: 'setlist', id: setlist.id }} comments={item.comments} {members} inline />
		</div>

	{:else if item.kind === 'playlist'}
		{@const playlist = item.playlist}
		<a class="block-link" href="/playlists/{playlist.id}">
			<span class="visual"><PlaylistCover songs={playlist.covers} /></span>
			<span class="block-text">
				<span class="block-title">{playlist.name}</span>
				<span class="muted small">{playlist.item_count} prise{playlist.item_count > 1 ? 's' : ''}</span>
			</span>
		</a>
		{#if playlist.description}<p class="message">{playlist.description}</p>{/if}

	{:else if item.kind === 'comments'}
		{@const target = item.target}
		{@const hidden = item.comments.length - COMMENTS_SHOWN}
		<p class="context">
			{#if target.kind === 'recording'}
				sur <a href="/recording/{target.id}">{target.song_title} — prise {target.take}</a>
				· <a class="muted" href="/sessions/{target.session.id}">{sessionLabel(target.session)}</a>
			{:else if target.kind === 'setlist'}
				sur la setlist <a href="/setlists/{target.id}">{target.name}</a>
			{:else}
				sur la publication <a href="/posts/{target.id}">{target.title}</a>
			{/if}
		</p>
		{#if hidden > 0}
			<a class="link-more" href={targetPath(target)}>
				{hidden} commentaire{hidden > 1 ? 's' : ''} plus ancien{hidden > 1 ? 's' : ''} ce jour-là <Icon name="chevron-right" size="0.9em" />
			</a>
		{/if}
		<!-- Une citation de la discussion, pas la discussion : réagir et répondre se font là
		     où elle vit, avec le lecteur pour les repères. -->
		<ul class="quotes">
			{#each item.comments.slice(-COMMENTS_SHOWN) as comment (comment.id)}
				<li class="quote">
					<p class="quote-head">
						{#if item.authors.length > 1}<strong>{comment.author}</strong>{/if}
						{#if comment.timestamp_s !== null}
							<a class="quote-time" href={commentHref(target, comment)}>⏱ {formatTimecode(comment.timestamp_s)}</a>
						{/if}
						<a class="quote-at muted" href={commentHref(target, comment)} title={formatDateTimeFull(comment.at)}>{formatDateTime(comment.at)}</a>
					</p>
					<p class="message">{#each commentParts(comment.content) as part}{#if part.kind === 'mention'}<span class="mention">{part.text}</span>{:else if part.kind === 'link'}<a href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>{:else}{part.text}{/if}{/each}</p>
				</li>
			{/each}
		</ul>
		<a class="link-more" href="{targetPath(target)}#commenter">Répondre <Icon name="chevron-right" size="0.9em" /></a>
	{/if}
</article>

<style>
	.feed-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--color-bg);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
	}

	.card-head { display: flex; align-items: center; gap: 0.65rem; }

	.head-text { min-width: 0; }
	.author-link { color: inherit; text-decoration: none; }
	.author-link:hover { text-decoration: underline; }
	.head-line { margin: 0; font-size: var(--text-sm); overflow-wrap: anywhere; }
	.head-time { font-size: var(--text-xs); color: var(--color-text-muted); text-decoration: none; }
	.head-time:hover { text-decoration: underline; }

	.message { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }

	.media-title { font-weight: 600; color: inherit; text-decoration: none; overflow-wrap: anywhere; }
	.media-title:hover { color: var(--color-accent-dark); }
	.audio { width: 100%; }

	.suggestion {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--color-bg-subtle);
		border-radius: var(--radius-md);
	}
	.suggestion-title { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; margin: 0; }
	.suggestion-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; }

	.card-actions { padding-top: var(--space-2); border-top: 1px solid var(--color-border-light); }

	.block-link {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		padding: 0.6rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-xl);
		color: inherit;
		text-decoration: none;
	}
	.block-link:hover { border-color: var(--color-accent); background: var(--color-paper); }
	/* Le visuel de l'objet, celui de sa page : on le reconnaît avant de lire. */
	.visual { flex-shrink: 0; width: 56px; height: 56px; border-radius: var(--radius-lg); overflow: hidden; }
	.visual > img { display: block; width: 100%; height: 100%; object-fit: cover; }
	.visual > :global(svg) { display: block; width: 100%; height: 100%; }
	.block-text { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; }
	.block-title { font-weight: 600; overflow-wrap: anywhere; }
	.media-head { display: flex; align-items: center; gap: 0.75rem; }
	.tape { flex-shrink: 0; width: 64px; }

	.pills { display: flex; flex-wrap: wrap; gap: 0.3rem; }
	.pill {
		padding: 0.1rem 0.55rem;
		border-radius: var(--radius-pill);
		background: var(--color-bg-subtle);
		font-size: var(--text-xs);
	}

	.context { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }

	.takes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.take {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.45rem 0;
		border-top: 1px solid var(--color-border-light);
	}
	.take:first-child { border-top: none; }
	.take-text { display: flex; flex: 1; flex-direction: column; min-width: 0; }
	.take-song {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 600;
		color: inherit;
		text-decoration: none;
		overflow-wrap: anywhere;
	}
	.take-song:hover { color: var(--color-accent-dark); }

	.programme { margin: 0; padding-left: 1.4rem; font-size: var(--text-sm); }

	/* Même plateau que les listes de commentaires ailleurs : creusé, cartes claires. */
	.quotes {
		list-style: none;
		margin: 0;
		padding: var(--space-2);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		background: var(--color-bg-subtle);
		border-radius: var(--radius-md);
	}
	.quote {
		padding: var(--space-2) var(--space-3);
		background: var(--color-bg);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-md);
	}
	.quote-head {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.2rem 0.5rem;
		margin: 0 0 0.15rem;
		font-size: var(--text-xs);
	}
	.quote-time {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--color-accent-dark);
		text-decoration: none;
	}
	.quote-at { text-decoration: none; }
	.quote-time:hover, .quote-at:hover { text-decoration: underline; }
	.quote .message { font-size: var(--text-sm); }
	.mention { color: var(--color-accent-dark); font-weight: 700; }

	.link-more { font-size: var(--text-sm); }

	.muted { color: var(--color-text-muted); }
	.small { font-size: var(--text-xs); margin: 0; }
	.error { font-size: var(--text-xs); color: var(--color-error); }

	@media (max-width: 640px) {
		.feed-card { padding: var(--space-3); }
	}
</style>
