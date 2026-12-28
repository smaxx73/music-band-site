<script lang="ts">
	import { formatDateOnly, toDateOnly } from '$lib/date'
	import type { SessionType } from '$lib/types'

	// Le visuel d'une session : un feuillet d'éphéméride, papier clair sous un bandeau à la couleur
	// de son type. Le papier le sépare d'un disque ou d'une pochette, qui sont pleins. Il remplit son
	// conteneur, et retire ce qui ne se lirait plus : le jour de la semaine, puis le mois.
	let { date, type, head = 'month', label }: {
		date: string | Date
		type: SessionType
		/** Ce que porte le bandeau. `weekday` : dans une liste déjà rangée par mois. */
		head?: 'month' | 'weekday'
		/** Pour les lecteurs d'écran, à la place de la date en entier. */
		label?: string
	} = $props()

	const part = (options: Intl.DateTimeFormatOptions) => formatDateOnly(date, options).replace('.', '')
	const month = $derived(part({ month: 'short' }))
	const day = $derived(part({ day: 'numeric' }))
	const weekday = $derived(part({ weekday: 'short' }))
	// L'année n'y figure qu'hors de l'année en cours, comme dans l'horodatage d'un commentaire.
	const year = $derived(toDateOnly(date).slice(0, 4))
	const showYear = $derived(year !== String(new Date().getFullYear()))
	const fullDate = $derived(
		formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
	)
</script>

<span class="session-cover session-type-{type}" role="img" aria-label={label ?? fullDate}>
	<span class="sheet">
		<span class="head">
			<span class="head-text" class:with-year={showYear && head === 'month'}>{#if head === 'weekday'}{weekday}{:else}{month}{#if showYear}<span class="year">&nbsp;{year}</span>{/if}{/if}</span>
		</span>
		<span class="body">
			<span class="day">{day}</span>
			{#if head === 'month'}<span class="weekday">{weekday}</span>{/if}
		</span>
	</span>
</span>

<style>
	.session-cover { display: block; width: 100%; height: 100%; container-type: size; line-height: 1; user-select: none; }

	.sheet {
		display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden;
		border-radius: max(3px, 8cqmin); background: var(--color-paper); color: var(--color-ink);
		box-shadow: inset 0 0 0 1px var(--color-border);
	}

	/* Couleurs du type (`.session-type-*`, src/app.css). */
	.head {
		display: grid; place-items: center; flex: 0 0 29%;
		background: linear-gradient(135deg, var(--type-from), var(--type-to)); color: var(--type-on);
	}
	.head-text { font-size: 16cqmin; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; white-space: nowrap; }
	.head-text.with-year { font-size: 13cqmin; letter-spacing: .02em; }

	.body { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4cqmin; }
	.day { font-size: 42cqmin; font-weight: 700; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
	.weekday { font-size: 13cqmin; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--type-text); }

	@container (max-width: 71px) {
		.head { flex-basis: 35%; }
		.head-text, .head-text.with-year { font-size: 23cqmin; }
		.weekday, .year { display: none; }
		.day { font-size: 46cqmin; }
	}
	@container (max-width: 39px) {
		.head { flex-basis: 25%; }
		.head-text { display: none; }
		.day { font-size: 56cqmin; }
	}
</style>
