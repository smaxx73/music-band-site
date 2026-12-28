<script lang="ts">
	import type { PageData } from './$types'
	import { onMount, tick } from 'svelte'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { page } from '$app/state'
	import { formatDateTimeFull } from '$lib/date'
	import MediaPlayer from '$lib/components/MediaPlayer.svelte'
	import CommentsPanel from '$lib/components/CommentsPanel.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import YouTubeEmbed from '$lib/components/YouTubeEmbed.svelte'
	import PostReactions from '$lib/components/PostReactions.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PersonalSleeve from '$lib/components/PersonalSleeve.svelte'
	import SleeveBanner from '$lib/components/SleeveBanner.svelte'
	import SongSleeve from '$lib/components/SongSleeve.svelte'
	import SuggestionNote from '$lib/components/SuggestionNote.svelte'
	import type { MentionMember } from '$lib/components/MentionTextarea.svelte'
	import { parseTimecode, youtubeThumbnailUrl } from '$lib/youtube'
	import {
		canDeleteGroupContent,
		canEditPost,
		personalAudioUrl,
		postPlayable,
		postKindLabel,
		postTitle,
		type CommentWithReactions,
		type PostView,
		type ReactionSummary
	} from '$lib/types'

	let { data }: { data: PageData } = $props()

	const post = $derived(data.post as unknown as PostView)
	let comments = $derived(data.comments as unknown as CommentWithReactions[])
	const groupMembers = $derived(data.groupMembers as unknown as MentionMember[])
	const title = $derived(postTitle(post))
	const kindLabel = $derived(postKindLabel(post))
	const playable = $derived(postPlayable(post))
	// Une suggestion porte sa vidéo comme une citation : pas de lecteur à ancrer, une vignette.
	const isSuggestion = $derived(post.type === 'song_suggestion')
	/** Le morceau du référentiel, une fois la suggestion ajoutée ou si son titre y est déjà. */
	const suggestedSongId = $derived(isSuggestion ? (post.song_id ?? data.existingSongId ?? null) : null)
	const suggestionKicker = $derived(['Suggestion de morceau', post.song_artist].filter(Boolean).join(' · '))
	const suggestionByline = $derived(`Proposé par ${post.author} le ${formatDateTimeFull(post.created_at)}${post.edited_at ? ' (modifié)' : ''}`)

	const canEdit = $derived(canEditPost(data.user, post.author_user_id))
	const canDelete = $derived(canDeleteGroupContent(data.user, data.user?.current_group_id, post.author_user_id))

	// ─── Lecteur et commentaires ───────────────────────────────────────────
	type PlayerState = { currentTime: number; duration: number; isPlaying: boolean; ready: boolean }
	let playerState = $state<PlayerState>({ currentTime: 0, duration: 0, isPlaying: false, ready: false })
	let seekToken = $state(0)
	let seekRequest = $state<{ seconds: number; token: number } | null>(null)
	let highlightToken = $state(0)
	let highlightRequest = $state<{ id: number; token: number } | null>(null)

	function seekTo(seconds: number) {
		seekToken += 1
		seekRequest = { seconds, token: seekToken }
	}

	function formatTime(s: number) {
		const m = Math.floor(s / 60)
		return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
	}

	// Repère du commentaire en cours d'écriture, montré sur le lecteur avant l'envoi.
	let draftAnchor = $state<number | null>(null)

	const markers = $derived([
		...comments
			.filter((c) => c.timestamp_s !== null && c.timestamp_s !== undefined)
			.map((c) => ({ id: c.id, time: c.timestamp_s as number, label: `${formatTime(c.timestamp_s as number)} — ${c.author}` })),
		...(draftAnchor !== null
			? [{ id: 'draft', time: draftAnchor, label: `Ton commentaire, à ${formatTime(draftAnchor)}`, draft: true }]
			: [])
	])

	// Mêmes adresses que la page d'une prise : `?t=` pour le passage, `#comment-<id>`.
	onMount(() => {
		const t = parseTimecode(page.url.searchParams.get('t'))
		if (t !== null && playable) seekTo(t)
	})

	// L'ancre à chaque navigation : une notification cliquée sur la page déjà ouverte.
	afterNavigate(() => {
		const targeted = location.hash.match(/^#comment-(\d+)$/)
		if (!targeted) return
		highlightToken += 1
		highlightRequest = { id: Number(targeted[1]), token: highlightToken }
	})

	// ─── Message ───────────────────────────────────────────────────────────
	let editing = $state(false)
	let messageDraft = $state('')
	let saving = $state(false)
	let actionError = $state<string | null>(null)
	let messageField = $state<HTMLTextAreaElement | null>(null)

	async function startEdit() {
		messageDraft = post.message ?? ''
		actionError = null
		editing = true
		await tick()
		messageField?.focus()
	}

	async function saveMessage() {
		saving = true
		actionError = null
		try {
			const res = await fetch(`/api/posts/${post.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: messageDraft.trim() || null })
			})
			const json = await res.json().catch(() => ({}))
			if (!res.ok) { actionError = json.error ?? `Erreur ${res.status}`; return }
			editing = false
			await invalidateAll()
		} catch {
			actionError = 'Erreur réseau.'
		} finally {
			saving = false
		}
	}

	// ─── Suggestion → référentiel ──────────────────────────────────────────
	let addingSong = $state(false)

	async function addToSongs() {
		addingSong = true
		actionError = null
		try {
			const res = await fetch(`/api/posts/${post.id}/song`, { method: 'POST' })
			const json = await res.json().catch(() => ({}))
			if (res.ok) { await invalidateAll(); return }
			// Déjà là : on y mène plutôt que d'afficher une erreur sans issue.
			if (res.status === 409 && json.song_id) { await goto(`/songs/${json.song_id}`); return }
			actionError = json.error ?? `Erreur ${res.status}`
		} catch {
			actionError = 'Erreur réseau.'
		} finally {
			addingSong = false
		}
	}

	// ─── Suppression ───────────────────────────────────────────────────────
	let confirmDeleteOpen = $state(false)
	let deleting = $state(false)

	async function deletePost() {
		deleting = true
		try {
			const res = await fetch(`/api/posts/${post.id}`, { method: 'DELETE' })
			if (!res.ok) {
				const json = await res.json().catch(() => ({}))
				actionError = json.error ?? `Erreur ${res.status}`
				return
			}
			await goto('/')
		} finally {
			deleting = false
			confirmDeleteOpen = false
		}
	}

	const deleteMessage = $derived(
		`La publication et ${comments.length > 0 ? `ses ${comments.length} commentaire${comments.length > 1 ? 's' : ''}` : 'sa discussion'} seront définitivement supprimées.` +
			(post.type === 'recording' ? ' L’enregistrement reste dans l’espace perso de son auteur.' : '')
	)
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<main class="page">
	<nav class="breadcrumb">
		<a href="/fil">Fil d'actualité</a> / <span>{kindLabel}</span>
	</nav>

	<!-- Le bandeau dit ce qui est publié, avec le visuel de son objet : la cassette d'un
	     enregistrement perso, l'image d'une vidéo, le morceau d'une suggestion. -->
	{#snippet byline()}
		<span class="byline">
			Publié par {post.author} le {formatDateTimeFull(post.created_at)}
			{#if post.edited_at}<span title={`Modifié le ${formatDateTimeFull(post.edited_at)}`}>(modifié)</span>{/if}
		</span>
	{/snippet}
	{#snippet headerActions()}
		{#if isSuggestion}
			{#if suggestedSongId !== null}
				<a class="sleeve-btn" href="/songs/{suggestedSongId}"><Icon name="music" size="0.9rem" /> Voir le morceau</a>
			{:else}
				<button type="button" class="sleeve-btn" onclick={addToSongs} disabled={addingSong}>
					<Icon name="plus" size="0.9rem" /> {addingSong ? 'Ajout…' : 'Ajouter au référentiel'}
				</button>
			{/if}
		{/if}
		{#if canEdit && !editing}
			<button type="button" class="sleeve-btn" onclick={startEdit}><Icon name="pencil" size="0.9rem" /> Modifier le message</button>
		{/if}
	{/snippet}

	{#if post.type === 'recording' && post.personal_recording_id !== null}
		<PersonalSleeve kicker="Enregistrement perso · {post.author}" {title} seed={post.personal_recording_id} label={title} meta={byline} actions={headerActions} />
	{:else if suggestedSongId !== null}
		<SongSleeve
			songId={suggestedSongId}
			kicker={suggestionKicker}
			{title}
			meta={[suggestionByline]}
			coverUrl={data.songCoverVersion ? `/api/songs/${suggestedSongId}/cover?v=${data.songCoverVersion}` : null}
			actions={headerActions}
		/>
	{:else if isSuggestion}
		<!-- Pas encore un morceau, donc pas encore de disque : un mot scotché au mur du local. -->
		<SleeveBanner kicker={suggestionKicker} {title} artShape="free" actions={headerActions}>
			{#snippet backdrop()}<div class="sleeve-halo"></div>{/snippet}
			{#snippet art()}<SuggestionNote {title} artist={post.song_artist} />{/snippet}
			{#snippet meta()}{suggestionByline}{/snippet}
		</SleeveBanner>
	{:else}
		<SleeveBanner kicker="Vidéo · {post.author}" {title} meta={byline} actions={headerActions}>
			{#snippet backdrop()}
				{#if post.youtube_video_id}<img class="video-blur" src={youtubeThumbnailUrl(post.youtube_video_id)} alt="" referrerpolicy="no-referrer" />{/if}
				<div class="video-shade"></div>
			{/snippet}
			{#snippet art()}
				{#if post.youtube_video_id}<img class="video-art" src={youtubeThumbnailUrl(post.youtube_video_id)} alt="" referrerpolicy="no-referrer" />{/if}
			{/snippet}
		</SleeveBanner>
	{/if}

	{#if editing}
		<div class="message-editor">
			<textarea
				class="form-input"
				rows="3"
				maxlength="2000"
				bind:value={messageDraft}
				bind:this={messageField}
				disabled={saving}
				placeholder="Ce que tu veux que le groupe en retienne…"
				onkeydown={(e) => {
					if (e.key === 'Escape') editing = false
					else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveMessage()
				}}
			></textarea>
			<div class="editor-actions">
				<button class="btn btn-primary btn-sm" onclick={saveMessage} disabled={saving}>{saving ? 'Sauvegarde…' : 'Valider'}</button>
				<button class="btn btn-ghost btn-sm" onclick={() => (editing = false)} disabled={saving}>Annuler</button>
			</div>
		</div>
	{:else if post.message}
		<p class="message">{post.message}</p>
	{:else if canEdit}
		<p class="message-empty"><button type="button" class="btn-link btn-link-muted" onclick={startEdit}>Ajouter un message</button></p>
	{/if}

	{#if actionError}<p class="message-error">{actionError}</p>{/if}

	{#if isSuggestion}
		<div class="suggestion">
			{#if post.youtube_video_id}
				<YouTubeEmbed videoId={post.youtube_video_id} />
			{/if}
			<p class="hint">
				{#if post.song_id !== null}Au référentiel, en proposition de travail.
				{:else if data.existingSongId}Un morceau de ce titre est déjà au référentiel.
				{:else}Ajouté au référentiel, il y entrera en « proposition de travail ».{/if}
			</p>
		</div>
	{:else if playable}
		<div class="player-card">
			<MediaPlayer
				trackId={`post-${post.id}`}
				audioSrc={post.recording_has_audio && post.personal_recording_id !== null ? personalAudioUrl(post.personal_recording_id) : null}
				peaks={data.peaks as number[]}
				duration={post.recording_duration_s ?? (data.peaksDuration as number | null)}
				videoId={post.youtube_video_id}
				shared={post.recording_has_audio && post.personal_recording_id !== null
					? { personal: true, recordingId: post.personal_recording_id, title, durationS: post.recording_duration_s, sharedBy: { author: post.author, postId: post.id } }
					: null}
				{markers}
				{seekRequest}
				onStateChange={(state) => (playerState = state)}
				onMarkerSelect={(markerId) => {
					highlightToken += 1
					highlightRequest = { id: Number(markerId), token: highlightToken }
				}}
			/>
		</div>
		{#if post.type === 'recording'}
			<!-- Écouté ici comme une prise, mais absent des sessions et des morceaux : sans ce
			     rappel, on le cherche ensuite là où il n'est pas. -->
			<p class="hint origin">
				{#if data.user?.id === post.author_user_id && post.personal_recording_id !== null}
					Ton enregistrement perso, pas encore une prise du groupe.
					<a href="/perso/{post.personal_recording_id}?classer">Le classer dans une session</a>
					— cette publication et ses commentaires partiront avec lui.
				{:else}
					Enregistrement perso de {post.author}, pas une prise du groupe : il n'apparaît ni
					dans les sessions ni dans les morceaux. Seul son auteur peut le classer dans une session.
				{/if}
			</p>
		{/if}
	{/if}

	<div class="reactions">
		<PostReactions postId={post.id} reactions={data.reactions as unknown as ReactionSummary} />
	</div>

	<div class="comments">
		<CommentsPanel
			thread={{ kind: 'post', id: post.id, anchorable: playable }}
			{comments}
			members={groupMembers}
			currentTime={playerState.currentTime}
			playerReady={playerState.ready}
			{highlightRequest}
			onSeek={seekTo}
			onDraftAnchorChange={(seconds) => (draftAnchor = seconds)}
			onCommentsChange={(updated) => { comments = updated }}
		/>
	</div>

	{#if canDelete}
		<!-- En bas de page, comme pour une prise : un geste de lecture ne doit pas tomber dessus. -->
		<section class="delete-zone">
			<button type="button" class="btn-link btn-link-muted" disabled={deleting} onclick={() => (confirmDeleteOpen = true)}>
				<Icon name="trash" size="0.85rem" /> {deleting ? 'Suppression…' : 'Supprimer la publication'}
			</button>
		</section>
	{/if}

	<ConfirmDialog
		open={confirmDeleteOpen}
		level="danger"
		title="Supprimer cette publication ?"
		message={deleteMessage}
		confirmLabel="Supprimer la publication"
		busy={deleting}
		onConfirm={deletePost}
		onCancel={() => (confirmDeleteOpen = false)}
	/>
</main>

<style>
	.byline { font-size: var(--text-sm); }
	.video-blur, .video-shade { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2; }
	.video-blur { object-fit: cover; filter: blur(28px) saturate(1.2); transform: scale(1.25); }
	.video-shade {
		z-index: -1;
		background: linear-gradient(90deg, color-mix(in srgb, var(--sleeve-bg-deep) 95%, transparent) 30%,
			color-mix(in srgb, var(--sleeve-bg-deep) 70%, transparent) 60%, color-mix(in srgb, var(--sleeve-bg-deep) 40%, transparent));
	}
	/* L'image d'une vidéo est en 4:3, bandes noires comprises : le carré la recadre au centre. */
	.video-art { display: block; width: 100%; height: 100%; object-fit: cover; transform: scale(1.35); }
	.message-empty { margin: 0.75rem 0 0; font-size: var(--text-sm); }
	.delete-zone { margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid var(--color-border-light); }

	.message {
		margin: 1rem 0 0; padding: 0.75rem 1rem; white-space: pre-line;
		background: var(--color-bg-subtle); border-left: 3px solid var(--color-accent); border-radius: var(--radius-md, 6px);
	}
	.message-editor { display: flex; flex-direction: column; gap: 0.5rem; margin-bottom: 1.25rem; }
	.message-editor textarea { resize: vertical; }
	.editor-actions { display: flex; gap: 0.5rem; }

	.player-card, .suggestion, .message-editor { margin-top: 1rem; }
	.player-card { border: 1px solid var(--color-border-light); border-radius: var(--radius-card); padding: 0.9rem; }

	.suggestion { display: flex; flex-direction: column; gap: 0.75rem; }
	.hint { font-size: var(--text-xs); color: var(--color-text-muted); }

	.origin { margin: 0.5rem 0 0; }

	.reactions { margin-top: var(--space-4); }

	.comments { margin-top: var(--space-5); padding-top: var(--space-5); border-top: 1px solid var(--color-border-light); }
</style>
