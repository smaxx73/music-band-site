<script lang="ts">
	import { page } from '$app/state'
	import { onMount } from 'svelte'
	import { lastCalendarUrl } from '$lib/calendar-memory'
	import Icon from './Icon.svelte'

	// L'en-tête des deux vues de l'agenda, à la même place dans l'une et l'autre : la liste sert
	// à retrouver et réécouter, le calendrier à planifier. Des liens, chaque vue gardant son
	// adresse : des notifications déjà envoyées mènent à /agenda.
	let { oncreate, disabled = false }: { oncreate: () => void; disabled?: boolean } = $props()

	// Depuis la liste, le calendrier rouvre la période qu'on y regardait. Lu dans le navigateur :
	// le serveur ne la connaît pas.
	let calendarHref = $state('/agenda')
	onMount(() => {
		if (page.url.pathname !== '/agenda') calendarHref = lastCalendarUrl()
	})

	const VIEWS = [
		{ href: '/sessions', label: 'Liste', icon: 'menu' },
		{ href: '/agenda', label: 'Calendrier', icon: 'agenda' }
	] as const
</script>

<div class="page-header agenda-header">
	<h1>Agenda</h1>
	<nav class="views" aria-label="Affichage de l'agenda">
		{#each VIEWS as v (v.href)}
			<a href={v.href === '/agenda' ? calendarHref : v.href} aria-current={page.url.pathname === v.href ? 'page' : undefined}>
				<Icon name={v.icon} size="1rem" class="view-icon" />{v.label}
			</a>
		{/each}
	</nav>
	<button class="btn btn-primary create" onclick={oncreate} {disabled} title="Nouvelle date">
		<Icon name="plus" /> <span>Nouvelle date</span>
	</button>
</div>

<style>
	.agenda-header { flex-wrap: nowrap; }
	/* Même dessin que la bascule grille / liste des bibliothèques (ViewToggle.svelte). */
	.views { display: inline-flex; margin-left: auto; padding: 3px; border-radius: var(--radius-xl); background: var(--color-bg-muted); }
	.views a {
		display: inline-flex; align-items: center; gap: .4rem; min-height: 34px; padding: 0 .8rem; border-radius: var(--radius-lg);
		color: var(--color-text-secondary); font-size: var(--text-sm); font-weight: 600; text-decoration: none;
	}
	.views a:hover { color: var(--color-text); }
	.views a[aria-current=page] { background: var(--color-bg); color: var(--color-text); box-shadow: 0 1px 2px rgb(44 43 40 / .15); }

	/* Tout tient sur une ligne : le bouton garde son icône, « + Ajouter » étant sous le pouce. */
	@media (max-width: 640px) {
		.agenda-header { gap: .5rem; margin-bottom: 1rem; }
		.views a { padding: 0 .65rem; }
		.views :global(.view-icon) { display: none; }
		.create { width: 40px; min-height: 40px; padding: 0; }
		.create span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	}
</style>
