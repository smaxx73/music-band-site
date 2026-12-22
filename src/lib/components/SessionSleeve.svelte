<script lang="ts">
	import type { Snippet } from 'svelte'
	import { formatDateOnly } from '$lib/date'
	import { locationDetails, type Coords, type GroupPlace } from '$lib/places'
	import { sessionTypeLabel, type SessionType } from '$lib/types'
	import Icon from './Icon.svelte'
	import SleeveBackdrop from './SleeveBackdrop.svelte'
	import SleeveBanner from './SleeveBanner.svelte'

	let { date, time, type, title, groupName, groupLogo = null, location, place, coords, photoUrl, veil, actions }: {
		date: string; time: string | null; type: SessionType; title: string | null; groupName: string | null; groupLogo?: string | null
		location: string | null; place: GroupPlace | null; coords: Coords | null
		photoUrl: string | null; veil: number; actions?: Snippet
	} = $props()
	const day = $derived(date && formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
	const details = $derived(location ? locationDetails(location, place, coords) : null)
</script>

<SleeveBanner
	compact
	shadow={!!photoUrl}
	kicker={[sessionTypeLabel(type), groupName].filter(Boolean).join(' · ')}
	title={title || day || sessionTypeLabel(type)}
	{actions}
>
	{#snippet backdrop()}<SleeveBackdrop {photoUrl} {veil} {groupName} {groupLogo} {type} />{/snippet}
	{#snippet meta()}
		<span class="facts">
			{#if title && day}<span><Icon name="calendar" /> {day}</span>{/if}
			{#if time}<span><Icon name="clock" /> {time}</span>{/if}
			{#if location}
				<span><Icon name="pin" />
					{#if details?.map}
						<a href={details.map} target="_blank" rel="noopener noreferrer" title={details.address ?? 'Voir sur la carte'}>{location}</a>
					{:else}{location}{/if}
				</span>
			{/if}
		</span>
	{/snippet}
</SleeveBanner>

<style>
	.facts, .facts span { display: flex; align-items: center; flex-wrap: wrap; gap: .55rem 1rem; }
	.facts span { gap: .35rem; min-width: 0; text-shadow: 0 1px 4px var(--sleeve-ink), 0 0 8px var(--sleeve-ink); }
	/* S'arrête avant l'étiquette du vinyle, où se lit le logo. */
	@media (min-width: 641px) { .facts { max-width: 64%; } }
	.facts a { color: inherit; text-decoration: underline dotted; }
</style>
