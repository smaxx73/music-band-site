<script lang="ts">
	import Menu from './Menu.svelte'
	import Icon from './Icon.svelte'
	import { tick } from 'svelte'
	import { periodLabel } from '$lib/calendar-period'

	// Le titre de la période, qui ouvre le choix d'un mois : une date de l'été prochain
	// demandait sinon autant de pressions sur la flèche qu'il y a de mois.
	let { label, date, today, onpick }: {
		/** Ce que dit le titre : « décembre 2026 », « 21 – 27 décembre 2026 »… */
		label: string
		/** Un jour de la période affichée. */
		date: string
		today: string
		/** Premier jour du mois choisi. */
		onpick: (day: string) => void
	} = $props()

	let open = $state(false)
	let year = $state(0)
	let grid: HTMLElement | undefined = $state()

	const months = $derived(Array.from({ length: 12 }, (_, i) => {
		const day = `${String(year).padStart(4, '0')}-${String(i + 1).padStart(2, '0')}-01`
		const full = periodLabel('mois', day)
		return { day, full, name: full.split(' ')[0], current: day.slice(0, 7) === date.slice(0, 7), now: day.slice(0, 7) === today.slice(0, 7) }
	}))

	// Rouvert, il part de l'année affichée, et le focus du mois affiché.
	$effect(() => {
		if (!open) return
		year = Number(date.slice(0, 4))
		tick().then(() => grid?.querySelector<HTMLElement>('[aria-current]')?.focus())
	})
</script>

<h2 class="sr-only">{label}</h2>
<Menu bind:open role="dialog" label="Choisir un mois" class="month-picker" --menu-width="17rem" --menu-padding="0.6rem">
	{#snippet trigger(menu)}
		<button {...menu} type="button" class="title" aria-label="{label}, choisir un mois">
			<span class="month-title">{label}</span><Icon name="chevron-down" size="1rem" />
		</button>
	{/snippet}
	<div class="year">
		<button type="button" class="btn btn-ghost step" onclick={() => year--} aria-label="Année précédente"><Icon name="chevron-left" /></button>
		<span aria-live="polite">{year}</span>
		<button type="button" class="btn btn-ghost step" onclick={() => year++} aria-label="Année suivante"><Icon name="chevron-right" /></button>
	</div>
	<div class="months" bind:this={grid}>
		{#each months as m (m.day)}
			<button
				type="button" class="month" class:now={m.now} aria-current={m.current ? 'true' : undefined} aria-label={m.full}
				onclick={() => { open = false; onpick(m.day) }}
			>{m.name}</button>
		{/each}
	</div>
</Menu>

<style>
	/* Titre pour les lecteurs d'écran : un <h2> ne peut pas contenir le panneau. */
	.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.title {
		display: inline-flex; align-items: center; gap: .3rem; min-height: 36px; margin-left: -.5rem; padding: .2rem .5rem;
		border: 0; border-radius: var(--radius-lg); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
	}
	.title:hover, .title[aria-expanded=true] { background: var(--color-bg-muted); }
	.month-title { display: block; font-size: var(--text-lg); font-weight: 700; line-height: 1.25; }
	.month-title::first-letter { text-transform: uppercase; }

	/* Le titre est au bord gauche de la page : le panneau s'ouvre vers la droite. */
	:global(.menu.month-picker > .menu-panel) { right: auto; left: 0; }

	.year { display: flex; align-items: center; justify-content: space-between; margin-bottom: .4rem; font-weight: 700; font-variant-numeric: tabular-nums; }
	.step { min-width: 40px; min-height: 40px; padding: 0; }
	.months { display: grid; grid-template-columns: repeat(3, 1fr); gap: .25rem; }
	.month {
		min-height: 40px; padding: 0 .25rem; border: 0; border-radius: var(--radius-lg); background: none; color: var(--color-text);
		font: inherit; font-size: var(--text-sm); cursor: pointer;
	}
	.month::first-letter { text-transform: uppercase; }
	.month:hover { background: var(--color-bg-muted); }
	/* Les repères de la grille : le mois en cours en orange pâle, celui qu'on regarde en prune. */
	.month.now { background: var(--color-accent-light); color: var(--color-accent-dark); font-weight: 600; }
	.month[aria-current] { background: var(--color-primary); color: #fff; font-weight: 600; }
</style>
