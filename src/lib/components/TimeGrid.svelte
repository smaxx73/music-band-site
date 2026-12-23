<script lang="ts" module>
	import type { SessionType } from '$lib/types'

	export type GridEvent = {
		id: number; date: string; type: 'indisponibilite' | SessionType; title: string | null; location: string | null
		session_id: number | null; start_time: string | null; duration_min: number | null
	}
</script>

<script lang="ts" generics="T extends GridEvent">
	import { onMount, untrack } from 'svelte'
	import { formatDateOnly } from '$lib/date'
	import { formatEventTime } from '$lib/event-time'
	import { DAY_MINUTES, placeOnDay, sessionUrl, slotTime } from '$lib/calendar-period'
	import { sessionTypeLabel } from '$lib/types'
	import Icon from './Icon.svelte'

	// La semaine ou le jour, heure par heure (/agenda). Ce qui n'a pas d'heure — dates sans
	// horaire, absences — se lit dans la bande du haut.
	let { days, events, absences, today, selected, onselect, onslot }: {
		days: string[]
		/** Dates du groupe, sans les indisponibilités. */
		events: T[]
		absences: { date: string; name: string; title?: string }[]
		today: string
		selected: string | null
		onselect: (day: string, event?: T) => void
		/** Créneau vide touché : jour et heure de début. */
		onslot: (day: string, start: string) => void
	} = $props()

	const HOUR_PX = 48
	const px = (minutes: number) => (minutes / 60) * HOUR_PX
	const hours = Array.from({ length: 23 }, (_, i) => i + 1)
	const single = $derived(days.length === 1)

	const columns = $derived(days.map((day) => {
		const own = events.filter((e) => e.date === day)
		return { day, placed: placeOnDay(own), untimed: own.filter((e) => !e.start_time), away: absences.filter((a) => a.date === day) }
	}))
	const hasBand = $derived(columns.some((c) => c.untimed.length || c.away.length))
	const name = (e: T) => e.title || sessionTypeLabel(e.type as SessionType)
	const describe = (e: T) => [name(e), formatEventTime(e.start_time, e.duration_min), e.location].filter(Boolean).join(' · ')

	// L'heure de l'appareil : le serveur ne la connaît pas.
	let now = $state<number | null>(null)
	let scroller: HTMLElement | undefined = $state()
	onMount(() => {
		const tick = () => { const d = new Date(); now = d.getHours() * 60 + d.getMinutes() }
		tick()
		const timer = setInterval(tick, 60_000)
		return () => clearInterval(timer)
	})

	// Une répétition est le soir : on ouvre la période à une heure de sa première date, sinon à
	// 8 h. Suivi par valeur, pour qu'un rechargement des données ne fasse pas sauter la grille.
	const period = $derived(days.join())
	$effect(() => {
		void period
		const el = scroller
		if (!el) return
		untrack(() => {
			const first = Math.min(...columns.flatMap((c) => c.placed.map((p) => p.top)))
			// Un peu au-dessus de l'heure, dont le libellé est à cheval sur le filet.
			el.scrollTop = px(Number.isFinite(first) ? first - 60 : 8 * 60) - 10
		})
	})

	function pickSlot(event: MouseEvent, day: string) {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
		onslot(day, slotTime(((event.clientY - box.top) / HOUR_PX) * 60))
	}
</script>

