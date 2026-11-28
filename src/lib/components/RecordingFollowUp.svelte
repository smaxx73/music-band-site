<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import {
		recordingHref,
		sessionContextLabel,
		sessionHref,
		siblingDateLabel,
		songHref,
		type RecordingContext
	} from '$lib/recording-origin'

	// Sous les commentaires, là où l'écoute se termine : revenir à la page d'où l'on
	// vient, ou enchaîner sur la prise suivante du même contexte.
	let {
		context,
		onBack
	}: {
		context: RecordingContext
		onBack: (event: MouseEvent) => void
	} = $props()

	const fromSong = $derived(context.origin === 'song')
	const next = $derived(context.next)
	const nextTitle = $derived(
		next ? (fromSong ? `Prise ${next.take}` : `${next.song_title} — Prise ${next.take}`) : ''
	)
	const nextDetail = $derived(next && fromSong ? `Session du ${siblingDateLabel(next)}` : null)
</script>

<section class="follow-up" aria-labelledby="follow-up-title">
	<h2 id="follow-up-title" class="follow-up-title">{fromSong ? 'Dans ce morceau' : 'Dans cette session'}</h2>
	<div class="follow-up-cards">
		<a class="follow-card" href={fromSong ? songHref(context) : sessionHref(context)} onclick={onBack}>
			<Icon name="chevron-left" size="1.1rem" class="follow-chevron" />
			<span class="follow-visual">
				{#if fromSong}
					<SongCover songId={context.song.id} title={context.song.title} size={36} coverVersion={context.song.cover_version} />
				{:else}
					<SessionCover date={context.session.date} type={context.session.type} />
				{/if}
			</span>
			<span class="follow-text">
				<span class="follow-kicker">{fromSong ? 'Retour au morceau' : 'Retour à la session'}</span>
				<span class="follow-name">{fromSong ? context.song.title : sessionContextLabel(context.session)}</span>
			</span>
		</a>

		{#if next}
			<a class="follow-card next" href={recordingHref(next.id, context.origin)}>
				<span class="follow-text">
					<span class="follow-kicker">{nextDetail ? `Prise suivante · ${nextDetail}` : 'Prise suivante'}</span>
					<span class="follow-name">{nextTitle}</span>
				</span>
				<span class="follow-visual">
					{#if fromSong}
						<SessionCover date={next.session_date} type={next.session_type} />
					{:else}
						<SongCover songId={next.song_id} title={next.song_title} size={36} coverVersion={next.song_cover_version} />
					{/if}
				</span>
				<Icon name="chevron-right" size="1.1rem" class="follow-chevron" />
			</a>
		{/if}
	</div>
</section>

<style>
	.follow-up {
		margin-top: var(--space-8);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.follow-up-title {
		margin: 0;
		font-size: var(--text-2xs);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-secondary);
	}

	.follow-up-cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
	}

	.follow-card {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 3.5rem;
		padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-xl);
		background: var(--color-bg);
		color: var(--color-text);
		text-decoration: none;
	}

	.follow-card:hover {
		background: var(--color-bg-subtle);
		border-color: var(--color-border-input);
	}

	.follow-card.next {
		justify-content: flex-end;
		text-align: right;
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
	}

	.follow-card :global(.follow-chevron) {
		flex: none;
		color: var(--color-accent-dark);
	}

	.follow-visual {
		width: 36px;
		height: 36px;
		flex: none;
		display: flex;
		border-radius: var(--radius-lg);
		overflow: hidden;
	}

	.follow-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.follow-kicker {
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.follow-name {
		font-size: var(--text-sm);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Au téléphone, l'une sous l'autre, et la suivante d'abord : enchaîner est le geste
	   le plus fréquent en fin d'écoute. */
	@media (max-width: 640px) {
		.follow-up-cards {
			grid-template-columns: minmax(0, 1fr);
		}

		.follow-card.next {
			order: -1;
		}
	}
</style>
