<script lang="ts">
	import { page } from '$app/state'

	// Les deux vues d'une même section : la liste sert à retrouver et réécouter, le
	// calendrier à planifier. Des liens, chacune gardant son adresse : des notifications
	// déjà envoyées mènent à /agenda.
	const VIEWS = [
		{ href: '/sessions', label: 'Liste' },
		{ href: '/agenda', label: 'Calendrier' }
	]
</script>

<nav class="page-tabs" aria-label="Affichage de l'agenda">
	{#each VIEWS as v (v.href)}
		<a href={v.href} aria-current={page.url.pathname === v.href ? 'page' : undefined}>{v.label}</a>
	{/each}
</nav>
