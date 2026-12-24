<!-- « Découvrir BandStash », sous l'écran d'accueil public : trois usages, une vidéo chacun.
     Le texte suffit sans la vidéo. Les fichiers viennent de src/lib/assets/decouverte :
     importés, leur adresse porte une empreinte, donc cache long et jamais d'ancienne version. -->
<script lang="ts">
	import DemoVideo, { type DemoSource } from '$lib/components/DemoVideo.svelte'
	import { LEGAL } from '$lib/legal'
	import parcours from '$lib/assets/decouverte/parcours.mp4'
	import parcoursPoster from '$lib/assets/decouverte/parcours.webp'
	import parcoursVertical from '$lib/assets/decouverte/parcours-vertical.mp4'
	import parcoursVerticalPoster from '$lib/assets/decouverte/parcours-vertical.webp'
	import ecoute from '$lib/assets/decouverte/ecoute.mp4'
	import ecoutePoster from '$lib/assets/decouverte/ecoute.webp'
	import ecouteVertical from '$lib/assets/decouverte/ecoute-vertical.mp4'
	import ecouteVerticalPoster from '$lib/assets/decouverte/ecoute-vertical.webp'
	import perso from '$lib/assets/decouverte/perso.mp4'
	import persoPoster from '$lib/assets/decouverte/perso.webp'
	import persoVertical from '$lib/assets/decouverte/perso-vertical.mp4'
	import persoVerticalPoster from '$lib/assets/decouverte/perso-vertical.webp'

	let { loggedIn = false }: { loggedIn?: boolean } = $props()

	type Stop = {
		title: string
		intro: string
		duration: string
		landscape: DemoSource
		portrait: DemoSource
		points: { title: string; text: string }[]
	}

	const STOPS: Stop[] = [
		{
			title: 'Enregistrez vos répétitions',
			intro: 'Posez le téléphone au milieu de la salle et jouez. Le rangement vient après.',
			duration: '49 s',
			landscape: { video: parcours, poster: parcoursPoster },
			portrait: { video: parcoursVertical, poster: parcoursVerticalPoster },
			points: [
				{ title: 'Capter', text: 'Au micro, ou en envoyant des fichiers déjà enregistrés.' },
				{ title: 'Classer', text: 'Chaque prise rejoint sa répétition et son morceau, reconnu à l’écoute quand le groupe l’a déjà joué.' },
				{ title: 'Réécouter', text: 'Les commentaires se posent à l’instant précis dont ils parlent.' }
			]
		},
		{
			title: 'Écoutez et commentez ensemble',
			intro: 'Tout ce que le groupe ajoute arrive dans un même fil, à écouter sur place.',
			duration: '17 s',
			landscape: { video: ecoute, poster: ecoutePoster },
			portrait: { video: ecouteVertical, poster: ecouteVerticalPoster },
			points: [
				{ title: 'Un seul fil', text: 'Prises, idées, dates et setlists, du plus récent au plus ancien.' },
				{ title: 'Sans coupure', text: 'Le son continue quand vous changez de page.' },
				{ title: 'Entre vous', text: 'Seuls les membres du groupe y ont accès.' }
			]
		},
		{
			title: 'Gardez vos idées',
			intro: 'Un carnet sonore à vous seul, à côté de celui du groupe.',
			duration: '57 s',
			landscape: { video: perso, poster: persoPoster },
			portrait: { video: persoVertical, poster: persoVerticalPoster },
			points: [
				{ title: 'Tout au même endroit', text: 'Un enregistrement, un fichier ou une vidéo YouTube, avec un titre et une note.' },
				{ title: 'Bien découpé', text: 'Une longue séance se divise en autant d’enregistrements que de passages.' },
				{ title: 'Partagé si vous voulez', text: 'Dans le groupe, ou par un lien à durée limitée pour un ami sans compte.' }
			]
		}
	]

	// Les comptes sont ouverts par un administrateur : la demande est un simple e-mail.
	const accessHref = `mailto:${LEGAL.publisher.email}?subject=${encodeURIComponent('Demande d’accès à BandStash')}&body=${encodeURIComponent('Bonjour,\n\nNous aimerions utiliser BandStash.\n\nNom du groupe :\nNombre de membres :\n')}`
</script>

<div class="tour" id="decouvrir">
	{#each STOPS as stop (stop.title)}
		<section>
			<h2>{stop.title}</h2>
			<p class="intro">{stop.intro}</p>
			<DemoVideo title={stop.title} duration={stop.duration} landscape={stop.landscape} portrait={stop.portrait} />
			<ul>
				{#each stop.points as point (point.title)}
					<li><strong>{point.title}</strong>{point.text}</li>
				{/each}
			</ul>
		</section>
	{/each}

	{#if !loggedIn}
		<section class="access">
			<h2>Envie de l'essayer avec votre groupe ?</h2>
			<p class="intro">Les comptes sont ouverts à la demande. Écrivez-nous en quelques mots qui vous êtes.</p>
			<a class="btn btn-primary btn-lg" href={accessHref}>Demander un accès</a>
			<p class="access-note">
				Le bouton ouvre votre messagerie. L'adresse figure aussi dans les <a href="/mentions-legales">mentions légales</a>.
			</p>
		</section>
	{/if}
</div>

<style>
	.tour {
		display: flex;
		flex-direction: column;
		gap: 4.5rem;
		width: 100%;
		max-width: var(--page-wide);
		padding-top: 2rem;
	}

	h2 {
		margin: 0;
		font-size: var(--text-xl);
		line-height: 1.25;
		text-wrap: balance;
	}

	.intro {
		max-width: 36rem;
		margin: 0.5rem auto 1.5rem;
		color: var(--color-text-secondary);
	}

	ul {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 1rem 2rem;
		margin: 1.5rem 0 0;
		padding: 0;
		list-style: none;
		text-align: left;
	}

	li { line-height: 1.45; color: var(--color-text-secondary); }
	li strong { display: block; color: var(--color-text); }

	.access {
		padding: 2.5rem 1.5rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		background: var(--color-bg-subtle);
	}

	.access-note {
		margin: 1rem 0 0;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	@media (max-width: 640px) {
		.tour { gap: 3.5rem; }
		ul { grid-template-columns: 1fr; }
	}
</style>