{#snippet block(e: T, className: string, style: string)}
	{#if e.session_id}
		<a href={sessionUrl(e.session_id, single ? 'jour' : 'semaine')} class="{className} session-type-{e.type}" {style} title={describe(e)}>{@render content(e)}</a>
	{:else}
		<button type="button" class="{className} session-type-{e.type}" {style} title={describe(e)} onclick={() => onselect(e.date, e)}>{@render content(e)}</button>
	{/if}
{/snippet}

{#snippet content(e: T)}
	<span class="name">{name(e)}</span>
	{#if e.start_time}<span class="detail time">{formatEventTime(e.start_time, e.duration_min)}</span>{/if}
	{#if e.start_time && e.location}<span class="detail">{e.location}</span>{/if}
{/snippet}

<div class="time-grid" class:single style:--days={days.length} style:--hour="{HOUR_PX}px" bind:this={scroller}>
	{#if !single || hasBand}
		<div class="head">
			{#if !single}
				<div class="row">
					<span></span>
					{#each days as day (day)}
						<button
							type="button" class="day" class:today={day === today} class:selected={day === selected}
							aria-pressed={day === selected}
							aria-label={formatDateOnly(day, { weekday: 'long', day: 'numeric', month: 'long' })}
							onclick={() => onselect(day)}
						>
							<span class="weekday">{formatDateOnly(day, { weekday: 'short' }).replace('.', '')}</span>
							<span class="number">{Number(day.slice(8))}</span>
						</button>
					{/each}
				</div>
			{/if}
			{#if hasBand}
				<div class="row band">
					<span></span>
					{#each columns as c (c.day)}
						<div class="untimed">
							{#each c.untimed as e (e.id)}{@render block(e, 'chip', '')}{/each}
							{#each c.away as a}
								<span class="chip away session-type-indisponibilite" title={a.title ?? `${a.name} : indisponible`}>
									<Icon name="close" size="0.7rem" /> {a.name}
								</span>
							{/each}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	<div class="row body" style:height="{px(DAY_MINUTES)}px">
		<div class="hours" aria-hidden="true">
			{#each hours as h}<span style:top="{px(h * 60)}px">{String(h).padStart(2, '0')}:00</span>{/each}
		</div>
		{#each columns as c (c.day)}
			<div class="column">
				<!-- Hors tabulation : au clavier, « Nouvelle date » fait la même chose sans viser. -->
				<button type="button" class="slots" tabindex="-1" aria-label="Ajouter une date le {formatDateOnly(c.day, { weekday: 'long', day: 'numeric', month: 'long' })}" onclick={(e) => pickSlot(e, c.day)}></button>
				{#each c.placed as p (p.item.id)}
					{@render block(p.item, p.height < 60 ? 'event short' : 'event', `top:${px(p.top)}px;height:${px(p.height) - 2}px;left:${(p.lane / p.lanes) * 100}%;width:calc(${100 / p.lanes}% - 3px)`)}
				{/each}
				{#if c.day === today && now !== null}<span class="now" style:top="{px(now)}px"></span>{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.time-grid {
		--gutter: 3.25rem;
		position: relative; overflow-y: auto; overscroll-behavior: contain;
		height: clamp(22rem, calc(100dvh - var(--top-bar-h) - var(--mini-player-h) - 11.5rem), 72rem);
		border-bottom: 1px solid var(--color-border-light);
	}
	.row { display: grid; grid-template-columns: var(--gutter) repeat(var(--days), minmax(0, 1fr)); }

	.head { position: sticky; top: 0; z-index: 3; background: var(--color-bg); border-bottom: 1px solid var(--color-border-light); }
	.day {
		display: flex; flex-direction: column; align-items: center; gap: .1rem; padding: .3rem 0 .4rem; border: 0;
		border-radius: var(--radius-lg); background: none; color: inherit; font: inherit; cursor: pointer;
	}
	.day:hover { background: var(--color-bg-subtle); }
	.weekday { font-size: var(--text-xs); font-weight: 600; color: var(--color-text-muted); }
	.weekday::first-letter { text-transform: uppercase; }
	.number { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; font-size: var(--text-base); font-weight: 700; font-variant-numeric: tabular-nums; }
	/* Les repères du mois : aujourd'hui en orange pâle, le jour choisi en prune. */
	.today .number { background: var(--color-accent-light); color: var(--color-accent-dark); }
	.selected .number { background: var(--color-primary); color: #fff; }

	.band { padding-bottom: .35rem; }
	.untimed { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 0 2px; }
	.chip, .event {
		display: block; min-width: 0; border: 0; overflow: hidden; text-align: left; text-decoration: none; font: inherit; color: var(--type-on); cursor: pointer;
		background: linear-gradient(135deg, var(--type-from), var(--type-to));
	}
	.chip { padding: 2px 6px; border-radius: var(--radius-md); font-size: var(--text-2xs); font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
	.away { background: var(--type-bg); color: var(--type-text); cursor: default; }

	.body { position: relative; }
	.hours { position: relative; }
	.hours span { position: absolute; right: .5rem; transform: translateY(-50%); font-size: var(--text-2xs); color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
	.column {
		position: relative; border-left: 1px solid var(--color-border-light);
		background: repeating-linear-gradient(to bottom, var(--color-border-light) 0 1px, transparent 1px var(--hour));
	}
	.slots { position: absolute; inset: 0; width: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
	.event {
		/* En colonne : un bouton centre sinon son texte dans la hauteur du bloc. */
		position: absolute; display: flex; flex-direction: column; margin-left: 1px; padding: .25rem .4rem; border-radius: var(--radius-md);
		font-size: var(--text-xs); line-height: 1.3; box-shadow: 0 0 0 1px var(--color-bg);
	}
	.event:hover, a.chip:hover, button.chip:hover { filter: brightness(1.08); }
	.name { font-weight: 700; }
	.event .name { overflow-wrap: anywhere; }
	.time { white-space: nowrap; }
	.short { flex-direction: row; gap: .4rem; padding-block: .1rem; white-space: nowrap; }

	.now { position: absolute; left: 0; right: 0; z-index: 2; height: 2px; background: var(--color-accent-dark); pointer-events: none; }
	.now::before { content: ''; position: absolute; left: -4px; top: -3px; width: 8px; height: 8px; border-radius: 50%; background: inherit; }

	@media (max-width: 640px) {
		.time-grid { --gutter: 2.5rem; height: clamp(20rem, calc(100dvh - 22rem), 40rem); }
		.hours span { right: .3rem; }
		/* Sept colonnes d'une quarantaine de pixels : le nom seul, l'horaire est dans le panneau. */
		.time-grid:not(.single) .event { padding: .15rem .2rem; font-size: .65rem; hyphens: auto; }
		.time-grid:not(.single) .chip { padding: 1px 3px; font-size: .6rem; text-overflow: clip; }
		.time-grid:not(.single) .detail { display: none; }
	}
</style>
