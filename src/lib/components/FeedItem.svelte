<script lang="ts">
	import { tick } from 'svelte'
	import { goto } from '$app/navigation'
	import { formatDateOnly, formatDateTimeFull, formatTimeOnly, nearDayLabel } from '$lib/date'
	import CommentsPanel from '$lib/components/CommentsPanel.svelte'
	import PostReactions from '$lib/components/PostReactions.svelte'
	import PlayAllButton from '$lib/components/PlayAllButton.svelte'
	import YouTubeEmbed from '$lib/components/YouTubeEmbed.svelte'
	import { player } from '$lib/player.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import Avatar from '$lib/components/Avatar.svelte'
	import Cassette from '$lib/components/Cassette.svelte'
	import { setlistPhotoUrl } from '$lib/session-photo'
	import ReviewDisc from '$lib/components/ReviewDisc.svelte'
	import PlaylistCover from '$lib/components/PlaylistCover.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SetlistPoster from '$lib/components/SetlistPoster.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import SuggestionNote from '$lib/components/SuggestionNote.svelte'
	import type { MentionMember } from '$lib/components/MentionTextarea.svelte'
	import { formatTimecode } from '$lib/youtube'
	import { commentParts } from '$lib/comment-content'
	import {
		formatSetlistDuration,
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
	const TITLES_SHOWN = 8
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
			case 'review': return 'a préparé votre année en musique'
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
			case 'review': return `/bilan/${item.year}`
			case 'comments': return targetPath(item.target)
		}
	})

	function sessionLabel(session: { date: string; type: string; title: string | null }) {
		const near = nearDayLabel(session.date)
		if (near) {
			const word = near.toLowerCase()
			if (session.title) return `${session.title} (${word})`
			return `${sessionTypeLabel(session.type)} ${word === 'demain' ? 'de ' : "d'"}${word}`
		}
		const date = formatDateOnly(session.date, { day: 'numeric', month: 'long', year: 'numeric' })
		return session.title ? `${session.title} (${date})` : `${sessionTypeLabel(session.type)} du ${date}`
	}

	/** Les titres d'une session ou d'un programme, à la suite : « Bahia · Mysteries · et 3 autres ». */
	function titleLine(titles: string[]) {
		const rest = titles.length - TITLES_SHOWN
		return [...titles.slice(0, TITLES_SHOWN), ...(rest > 0 ? [`et ${rest} autre${rest > 1 ? 's' : ''}`] : [])].join(' · ')
	}

	// ─── Commenter ─────────────────────────────────────────────────────────
	// La saisie se demande : ouverte sous chaque carte, elle prenait plus de place que ce
	// qu'il y avait à lire. Une fois ouverte, elle le reste, brouillon compris.
	let composing = $state(false)
	let panel = $state<ReturnType<typeof CommentsPanel> | null>(null)

	async function startComment() {
		composing = true
		await tick()
		panel?.focusComposer()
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

{#snippet commentButton()}
	{#if !composing}
		<button type="button" class="comment-button" onclick={startComment}><Icon name="comment" size="0.95rem" /> Commenter</button>
	{/if}
{/snippet}

<article class="feed-card">
	<header class="card-head">
		{#if item.kind === 'review'}<img class="brand" src="/brand/bandstash-icone.svg" alt="" width="35" height="35" />
		{:else}<Avatar userId={item.author_user_id} name={item.author} version={item.author_avatar_version} size="2.2rem" />{/if}
		<p class="head-line">
			{#if authorPage}<a class="author-link" href={authorPage}><strong>{authorLabel}</strong></a>{:else}<strong>{authorLabel}</strong>{/if}
			{action}
		</p>
		<!-- Le jour est l'intitulé du groupe de cartes (page du fil). -->
		<a class="head-time" href={href} title={formatDateTimeFull(item.at)}>{formatTimeOnly(item.at)}</a>
	</header>

	<div class="card-body">
	{#if item.kind === 'post'}
		{@const post = item.post}
		{#if post.message}<p class="message">{post.message}</p>{/if}

		{#if post.type === 'song_suggestion'}
			<div class="object">
				<!-- Un mot scotché au mur, tant qu'il n'est pas au référentiel. -->
				{#if suggestionSongId !== null}<SongCover songId={suggestionSongId} title={post.song_title ?? ''} size={64} />
				{:else}<span class="visual free"><SuggestionNote title={post.song_title ?? ''} artist={post.song_artist} /></span>{/if}
				<span class="block-text">
					<a class="block-title" href={suggestionSongId !== null ? `/songs/${suggestionSongId}` : `/posts/${post.id}`}>{post.song_title}</a>
					{#if post.song_artist}<span class="facts">{post.song_artist}</span>{/if}
				</span>
			</div>
			{#if post.youtube_video_id}<YouTubeEmbed videoId={post.youtube_video_id} />{/if}
			<div class="suggestion-actions">
				{#if suggestionSongId !== null}
					<a class="link-more" href="/songs/{suggestionSongId}">Voir le morceau <Icon name="chevron-right" size="0.9em" /></a>
				{:else}
					<button class="btn btn-secondary btn-sm" onclick={() => addToSongs(post.id)} disabled={addingSong}>
						<Icon name="plus" size="0.85rem" /> {addingSong ? 'Ajout…' : 'Ajouter au référentiel'}
					</button>
				{/if}
				{#if addError}<span class="error">{addError}</span>{/if}
			</div>
		{:else}
			{@const audioId = post.recording_has_audio ? post.personal_recording_id : null}
			<div class="object">
				{#if audioId !== null}<span class="tape"><Cassette seed={audioId} playing={player.isPersonal(audioId) && player.isPlaying} /></span>{/if}
				<span class="block-text recording-text">
					<a class="block-title" href="/posts/{post.id}">{postTitle(post)}</a>
					{#if audioId !== null && post.recording_duration_s}<span class="facts">{formatTimecode(post.recording_duration_s)}</span>{/if}
				</span>
				{#if audioId !== null}
					<PlayAllButton quiet label="Écouter {postTitle(post)}" tracks={[{ personal: true, recordingId: audioId, title: postTitle(post), durationS: post.recording_duration_s, sharedBy: { author: item.author, postId: post.id } }]} />
				{/if}
			</div>
			{#if post.youtube_video_id}<YouTubeEmbed videoId={post.youtube_video_id} />{/if}
		{/if}

		<div class="card-actions">
			<PostReactions postId={post.id} reactions={item.reactions} />
			{@render commentButton()}
		</div>
		{#if composing || item.comments.length > 0}
			<CommentsPanel bind:this={panel} thread={{ kind: 'post', id: post.id, anchorable: false }} comments={item.comments} {members} inline composer={composing} />
		{/if}

	{:else if item.kind === 'session'}
		{@const session = item.session}
		<a class="object object-link" href="/sessions/{session.id}">
			<span class="visual"><SessionCover date={session.date} type={session.type as SessionType} /></span>
			<span class="block-text">
				<span class="block-title">{session.title ?? sessionLabel(session)}</span>
				<span class="facts">{[
					session.title ? sessionTypeLabel(session.type) : null,
					session.location,
					session.recording_count > 0 ? `${session.recording_count} prise${session.recording_count > 1 ? 's' : ''}` : null
				].filter(Boolean).join(' · ')}</span>
				{#if session.song_titles.length > 0}<span class="titles">{titleLine(session.song_titles)}</span>{/if}
			</span>
		</a>

	{:else if item.kind === 'recordings'}
		<p class="context">dans <a href="/sessions/{item.session.id}">{sessionLabel(item.session)}</a></p>
		<ul class="takes">
			{#each item.recordings.slice(0, RECORDINGS_SHOWN) as rec (rec.id)}
				<li class="take">
					<SongCover songId={rec.song_id} title={rec.song_title} size={44} coverVersion={rec.cover_version} />
					<div class="take-text">
						<a class="take-song" href="/recording/{rec.id}">
							{#if rec.has_video}<Icon name="video" size="0.85rem" label="Vidéo" />{/if}
							{rec.song_title}
						</a>
						<span class="facts">
							Prise {rec.take}{#if rec.duration_s}{' · '}{formatTimecode(rec.duration_s)}{/if}
							{#if rec.comment_count > 0}
								· <a class="muted" href="/recording/{rec.id}#commenter"><Icon name="comment" size="0.8rem" /> {rec.comment_count}</a>
							{/if}
						</span>
					</div>
					{#if rec.has_audio}
						<PlayAllButton
							quiet
							label="Écouter {rec.song_title}, prise {rec.take}"
							tracks={[{ recordingId: rec.id, songId: rec.song_id, songTitle: rec.song_title, take: rec.take, sessionDate: item.session.date, durationS: rec.duration_s, coverVersion: rec.cover_version }]}
						/>
					{:else}
						<a class="btn btn-ghost btn-sm" href="/recording/{rec.id}"><Icon name="video" /> Voir</a>
					{/if}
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
		<a class="object object-link" href="/setlists/{setlist.id}">
			<span class="visual poster">
				<SetlistPoster id={setlist.id} name={setlist.name} groupName={null} songTitles={[]}
					photoUrl={setlist.photo_version !== null ? setlistPhotoUrl(setlist.id, setlist.photo_version, 'thumb') : null} />
			</span>
			<span class="block-text">
				<span class="block-title">{setlist.name}</span>
				<span class="facts">
					{setlist.song_count} morceau{setlist.song_count > 1 ? 'x' : ''}
					{#if setlist.song_count > 0}{' · '}{formatSetlistDuration({ total_s: setlist.total_duration_s, missing: setlist.missing_duration_count })}{/if}
				</span>
				{#if setlist.song_titles.length > 0}<span class="titles">{titleLine(setlist.song_titles)}</span>{/if}
			</span>
		</a>
		{#if setlist.description}<p class="message">{setlist.description}</p>{/if}
		{#if !composing}<div class="card-actions">{@render commentButton()}</div>{/if}
		{#if composing || item.comments.length > 0}
			<CommentsPanel bind:this={panel} thread={{ kind: 'setlist', id: setlist.id }} comments={item.comments} {members} inline composer={composing} />
		{/if}

	{:else if item.kind === 'playlist'}
		{@const playlist = item.playlist}
		<a class="object object-link" href="/playlists/{playlist.id}">
			<span class="visual free" data-visual="playlist-{playlist.id}"><PlaylistCover songs={playlist.covers} /></span>
			<span class="block-text">
				<span class="block-title">{playlist.name}</span>
				<span class="facts">{playlist.item_count} prise{playlist.item_count > 1 ? 's' : ''}</span>
			</span>
		</a>
		{#if playlist.description}<p class="message">{playlist.description}</p>{/if}

	{:else if item.kind === 'review'}
		<a class="review" href="/bilan/{item.year}">
			<span class="review-text">
				<strong>{item.year}</strong>
				<span>Tes dates, tes morceaux, tes concerts : chacun ouvre le sien.</span>
				<span class="review-go">Voir mon bilan <Icon name="chevron-right" size="0.9em" /></span>
			</span>
			<span class="review-disc" aria-hidden="true"><ReviewDisc label={String(item.year)} colors={['#FFCC87', '#FE8251', '#2A1830']} rings={8} /></span>
		</a>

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
							<a class="quote-time" href={commentHref(target, comment)}><Icon name="clock" size="0.75rem" /> {formatTimecode(comment.timestamp_s)}</a>
						{/if}
						<a class="quote-at muted" href={commentHref(target, comment)} title={formatDateTimeFull(comment.at)}>{formatTimeOnly(comment.at)}</a>
					</p>
					<p class="message">{#each commentParts(comment.content) as part}{#if part.kind === 'mention'}<span class="mention">{part.text}</span>{:else if part.kind === 'link'}<a href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>{:else}{part.text}{/if}{/each}</p>
				</li>
			{/each}
		</ul>
		<a class="link-more" href="{targetPath(target)}#commenter">Répondre <Icon name="chevron-right" size="0.9em" /></a>
	{/if}
	</div>
</article>

<style>
	/* Ni cadre ni fond : un filet sépare deux nouvelles, et l'objet dont on parle ressort. */
	.feed-card { padding: var(--space-5) 0; border-bottom: 1px solid var(--color-border-light); }

	.card-head { display: flex; align-items: center; gap: 0.75rem; }
	.head-line { flex: 1; min-width: 0; margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); overflow-wrap: anywhere; }
	.head-line strong { color: var(--color-text); }
	.brand { flex: none; object-fit: contain; }
	/* L'affiche du bilan : le disque sort du cadre, comme à son ouverture. */
	.review { position: relative; display: block; overflow: hidden; padding: 1.1rem 9.5rem 1.2rem 1.25rem; border-radius: var(--radius-card); background: var(--sleeve-bg); color: var(--sleeve-text); text-decoration: none; }
	.review-text { display: grid; gap: .5rem; justify-items: start; }
	.review strong { font-size: 3.5rem; font-weight: 800; line-height: 1; letter-spacing: -.04em; }
	.review-go { display: inline-flex; align-items: center; gap: .3rem; min-height: 34px; padding: 0 .9rem; border-radius: 999px; background: var(--sleeve-action); color: var(--sleeve-action-text); font-weight: 700; }
	.review:hover .review-go { text-decoration: underline; }
	.review:focus-visible { outline-offset: 2px; }
	.review-disc { position: absolute; top: 50%; right: -3.2rem; width: 12rem; height: 12rem; transform: translateY(-50%); }
	.review-disc :global(*) { animation: none !important; }
	@media (max-width: 480px) { .review { padding-right: 6.5rem; } .review-disc { right: -5.6rem; } }
	.author-link { color: inherit; text-decoration: none; }
	.author-link:hover { text-decoration: underline; }
	.head-time { flex-shrink: 0; font-size: var(--text-xs); color: var(--color-text-muted); font-variant-numeric: tabular-nums; text-decoration: none; }
	.head-time:hover { text-decoration: underline; }

	/* Aligné sur le nom, sous la photo : l'œil descend les auteurs d'un côté, le contenu de l'autre. */
	.card-body { display: flex; flex-direction: column; gap: var(--space-3); margin: var(--space-2) 0 0 calc(2.2rem + 0.75rem); }

	.message { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
	.recording-text { flex: 1; }

	/* L'objet, reconnu à son visuel : le même que sur sa page et dans sa bibliothèque. */
	.object { display: flex; align-items: center; gap: 1rem; min-width: 0; color: inherit; text-decoration: none; }
	.visual { display: block; flex-shrink: 0; width: 64px; height: 64px; border-radius: var(--radius-lg); overflow: hidden; }
	.visual.free { border-radius: 0; overflow: visible; }
	.visual.poster { width: 60px; height: 80px; }
	.tape { flex-shrink: 0; width: 88px; }
	.block-text { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; }
	.block-title { font-size: var(--text-lg); font-weight: 650; line-height: 1.25; color: inherit; text-decoration: none; overflow-wrap: anywhere; }
	.facts { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.titles { font-size: var(--text-sm); color: var(--color-text-muted); }
	.object-link:focus-visible { border-radius: var(--radius-lg); }

	.suggestion-actions, .card-actions { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 0.5rem 0.75rem; }
	/* Au gabarit des pouces voisins (PostReactions), sans cadre : écrire vient après réagir. */
	.comment-button {
		display: inline-flex; align-items: center; gap: 0.35rem; min-height: 2.125rem; padding: 0;
		border: 0; background: none; font: inherit; font-size: var(--text-sm); font-weight: 600; color: var(--color-text-secondary); cursor: pointer;
	}

	.context { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }

	.takes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.take { display: flex; align-items: center; gap: 0.75rem; padding: 0.35rem 0; }
	.take-text { display: flex; flex: 1; flex-direction: column; min-width: 0; }
	.take-song {
		display: inline-flex; align-items: center; gap: 0.3rem;
		font-weight: 600; color: inherit; text-decoration: none; overflow-wrap: anywhere;
	}

	/* Une citation, pas la discussion : un filet, sans plateau ni cartes. */
	.quotes {
		list-style: none; margin: 0; padding: 0 0 0 var(--space-4); display: flex; flex-direction: column; gap: var(--space-3);
		border-left: 3px solid var(--color-border-light);
	}
	.quote-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.2rem 0.5rem; margin: 0 0 0.1rem; font-size: var(--text-xs); }
	.quote-time {
		display: inline-flex; align-items: center; gap: 0.2rem; font-weight: 600; font-variant-numeric: tabular-nums;
		color: var(--color-accent-dark); text-decoration: none;
	}
	.quote-at { text-decoration: none; }
	.quote-time:hover, .quote-at:hover { text-decoration: underline; }
	.mention { color: var(--color-accent-dark); font-weight: 700; }

	.link-more { align-self: flex-start; font-size: var(--text-sm); }
	.muted { color: var(--color-text-muted); }
	.error { font-size: var(--text-xs); color: var(--color-error); }

	@media (hover: hover) {
		.object-link:hover .block-title, a.block-title:hover, .take-song:hover, .comment-button:hover { color: var(--color-accent-dark); }
	}

	/* Au téléphone, la largeur va au contenu. */
	@media (max-width: 640px) {
		.feed-card { padding: var(--space-4) 0; }
		.card-body { margin-left: 0; margin-top: var(--space-3); }
	}
</style>
