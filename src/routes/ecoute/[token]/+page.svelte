<script lang="ts">
	// Page d'écoute publique : ce que voit quelqu'un qui n'a pas de compte. Pas de
	// coquille applicative — il n'a nulle part où aller dans l'application —, juste de
	// quoi écouter, télécharger si le lien l'autorise, et savoir jusqu'à quand.
	import type { PageData } from './$types'
	import { page } from '$app/state'
	import { siteOrigin } from '$lib/legal'
	import { formatDateOnly } from '$lib/date'
	import MediaPlayer from '$lib/components/MediaPlayer.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import LegalLinks from '$lib/components/LegalLinks.svelte'
	import Cassette from '$lib/components/Cassette.svelte'
	import SleeveBackdrop from '$lib/components/SleeveBackdrop.svelte'
	import SleeveBanner from '$lib/components/SleeveBanner.svelte'

	let { data }: { data: PageData } = $props()

	const site = $derived(siteOrigin(page.url))

	const audioSrc = $derived(`/ecoute/${page.params.token}/audio`)

	// La couleur d'une cassette vient d'ordinaire de l'id de l'enregistrement, que cette page ne
	// reçoit pas : elle se tire du titre.
	const seed = $derived([...data.title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7))

	const longDate = { day: 'numeric', month: 'long', year: 'numeric' } as const
	const context = $derived(
		[
			data.group_name,
			data.take !== null ? `Prise ${data.take}` : null,
			data.session_date
				? formatDateOnly(data.session_date, longDate)
				: data.created_at
					? formatDateOnly(data.created_at, longDate)
					: null
		].filter(Boolean).join(' · ')
	)
</script>

<svelte:head>
	<title>{data.title}{data.group_name ? ` — ${data.group_name}` : ''}</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="strict-origin" />
	<!-- Aperçu du lien dans une messagerie : titre, contexte, logo du groupe. Rien de plus
	     que ce que la page montre déjà. -->
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="BandStash" />
	<meta property="og:title" content={data.title} />
	{#if context}<meta property="og:description" content={context} />{/if}
	<meta property="og:url" content={data.page_url} />
	<meta property="og:image" content={data.preview_image} />
	<meta property="og:image:type" content="image/jpeg" />
	<meta property="og:image:width" content={data.logo_url ? '512' : '1200'} />
	<meta property="og:image:height" content={data.logo_url ? '512' : '630'} />
	<meta property="og:image:alt" content={data.logo_url && data.group_name ? `Logo de ${data.group_name}` : 'BandStash'} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<main class="listen">
	<a href="{site}/accueil" class="brand">
		<img src="/brand/bandstash.svg" alt="BandStash" width="170" height="19" />
	</a>

	<!-- Le bandeau des pages du groupe : le vinyle à son logo, ou à son nom ; la cassette pour un
	     enregistrement perso. Rien de plus que le titre et le contexte déjà montrés. -->
	<SleeveBanner
		compact
		kicker={data.personal ? 'Enregistrement · écoute privée' : data.group_name ? `${data.group_name} · écoute privée` : 'Écoute privée'}
		title={data.title}
		artShape="free"
		art={data.personal ? art : undefined}
	>
		{#snippet backdrop()}<SleeveBackdrop photoUrl={null} veil={75} groupName={data.personal ? null : data.group_name} groupLogo={data.personal ? null : data.logo_url} />{/snippet}
		{#snippet meta()}{context}{/snippet}
	</SleeveBanner>
	{#snippet art()}
		<div class="tape"><Cassette {seed} title={data.title} /></div>
	{/snippet}

	<section class="card">
		<div class="player">
			<MediaPlayer
				trackId="ecoute"
				{audioSrc}
				peaks={data.peaks}
				duration={data.duration_s}
			/>
		</div>

		{#if data.allow_download}
			<div class="actions">
				<a href="{audioSrc}?download" class="btn btn-secondary btn-sm" download>
					<Icon name="download" size="0.9rem" /> Télécharger le fichier audio
				</a>
			</div>
		{/if}

		<!-- Ce contenu musical est protégé : l'écoute en ligne est tout ce que le lien donne. -->
		<p class="rights">
			<strong>Écoute en ligne uniquement.</strong>
			Ce contenu musical est protégé par le droit d'auteur et les droits voisins. Sa mise à
			disposition n'autorise que son écoute personnelle depuis ce site. Toute extraction,
			reproduction, modification, adaptation, diffusion, publication, redistribution ou autre
			exploitation est interdite sans autorisation écrite préalable des titulaires de droits,
			sous réserve des exceptions prévues par la loi.
		</p>

		<p class="expiry">Lien valable jusqu'au {formatDateOnly(data.expires_at, longDate)}.</p>
	</section>

	<p class="discover">
		Écouté avec BandStash, l'espace privé des groupes de musique.
		<a class="link-more" href="{site}/accueil">Découvrir BandStash <Icon name="chevron-right" /></a>
	</p>

	<LegalLinks origin={site} />
</main>

<style>
	.listen {
		max-width: 46rem;
		margin: 0 auto;
		padding: 2rem 1rem 3rem;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 1.5rem;
		font-weight: 600;
		color: inherit;
		text-decoration: none;
	}

	/* Soudée au bandeau, comme le lecteur d'une prise sous le sien. */
	.listen :global(.sleeve-banner) { border-radius: 1rem 1rem 0 0; }
	.card {
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-top: 0;
		border-radius: 0 0 var(--radius-card) var(--radius-card);
		padding: 1.25rem;
	}

	.tape { display: grid; align-items: center; height: 100%; transform: rotate(-5deg); filter: drop-shadow(0 12px 18px rgb(0 0 0 / .45)); }

	.player { margin-bottom: 1rem; }

	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }

	.rights {
		margin: 0;
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-text-secondary);
	}

	.expiry {
		margin: 1rem 0 0;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.discover {
		margin: 1.5rem 0 0;
		text-align: center;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	@media (max-width: 640px) {
		.listen { padding: 1rem 0.75rem 2rem; }
		.card { padding: 1rem 0.8rem; }
		.actions > * { flex: 1 1 auto; justify-content: center; }
	}
</style>
