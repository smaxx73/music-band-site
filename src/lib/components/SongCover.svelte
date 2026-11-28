<script lang="ts">
	import { isPlaceholderSongTitle, songHue } from '$lib/songs'

	// Un morceau se dessine en disque, une session en feuillet carré : côte à côte (page
	// d'une prise, classement, cartes de suite), ils ne se confondent plus, même à 22 px.
	//   sans pochette : un vinyle, l'étiquette au centre dans la teinte du morceau
	//   avec pochette : la pochette, carrée comme un album, et le disque qui en dépasse
	// L'encombrement reste un carré : aucune mise en page n'a à changer de place.
	let {
		songId,
		title,
		size = null,
		coverVersion = undefined
	}: {
		songId: number
		title: string
		/** En px ; sans taille, la pochette remplit son conteneur (en-tête). */
		size?: number | null
		/**
		 * Version de la pochette déposée (`?v=`, cache long) ; `null` : pas de pochette,
		 * aucune requête. Non renseignée (mini-lecteur, qui ne la connaît pas) : on tente
		 * l'URL sans version, en cache court, et le disque reste si elle n'existe pas.
		 */
		coverVersion?: number | null
	} = $props()

	const hue = $derived(songHue(songId))

	// Une vignette légère pour les listes, l'image entière pour un en-tête.
	const coverUrl = $derived(
		coverVersion === null
			? null
			: `/api/songs/${songId}/cover?size=${size !== null && size <= 160 ? 'thumb' : 'full'}` +
				(coverVersion === undefined ? '' : `&v=${coverVersion}`)
	)

	let failed = $state(false)
	let loaded = $state(false)
	$effect(() => {
		void coverUrl
		failed = false
		loaded = false
	})

	// Version connue : la pochette existe, elle prend sa place tout de suite et charge dans
	// son cadre. Version inconnue : le disque d'abord, la pochette seulement si elle arrive.
	const sleeve = $derived(!!coverUrl && !failed && (coverVersion !== undefined || loaded))

	// Un morceau « À nommer — … » commencerait par « À » comme tous ses semblables.
	const initial = $derived(
		isPlaceholderSongTitle(title) ? '?' : (title.match(/[\p{L}\p{N}]/u)?.[0] ?? '♪').toLocaleUpperCase('fr')
	)
</script>

<span
	class="song-cover"
	class:fill={size === null}
	class:sleeve
	class:disc={!sleeve}
	style="--hue: {hue}; {size === null ? '' : `--size: ${size}px`}"
	aria-hidden="true"
>
	<span class="record"><span class="label"><span class="initial">{sleeve ? '' : initial}</span></span></span>
	{#if sleeve}
		<span class="art"><span class="initial">{initial}</span><img
				src={coverUrl}
				alt=""
				loading="lazy"
				decoding="async"
				onerror={() => (failed = true)}
			/></span>
	{:else if coverUrl && !failed && coverVersion === undefined}
		<!-- Sonde : la pochette d'un morceau dont on ignore s'il en a une. Pas en `lazy`,
		     qu'un élément invisible ne chargerait jamais. -->
		<img class="probe" src={coverUrl} alt="" decoding="async" onload={() => (loaded = true)} onerror={() => (failed = true)} />
	{/if}
</span>

<style>
	.song-cover {
		position: relative;
		width: var(--size);
		height: var(--size);
		flex-shrink: 0;
		display: block;
		container-type: size;
		color: #fff;
		font-weight: 700;
		line-height: 1;
		letter-spacing: -0.02em;
		user-select: none;
	}

	.song-cover.fill {
		width: 100%;
		height: 100%;
	}

	/* Le vinyle : des sillons sur fond noir. Dans un disque seul, il remplit le carré ;
	   derrière une pochette, il en dépasse à droite. */
	.record {
		position: absolute;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: repeating-radial-gradient(
			circle,
			var(--color-vinyl-groove) 0 1px,
			var(--color-vinyl) 1px 3px
		);
		box-shadow: 0 1px 2px rgba(44, 43, 40, 0.25);
	}

	.disc .record { inset: 0; }

	.sleeve .record {
		width: 78cqmin;
		height: 78cqmin;
		right: 0;
		top: 11cqmin;
	}

	/* L'étiquette, dans la teinte du morceau. Luminosités basses : le blanc de l'initiale
	   doit rester lisible sur toutes les teintes, jaunes compris. */
	.label {
		display: grid;
		place-items: center;
		width: 52%;
		height: 52%;
		border-radius: 50%;
		background: linear-gradient(
			135deg,
			hsl(var(--hue) 45% 48%),
			hsl(calc(var(--hue) + 35) 50% 30%)
		);
	}

	.sleeve .label { width: 36%; height: 36%; }

	.disc .initial { font-size: 24cqmin; }

	/* La pochette, carrée comme un album : le dégradé dessous tient la place tant que
	   l'image charge. */
	.art {
		position: absolute;
		left: 0;
		top: 9cqmin;
		width: 82cqmin;
		height: 82cqmin;
		display: grid;
		place-items: center;
		overflow: hidden;
		border-radius: 6cqmin;
		background: linear-gradient(
			135deg,
			hsl(var(--hue) 45% 48%),
			hsl(calc(var(--hue) + 35) 50% 30%)
		);
		box-shadow: 1px 0 3px rgba(0, 0, 0, 0.3);
	}

	.art .initial { font-size: 34cqmin; }

	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.probe { display: none; }
</style>
