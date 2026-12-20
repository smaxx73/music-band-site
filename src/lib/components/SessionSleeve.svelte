<script lang="ts">
	import type { Snippet } from 'svelte'
	import { formatDateOnly } from '$lib/date'
	import { locationDetails, type Coords, type GroupPlace } from '$lib/places'
	import { sessionTypeLabel, type SessionType } from '$lib/types'
	import Icon from './Icon.svelte'
	import SleeveBackdrop from './SleeveBackdrop.svelte'

	let { date, time, type, title, groupName, location, place, coords, photoUrl, veil, stats, actions }: {
		date: string; time: string | null; type: SessionType; title: string | null; groupName: string | null
		location: string | null; place: GroupPlace | null; coords: Coords | null
		photoUrl: string | null; veil: number; stats: string | null; actions?: Snippet
	} = $props()
	const day = $derived(date && formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
	const details = $derived(location ? locationDetails(location, place, coords) : null)
</script>

<header class="sleeve-banner" class:photo={photoUrl}>
	<SleeveBackdrop {photoUrl} {veil} {groupName} />
	<div class="kicker">{sessionTypeLabel(type)}{#if groupName}{' · '}{groupName}{/if}</div>
	<h1>{title || day || sessionTypeLabel(type)}</h1>
	<div class="meta">
		{#if title && day}<span><Icon name="calendar" /> {day}</span>{/if}
		{#if time}<span><Icon name="clock" /> {time}</span>{/if}
		{#if location}
			<span><Icon name="pin" />
				{#if details?.map}
					<a href={details.map} target="_blank" rel="noopener noreferrer" title={details.address ?? 'Voir sur la carte'}>{location}</a>
				{:else}{location}{/if}
			</span>
		{/if}
	</div>
	<div class="actions">
		{@render actions?.()}
		{#if stats}<span>{stats}</span>{/if}
	</div>
</header>

<style>
	.photo { text-shadow: 0 1px 5px #140d0d; }
	.kicker { font-weight: 700; font-size: .75rem; letter-spacing: .12em; text-transform: uppercase; color: #ffdab7; }
	h1 { margin: .7rem 0 1rem; color: inherit; font-size: clamp(1.6rem, 4vw, 2.6rem); line-height: 1.06; letter-spacing: -.04em; max-width: 62%; text-wrap: balance; }
	.meta, .meta span, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: .55rem 1rem; font-size: var(--text-sm); }
	.meta span { gap: .35rem; min-width: 0; }
	.meta a { color: inherit; text-decoration: underline dotted; }
	.actions { margin-top: 1.25rem; gap: .5rem; }
	.actions:empty { display: none; }
	.actions :global(.mh-secondary) { color: inherit; background: #21152399; order: 2; border: 1px solid #fff4; }
	.actions :global(.mh-secondary:hover) { background: #211523; }
	.actions span, .meta span { text-shadow: 0 1px 4px #1d0f1b, 0 0 8px #1d0f1b; }
	.actions span { margin-right: .5rem; }
	@media (max-width: 640px) {
		h1 { max-width: 77%; }
		.actions span { flex-basis: 100%; order: -1; }
		.actions :global(.mh-secondary) { width: 44px; height: 44px; padding: 0; justify-content: center; }
		.actions :global(.mh-label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	}
</style>
