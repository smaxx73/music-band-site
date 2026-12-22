<script lang="ts">
	import { groupAttendance, summarizeAttendance, type AttendanceMember } from '$lib/attendance'
	import { sessionTypeLabel, type SessionType } from '$lib/types'
	import AvatarStack from './AvatarStack.svelte'
	import SessionCover from './SessionCover.svelte'

	// Une date à venir après la prochaine, en une ligne : seule la prochaine a son bandeau, dont
	// la répétition repoussait les sessions passées hors de l'écran.
	let { href, date, type, title, time, location, until, members }: {
		href: string; date: string; type: SessionType; title: string | null
		time: string | null; location: string | null
		/** « Dans 5 jours ». */
		until: string
		/** Qui vient, si la question a été posée. */
		members: (AttendanceMember & { avatar_version: number | null })[]
	} = $props()

	const groups = $derived(groupAttendance(members))
	const people = $derived(
		(['present', 'maybe', 'pending', 'absent'] as const).flatMap((state) => groups[state].map((m) => ({ ...m, state })))
	)
	const details = $derived([title ? sessionTypeLabel(type) : null, time, location].filter(Boolean).join(' · '))
</script>

<a {href} class="row">
	<span class="cover"><SessionCover {date} {type} /></span>
	<span class="title">{title || sessionTypeLabel(type)}</span>
	<span class="until">{until}</span>
	{#if details}<span class="details">{details}</span>{/if}
	{#if people.length}
		<span class="people"><AvatarStack {people} max={5} size="1.4rem" /> {summarizeAttendance(members)}</span>
	{/if}
</a>

<style>
	.row {
		display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; column-gap: .875rem; row-gap: .15rem; align-content: center;
		min-height: 56px; padding: .6rem .625rem; border-radius: var(--radius-xl); color: var(--color-text); text-decoration: none;
	}
	.row:hover { background: var(--color-bg-muted); --stack-ring: var(--color-bg-muted); }
	.cover { grid-row: 1 / span 3; width: 56px; height: 56px; border-radius: var(--radius-lg); overflow: hidden; }
	.title { font-weight: 600; overflow-wrap: anywhere; }
	.until { padding-top: .15rem; font-size: var(--text-sm); color: var(--color-text-secondary); white-space: nowrap; }
	.details, .people { grid-column: 2 / -1; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.people { --stack-overlap: .1rem; display: flex; align-items: center; flex-wrap: wrap; gap: .2rem .6rem; margin-top: .25rem; }
</style>
