<script lang="ts">
	import { CALENDAR_VIEWS, type CalendarView } from '$lib/calendar-period'

	// Mois, semaine ou jour : des liens, chaque vue ayant son adresse.
	let { view, href }: { view: CalendarView; href: (view: CalendarView) => string } = $props()
</script>

<nav class="switch" aria-label="Période du calendrier">
	{#each CALENDAR_VIEWS as v (v.value)}
		<a href={href(v.value)} aria-current={view === v.value ? 'page' : undefined} data-sveltekit-noscroll>{v.label}</a>
	{/each}
</nav>

<style>
	/* Plus discret que Liste / Calendrier, juste au-dessus : il ne règle que ce calendrier. */
	.switch { display: inline-flex; gap: .15rem; }
	a {
		display: inline-flex; align-items: center; justify-content: center; min-height: 34px; padding: 0 .75rem;
		border-radius: var(--radius-pill); color: var(--color-text-secondary); font-size: var(--text-sm); font-weight: 600; text-decoration: none;
	}
	a:hover { background: var(--color-bg-muted); color: var(--color-text); }
	a[aria-current=page] { background: var(--color-primary); color: #fff; }
	@media (max-width: 640px) {
		/* Dessiné petit, pour ne pas dominer le mois ; la cible du doigt déborde de la pastille. */
		.switch { gap: .25rem; }
		a { position: relative; min-height: 28px; padding: 0 .7rem; font-size: var(--text-xs); }
		a::after { content: ''; position: absolute; inset: -4px 0; }
	}
</style>
