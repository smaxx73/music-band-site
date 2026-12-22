<script lang="ts">
	import { groupAttendance, summarizeAttendance, type AttendanceMember } from '$lib/attendance'
	import { formatDateOnly } from '$lib/date'
	import { SESSION_PHOTO_VEIL } from '$lib/session-photo'
	import { sessionTypeLabel, type SessionType } from '$lib/types'
	import AvatarStack from './AvatarStack.svelte'
	import Icon from './Icon.svelte'
	import SleeveBackdrop from './SleeveBackdrop.svelte'

	// Une session à venir dans la liste : le bandeau de sa fiche, en réduction. On reconnaît
	// ce qu'on va ouvrir. Toute la carte mène à la session. La prochaine se voit en grand.
	let { href, date, type, title, time, location, until, stats, groupName, groupLogo = null, photo, members, featured = false }: {
		href: string; date: string; type: SessionType; title: string | null
		time: string | null; location: string | null
		/** « Demain », « Dans 5 jours ». */
		until: string
		/** Ses prises, si le jour même en a déjà. */
		stats: string | null
		groupName: string | null
		groupLogo?: string | null
		photo: { url: string; veil: number } | null
		/** Qui vient, si la question a été posée. */
		members: (AttendanceMember & { avatar_version: number | null })[]
		featured?: boolean
	} = $props()

	const day = $derived(formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long' }))
	const groups = $derived(groupAttendance(members))
	const people = $derived(
		(['present', 'maybe', 'pending', 'absent'] as const).flatMap((state) => groups[state].map((m) => ({ ...m, state })))
	)
</script>

<article class="sleeve-banner card" class:featured class:photo>
	<!-- Une carte porte plus de texte sur moins de place que la fiche : le voile y est plus dense. -->
	<SleeveBackdrop photoUrl={photo?.url ?? null} veil={Math.max(photo?.veil ?? SESSION_PHOTO_VEIL.default, 80)} {groupName} {groupLogo} {type} />
	<div class="top">
		<span class="type session-type-{type}">{sessionTypeLabel(type)}</span>
		<span class="until">{until}</span>
	</div>
	<h3><a {href} class:day={!title}>{title ?? day}</a></h3>
	<p class="meta">
		{#if title}<span class="day"><Icon name="calendar" /> {day}</span>{/if}
		{#if time}<span><Icon name="clock" /> {time}</span>{/if}
		{#if location}<span><Icon name="pin" /> {location}</span>{/if}
		{#if stats}<span><Icon name="waveform" /> {stats}</span>{/if}
	</p>
	{#if people.length}
		<div class="people">
			<AvatarStack {people} max={featured ? 8 : 6} />
			<span>{summarizeAttendance(members)}</span>
		</div>
	{/if}
</article>

<style>
	.card { display: flex; flex-direction: column; height: 100%; padding: 1.1rem 1.25rem; --stack-ring: var(--sleeve-text); }
	/* En petit, le vinyle recule : il décore, le titre passe devant. */
	.card:not(.featured) :global(.disc) { right: -22%; }
	.card:not(.featured) :global(.disc.has-logo) { right: -5rem; }
	.photo { text-shadow: 0 1px 5px var(--sleeve-ink); }
	/* À gauche tous les deux : à droite, la pastille couvrirait le logo du vinyle. */
	.top { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; }
	.type {
		padding: .15rem .55rem; border-radius: var(--radius-pill); background: var(--type-bg); color: var(--type-text);
		font-size: var(--text-xs); font-weight: 700; letter-spacing: .06em; text-transform: uppercase; text-shadow: none;
	}
	.until { padding: .15rem .65rem; border-radius: var(--radius-pill); background: var(--sleeve-glass); font-size: var(--text-sm); font-weight: 700; }
	h3 { margin: .8rem 0 .4rem; max-width: 78%; font-size: var(--text-xl); line-height: 1.12; letter-spacing: -.025em; text-wrap: balance; }
	.featured { padding: clamp(1.15rem, 3vw, 1.75rem); }
	.featured h3 { font-size: clamp(1.6rem, 4vw, 2.3rem); max-width: 68%; }
	h3 a { color: inherit; text-decoration: none; }
	h3 a::after { content: ''; position: absolute; inset: 0; border-radius: 1rem; }
	h3 a:focus-visible { outline: none; }
	h3 a:focus-visible::after { outline: 2px solid var(--sleeve-focus); outline-offset: -4px; }
	.day { display: inline-block; }
	.day::first-letter { text-transform: uppercase; }
	.meta, .meta span { display: flex; align-items: center; flex-wrap: wrap; gap: .3rem .9rem; margin: 0; font-size: var(--text-sm); }
	.meta span { gap: .35rem; min-width: 0; text-shadow: 0 1px 4px var(--sleeve-ink); }
	.people { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem .8rem; margin-top: auto; padding-top: .9rem; font-size: var(--text-sm); }
	@media (hover: hover) { .card:hover h3 a { text-decoration: underline; text-decoration-thickness: 2px; } }
	@media (max-width: 640px) {
		h3, .featured h3 { max-width: 78%; }
		.card:not(.featured) :global(.disc.has-logo) { right: -3.6rem; }
	}
</style>
