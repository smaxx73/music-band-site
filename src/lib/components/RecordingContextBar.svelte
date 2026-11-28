<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import {
		recordingHref,
		sessionContextLabel,
		sessionHref,
		siblingLabels,
		songHref,
		type RecordingContext
	} from '$lib/recording-origin'

	// En tête de la page d'une prise : le retour vers la page d'où l'on vient, l'autre
	// page (session ou morceau) en plus discret, et précédent / suivant dans ce contexte.
	// Une seule ligne, pour que le lecteur reste en haut de l'écran.
	let {
		context,
		onBack
	}: {
		context: RecordingContext
		/** Retour par l'historique quand on vient de la page d'origine (position rendue). */
		onBack: (event: MouseEvent) => void
	} = $props()

	const sessionLabel = $derived(sessionContextLabel(context.session))
	const songLabel = $derived(
		`${context.song.title} · ${context.song.take_count} prise${context.song.take_count > 1 ? 's' : ''}`
	)
	const fromSong = $derived(context.origin === 'song')
	const prev = $derived(context.prev ? { ...siblingLabels(context, context.prev, 'prev'), href: recordingHref(context.prev.id, context.origin) } : null)
	const next = $derived(context.next ? { ...siblingLabels(context, context.next, 'next'), href: recordingHref(context.next.id, context.origin) } : null)
</script>

<div class="context-bar-wrap">
	<nav class="context-bar" aria-label="Contexte de la prise">
		<a
			class="ctx-back"
			href={fromSong ? songHref(context) : sessionHref(context)}
			aria-label={fromSong ? `Retour au morceau : ${context.song.title}` : `Retour à la session : ${sessionLabel}`}
			onclick={onBack}
		>
			<Icon name="chevron-left" size="1.1rem" class="ctx-back-chevron" />
			<span class="ctx-visual">
				{#if fromSong}
					<SongCover songId={context.song.id} title={context.song.title} size={28} coverVersion={context.song.cover_version} />
				{:else}
					<SessionCover date={context.session.date} type={context.session.type} />
				{/if}
			</span>
			<span class="ctx-label">{fromSong ? context.song.title : sessionLabel}</span>
		</a>

		<!-- L'autre page de la prise : on arrive par l'une, on veut souvent passer à l'autre. -->
		<a
			class="ctx-other"
			href={fromSong ? sessionHref(context) : songHref(context)}
			title={fromSong ? `La session : ${sessionLabel}` : `Toutes les prises de ${context.song.title}`}
		>
			<span class="ctx-visual small">
				{#if fromSong}
					<SessionCover date={context.session.date} type={context.session.type} />
				{:else}
					<SongCover songId={context.song.id} title={context.song.title} size={22} coverVersion={context.song.cover_version} />
				{/if}
			</span>
			<span class="ctx-label">{fromSong ? sessionLabel : songLabel}</span>
			<Icon name="chevron-right" size="0.9rem" />
		</a>

		{#if prev || next}
			<span class="ctx-pager" role="group" aria-label={fromSong ? 'Dans le morceau' : 'Dans la session'}>
				{#if prev}
					<a class="ctx-step" href={prev.href} aria-label={prev.full} title={prev.full}>
						<Icon name="chevron-left" size="1.1rem" />
						<span class="step-label">{prev.short}{#if prev.detail}<span class="step-detail">{` · ${prev.detail}`}</span>{/if}</span>
					</a>
				{/if}
				{#if next}
					<a class="ctx-step" href={next.href} aria-label={next.full} title={next.full}>
						<span class="step-label">{next.short}{#if next.detail}<span class="step-detail">{` · ${next.detail}`}</span>{/if}</span>
						<Icon name="chevron-right" size="1.1rem" />
					</a>
				{/if}
			</span>
		{/if}
	</nav>
</div>

<style>
	/* La place se compte sur la colonne de contenu, pas sur la fenêtre : barre latérale
	   ou rail en retirent une part variable. */
	.context-bar-wrap {
		container-type: inline-size;
		margin-bottom: var(--space-4);
	}

	.context-bar {
		display: flex;
		align-items: stretch;
		min-height: 2.5rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-xl);
		background: var(--color-bg);
		overflow: hidden;
		font-size: var(--text-sm);
	}

	.context-bar a {
		display: flex;
		align-items: center;
		color: var(--color-text);
		text-decoration: none;
		white-space: nowrap;
	}

	.context-bar a:hover {
		background: var(--color-bg-subtle);
	}

	.context-bar a:focus-visible {
		outline-offset: -2px;
	}

	.ctx-back {
		gap: var(--space-2);
		padding: 0 var(--space-3) 0 0.35rem;
		min-width: 0;
		flex: 0 1 auto;
		font-weight: 600;
	}

	.ctx-back :global(.ctx-back-chevron) {
		flex: none;
		color: var(--color-accent-dark);
	}

	.ctx-visual {
		width: 28px;
		height: 28px;
		flex: none;
		display: flex;
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	.ctx-visual.small {
		width: 22px;
		height: 22px;
		border-radius: var(--radius-sm);
	}

	.ctx-label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ctx-other {
		gap: var(--space-2);
		padding: 0 var(--space-2) 0 var(--space-3);
		border-left: 1px solid var(--color-border-light);
		min-width: 0;
		flex: 0 1 auto;
	}

	.context-bar .ctx-other {
		color: var(--color-text-secondary);
	}

	.ctx-other :global(.icon) {
		flex: none;
		color: var(--color-text-muted);
	}

	.ctx-pager {
		display: flex;
		margin-left: auto;
		flex: none;
	}

	.ctx-step {
		gap: 0.15rem;
		padding: 0 var(--space-3);
		border-left: 1px solid var(--color-border-light);
	}

	.ctx-step:first-child {
		padding-left: 0.35rem;
	}

	.ctx-step:last-child {
		padding-right: 0.35rem;
	}

	.ctx-step:only-child {
		padding: 0 var(--space-3);
	}

	.step-detail {
		color: var(--color-text-secondary);
		font-size: var(--text-xs);
	}

	/* Colonne moyenne : l'autre page cède d'abord, elle reste au titre de l'en-tête
	   (le morceau) et à la ligne de métadonnées (la session). */
	@container (max-width: 600px) {
		.context-bar .ctx-other {
			display: none;
		}
	}

	/* Colonne étroite : précédent / suivant se réduisent à leur chevron, nommés pour
	   les lecteurs d'écran, en cibles tactiles de 44 px. */
	@container (max-width: 440px) {
		.context-bar {
			min-height: 2.75rem;
		}

		.context-bar .ctx-step {
			width: 2.75rem;
			padding: 0;
			justify-content: center;
		}

		.step-label {
			display: none;
		}
	}
</style>
