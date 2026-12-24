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
		time = null,
		type,
		title,
		location,
		recordingCount,
		durationS,
		songTitles,
		highlighted = [],
		photoUrl = null
	}: {
		id: number
		date: string
		time?: string | null
		type: SessionType
		title: string | null
		location: string | null
		recordingCount: number
		durationS: number
		songTitles: string[]
		/** Morceaux désignés par la recherche : mis en tête et en gras. */
		highlighted?: string[]
		/** Sa photo de bandeau, si un membre en a posé une. */
		photoUrl?: string | null
	} = $props()

	const day = $derived(formatDateOnly(date, { day: 'numeric' }))
	const weekday = $derived(formatDateOnly(date, { weekday: 'short' }).replace('.', ''))
	const fullDate = $derived(
		formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
	)
	// Le feuillet porte la teinte du type, que les lecteurs d'écran ne voient pas.
	const coverLabel = $derived(`${sessionTypeLabel(type)}, ${fullDate}`)

	const others = $derived(songTitles.filter((t) => !highlighted.includes(t)))

	// Ce qui dépasse de la ligne des morceaux, en px : la distance que le défilement
	// parcourt au survol. Remesuré quand la ligne change de largeur ou de contenu.
	let songsEl: HTMLElement | undefined = $state()
	let overflow = $state(0)
	let scrolledToEnd = $state(false)

	$effect(() => {
		void [songTitles, highlighted]
		const el = songsEl
		if (!el) return
		const measure = () => {
			overflow = Math.max(0, el.scrollWidth - el.clientWidth)
		}
		measure()
		const observer = new ResizeObserver(measure)
		observer.observe(el)
		return () => observer.disconnect()
	})

	const overflowing = $derived(overflow > 4)
	// Une vitesse de lecture plutôt qu'une durée fixe : une longue liste ne file pas plus vite.
	const marqueeSeconds = $derived(Math.max(3, overflow / 35))

	function onSongsScroll(event: Event) {
		const el = event.currentTarget as HTMLElement
		scrolledToEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
	}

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

<a href="/sessions/{id}" class="session-row" class:with-photo={photoUrl}>
	<span class="cover session-type-{type}" role="img" aria-label={coverLabel}>
		<span class="weekday">{weekday}</span>
		<span class="day">{day}</span>
	</span>
	<span class="title">
		{#if time}{time}{' · '}{/if}{title || sessionTypeLabel(type)}{#if location}<span class="place">{' · '}{location}</span>{/if}
	</span>
	<span
		class="songs"
		class:overflowing
		class:at-end={scrolledToEnd}
		bind:this={songsEl}
		onscroll={onSongsScroll}
		style:--marquee-dist="{overflow}px"
		style:--marquee-s="{marqueeSeconds}s"
	>
		{#if songTitles.length === 0}
			<span class="none">Aucune prise</span>
		{:else}
			<!-- Séparateurs en expressions : Svelte rogne les espaces en bord de bloc. -->
			<span class="track">{#each highlighted as song, i}{#if i > 0}{' · '}{/if}<strong>{song}</strong>{/each}{#if highlighted.length > 0 && others.length > 0}{' · '}{/if}{others.join(' · ')}</span>
		{/if}
	</span>
	{#if photoUrl}<img class="photo" src={photoUrl} alt="" loading="lazy" decoding="async" />{/if}
	{#if stats}<span class="stats">{stats}</span>{/if}
</a>

<style>
	.session-row {
		display: grid;
		grid-template-columns: 48px minmax(0, 1fr) auto auto;
		grid-template-areas:
			'cover title photo stats'
			'cover songs photo stats';
		column-gap: 0.875rem;
		row-gap: 0.2rem;
		align-items: center;
		padding: 0.5rem 0.625rem;
		border-radius: var(--radius-xl);
		text-decoration: none;
		color: var(--color-text);
		transition: background var(--motion-fast);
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
		color: var(--type-on);
		/* Couleurs du type (`.session-type-*`, src/app.css), comme le grand feuillet. */
		background: linear-gradient(135deg, var(--type-from), var(--type-to));
	}

	.photo {
		grid-area: photo;
		width: 72px;
		height: 48px;
		border-radius: var(--radius-lg);
		object-fit: cover;
		background: var(--color-bg-subtle);
	}

	.weekday {
		font-size: var(--text-2xs);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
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

	/* Morceaux qui dépassent. À la souris, ils défilent au survol (ou au focus clavier),
	   aller-retour avec une pause à chaque bout ; au repos, l'ellipse. Pas en continu :
	   vingt lignes qui bougent à la fois ne se lisent plus. */
	@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
		.session-row:is(:hover, :focus-visible) .songs.overflowing { text-overflow: clip; }

		.session-row:is(:hover, :focus-visible) .overflowing .track {
			display: inline-block;
			animation: songs-marquee var(--marquee-s) ease-in-out 0.3s infinite alternate;
		}
	}

	/* Sans animation voulue, le survol déplie la liste sur plusieurs lignes. */
	@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: reduce) {
		.session-row:is(:hover, :focus-visible) .songs.overflowing { white-space: normal; }
	}

	/* Au doigt, pas de survol : la ligne se fait glisser de côté. Un fondu au bord droit
	   remplace l'ellipse, qui ne suivrait pas le glissement. */
	@media (hover: none) {
		.songs.overflowing {
			overflow-x: auto;
			text-overflow: clip;
			scrollbar-width: none;
			mask-image: linear-gradient(to right, #000 calc(100% - 2rem), transparent);
		}

		.songs.overflowing::-webkit-scrollbar { display: none; }
		.songs.overflowing.at-end { mask-image: none; }
	}

	@keyframes songs-marquee {
		0%, 15% { transform: translateX(0); }
		85%, 100% { transform: translateX(calc(-1 * var(--marquee-dist))); }
	}

	.none {
		font-style: italic;
		color: var(--color-text-muted);
	}

	.stats {
		grid-area: stats;
		/* Une largeur commune : les photos s'alignent d'une ligne à l'autre. */
		min-width: 8.5rem;
		text-align: right;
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

		/* Avec une photo, les chiffres descendent près des morceaux : le titre serait coupé. */
		.with-photo {
			grid-template-columns: 44px minmax(0, 1fr) auto auto;
			grid-template-areas:
				'cover title title photo'
				'cover songs stats photo';
		}

		.cover,
		.photo { width: 44px; height: 44px; }

		.stats {
			align-self: end;
			min-width: 0;
			font-size: var(--text-xs);
		}

		.with-photo .stats { align-self: start; line-height: calc(var(--text-sm) * 1.5); }
	}
</style>
