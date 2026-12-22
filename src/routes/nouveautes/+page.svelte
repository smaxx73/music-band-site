<!-- Journal des nouveautés : le CHANGELOG.md tel qu'il est publié, sans les notes de
     déploiement (migrations, variables d'environnement). -->
<script lang="ts">
	import { onMount } from 'svelte'
	import { CHANGELOG } from '$lib/changelog'
	import { compareVersions, splitInline } from '$lib/changelog-parse'
	import { APP_VERSION } from '$lib/version'
	import { loadSeen, markSeen, whatsNew } from '$lib/whats-new.svelte'

	// La version vue avant cette visite : c'est elle qui dit ce qui est « nouveau » sur la page.
	// Relue avant d'être écrasée, pour que les marques restent le temps de la lecture.
	let previous = $state<string | null>(null)

	onMount(() => {
		loadSeen()
		previous = whatsNew.seen
		markSeen()
	})

	const entries = CHANGELOG.filter((entry) => compareVersions(entry.version, APP_VERSION) <= 0)

	function formatDate(date: string) {
		return new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
		})
	}
</script>

<svelte:head>
	<title>Nouveautés — BandStash</title>
</svelte:head>

<main class="page page-narrow">
	<div class="page-header">
		<h1>Nouveautés</h1>
	</div>
	<p class="lead">L'évolution de BandStash, de la plus récente à la plus ancienne.</p>

	<!-- Une carte par version, sur un fil : on lit d'un coup d'œil ce qui est arrivé depuis la
	     dernière visite (liseré et marque orangés), puis on remonte le temps. -->
	<ol class="timeline">
		{#each entries as entry (entry.version)}
			{@const fresh = !!previous && compareVersions(entry.version, previous) > 0}
			<li class="release" class:fresh aria-labelledby="v{entry.version}">
				<header>
					<h2 id="v{entry.version}">Version {entry.version}</h2>
					{#if fresh}<span class="badge-new">Nouveau</span>{/if}
					<time datetime={entry.date}>{formatDate(entry.date)}</time>
				</header>
				<ul>
					{#each entry.items as item}
						<li>
							{#each splitInline(item) as part}
								{#if part.kind === 'bold'}<strong>{part.text}</strong>{:else if part.kind === 'code'}<code>{part.text}</code>{:else}{part.text}{/if}
							{/each}
						</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ol>
</main>

<style>
	.lead {
		margin: 0 0 1.5rem;
		color: var(--color-text-muted);
	}

	/* Le fil : un trait à gauche, une pastille par version. */
	.timeline {
		position: relative;
		list-style: none;
		margin: 0;
		padding: 0 0 0 1.5rem;
	}

	.timeline::before {
		content: '';
		position: absolute;
		top: 0.6rem;
		bottom: 0.6rem;
		left: 0.4rem;
		width: 2px;
		background: var(--color-border-light);
	}

	.release {
		position: relative;
		margin-bottom: 1rem;
		padding: 1rem 1.15rem 1.1rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		background: var(--color-bg);
	}

	.release::before {
		content: '';
		position: absolute;
		top: 1.3rem;
		left: calc(-1.1rem - 7px);
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--color-bg);
		border: 2px solid var(--color-border);
	}

	.release.fresh { border-color: var(--color-accent); box-shadow: inset 3px 0 0 var(--color-accent); }
	.release.fresh::before { background: var(--color-accent); border-color: var(--color-accent); }

	header {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.25rem 0.6rem;
		margin-bottom: 0.6rem;
	}

	h2 {
		margin: 0;
		font-size: var(--text-lg);
	}

	time {
		margin-left: auto;
		color: var(--color-text-muted);
		font-size: var(--text-sm);
	}

	.badge-new {
		align-self: center;
		padding: 0.1rem 0.5rem;
		border-radius: var(--radius-pill);
		background: var(--color-accent-light);
		color: var(--color-accent-dark);
		font-size: var(--text-2xs);
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	ul {
		overflow-wrap: anywhere;
		margin: 0;
		padding-left: 1.1rem;
		line-height: 1.55;
	}

	ul li::marker { color: var(--color-accent); }

	ul li + li {
		margin-top: 0.5rem;
	}

	@media (max-width: 640px) {
		.timeline { padding-left: 1.1rem; }
		.timeline::before { left: 0.25rem; }
		.release { padding: 0.85rem 0.9rem 0.95rem; }
		.release::before { left: calc(-0.85rem - 7px); }
		time { margin-left: 0; flex-basis: 100%; }
	}
</style>
