<script lang="ts">
	import { formatDateOnly } from '$lib/date'
	import { formatDurationLong, sessionTypeLabel, type SessionType } from '$lib/types'

	/**
	 * Une session passée en une ligne (/sessions). Le bandeau complet faisait 150 px :
	 * une année de répétitions devenait un défilement sans fin. Ce qui distingue une
	 * répétition d'une autre, c'est ce qu'on y a joué — d'où les morceaux en seconde
	 * ligne, là où le bandeau mettait les présents.
	 */
	let {
		id,
		date,
		type,
		title,
		location,
		recordingCount,
		durationS,
		songTitles,
		highlighted = []
	}: {
		id: number
		date: string
		type: SessionType
		title: string | null
		location: string | null
		recordingCount: number
		durationS: number
		songTitles: string[]
		/** Morceaux désignés par la recherche : mis en tête et en gras. */
		highlighted?: string[]
	} = $props()

	const day = $derived(formatDateOnly(date, { day: 'numeric' }))
	const weekday = $derived(formatDateOnly(date, { weekday: 'short' }).replace('.', ''))
	const fullDate = $derived(
		formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
	)
	// Le feuillet porte la teinte du type, que les lecteurs d'écran ne voient pas.
	const coverLabel = $derived(`${sessionTypeLabel(type)}, ${fullDate}`)

	const others = $derived(songTitles.filter((t) => !highlighted.includes(t)))

	const stats = $derived(
		recordingCount > 0
			? [
					`${recordingCount} prise${recordingCount > 1 ? 's' : ''}`,
					durationS > 0 ? formatDurationLong(durationS) : null
				]
					.filter(Boolean)
					.join(' · ')
			: ''
	)
</script>

<a href="/sessions/{id}" class="session-row">
	<span class="cover session-type-{type}" role="img" aria-label={coverLabel}>
		<span class="weekday">{weekday}</span>
		<span class="day">{day}</span>
	</span>
	<span class="title">
		{title || sessionTypeLabel(type)}{#if location}<span class="place">{' · '}{location}</span>{/if}
	</span>
	<span class="songs">
		{#if songTitles.length === 0}
			<span class="none">Aucune prise</span>
		{:else}
			<!-- Séparateurs en expressions : Svelte rogne les espaces en bord de bloc. -->
			{#each highlighted as song, i}{#if i > 0}{' · '}{/if}<strong>{song}</strong>{/each}{#if highlighted.length > 0 && others.length > 0}{' · '}{/if}{others.join(' · ')}
		{/if}
	</span>
	{#if stats}<span class="stats">{stats}</span>{/if}
</a>

<style>
	.session-row {
		display: grid;
		grid-template-columns: 48px minmax(0, 1fr) auto;
		grid-template-areas:
			'cover title stats'
			'cover songs stats';
		column-gap: 0.875rem;
		row-gap: 0.2rem;
		align-items: center;
		padding: 0.5rem 0.625rem;
		border-radius: var(--radius-xl);
		text-decoration: none;
		color: var(--color-text);
		transition: background 0.1s;
	}

	.session-row:hover { background: var(--color-bg-muted); }

	.cover {
		grid-area: cover;
		width: 48px;
		height: 48px;
		border-radius: var(--radius-lg);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		line-height: 1;
		color: #fff;
		/* Couleurs du type (`.session-type-*`, src/app.css), comme le grand feuillet. */
		background: linear-gradient(135deg, var(--type-from), var(--type-to));
	}

	.weekday {
		font-size: var(--text-2xs);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		opacity: 0.85;
	}

	.day {
		font-size: var(--text-lg);
		font-weight: 700;
		margin-top: 0.15rem;
		font-variant-numeric: tabular-nums;
	}

	.title,
	.songs {
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.title {
		grid-area: title;
		align-self: end;
		font-size: var(--text-base);
		font-weight: 600;
	}

	.place {
		font-weight: 400;
		color: var(--color-text-secondary);
	}

	.songs {
		grid-area: songs;
		align-self: start;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.songs strong { color: var(--color-text); }

	.none {
		font-style: italic;
		color: var(--color-text-muted);
	}

	.stats {
		grid-area: stats;
		font-size: var(--text-sm);
		color: var(--color-text-muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/* Ligne étroite (téléphone) : les chiffres remontent à droite du titre et les
	   morceaux prennent toute la largeur dessous. Requête sur la liste, pas la fenêtre. */
	@container session-rows (max-width: 520px) {
		.session-row {
			grid-template-columns: 44px minmax(0, 1fr) auto;
			grid-template-areas:
				'cover title stats'
				'cover songs songs';
			column-gap: 0.75rem;
		}

		.cover { width: 44px; height: 44px; }

		.stats {
			align-self: end;
			font-size: var(--text-xs);
		}
	}
</style>
