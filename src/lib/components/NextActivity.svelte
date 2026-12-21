<script lang="ts">
	// La prochaine activité du groupe, en grand : quand, où, qui vient, au programme, et ce
	// qu'il y a à faire maintenant (src/lib/next-activity.ts). Qu'elle ait déjà une session
	// ou seulement sa date dans l'agenda ne se voit pas : c'est la même activité.
	import { groupAttendance, type AttendanceMember, type AttendanceResponse } from '$lib/attendance'
	import { formatDateOnly, relativeDayLabel } from '$lib/date'
	import { formatEventTime } from '$lib/event-time'
	import { activityActions, activityHref, type ActivityMoment } from '$lib/next-activity'
	import { SESSION_PHOTO_VEIL } from '$lib/session-photo'
	import { sessionTypeLabel } from '$lib/types'
	import AttendanceButtons from './AttendanceButtons.svelte'
	import Avatar from './Avatar.svelte'
	import Icon from './Icon.svelte'
	import SleeveBackdrop from './SleeveBackdrop.svelte'

	type Member = AttendanceMember & { avatar_version: number | null }

	let { activity, userId, groupName, onanswer }: {
		activity: Omit<ActivityMoment, 'program_count'> & {
			title: string | null; location: string | null
			start_time: string | null; duration_min: number | null
			members: Member[]
			/** La question « tu viens ? » a été posée, ou quelqu'un y a répondu. */
			asked: boolean
			/** On peut y répondre. */
			open: boolean
			program: string[]
			/** Celle de la session, sinon celle du groupe ; sans aucune, le vinyle. */
			photo: { url: string; veil: number } | null
		}
		userId: number
		groupName: string | null
		onanswer?: () => void
	} = $props()

	const PROGRAM_PREVIEW = 5
	const AVATARS_SHOWN = 8
	// Plus de texte que sur le bandeau d'une session : le voile ne descend pas sous ce qui
	// garde tout lisible, même réglé plus clair pour elle.
	const MIN_VEIL = 85

	const day = $derived(formatDateOnly(activity.date, { weekday: 'long', day: 'numeric', month: 'long' }))
	const time = $derived(formatEventTime(activity.start_time, activity.duration_min))
	const actions = $derived(activityActions({ ...activity, program_count: activity.program.length }))
	const groups = $derived(groupAttendance(activity.members))
	// Dans l'ordre où on les cherche : qui vient, qui hésite, qui se tait, qui manque.
	const people = $derived(
		(['present', 'maybe', 'pending', 'absent'] as const).flatMap((state) => groups[state].map((m) => ({ ...m, state })))
	)
	const STATE_LABELS = { present: 'présent', maybe: 'peut-être', pending: 'sans réponse', absent: 'absent' }
	const names = (members: Member[]) => members.map((m) => m.name).join(', ')

	const summary = $derived.by(() => {
		const { present, maybe, pending } = groups
		const parts: string[] = []
		if (present.length) parts.push(`${present.length} présent${present.length > 1 ? 's' : ''}`)
		if (maybe.length) parts.push(`peut-être : ${names(maybe)}`)
		if (pending.length) parts.push(`${pending.length} sans réponse`)
		return parts.join(' · ')
	})

	const mine = $derived(activity.members.find((m) => m.user_id === userId)?.response ?? null)
	const MINE_LABELS: Record<AttendanceResponse, string> = {
		present: 'Je viens', maybe: 'Peut-être', absent: 'Je ne viens pas'
	}
	// Répondu, les trois boutons se replient sur la réponse ; la toucher les rouvre.
	let changing = $state(false)
</script>

<section class="sleeve-banner next" class:photo={activity.photo} aria-labelledby="next-title">
	<SleeveBackdrop
		photoUrl={activity.photo?.url ?? null}
		veil={Math.max(activity.photo?.veil ?? SESSION_PHOTO_VEIL.default, MIN_VEIL)}
		{groupName}
	/>

	<div class="top">
		<span class="type session-type-{activity.type}">{sessionTypeLabel(activity.type)}</span>
		<span class="when">{relativeDayLabel(activity.date)}</span>
	</div>

	<h2 id="next-title">
		<a href={activityHref(activity)} class:day={!activity.title}>{activity.title ?? day}</a>
	</h2>
	<p class="meta">
		{#if activity.title}<span class="day"><Icon name="calendar" /> {day}</span>{/if}
		{#if time}<span><Icon name="clock" /> {time}</span>{/if}
		{#if activity.location}<span><Icon name="pin" /> {activity.location}</span>{/if}
	</p>

	{#if activity.asked || groups.absent.length}
		<div class="people">
			{#if activity.asked}
				<span class="pile">
					{#each people.slice(0, AVATARS_SHOWN) as person (person.user_id)}
						<span class="person {person.state}" title="{person.name} : {STATE_LABELS[person.state]}">
							<Avatar userId={person.user_id} name={person.name} version={person.avatar_version} size="2.25rem" />
						</span>
					{/each}
					{#if people.length > AVATARS_SHOWN}<span class="more">+{people.length - AVATARS_SHOWN}</span>{/if}
				</span>
			{/if}
			<span class="summary">
				{#if activity.asked && summary}<span>{summary}</span>{/if}
				{#if groups.absent.length}
					<span class="absents"><strong>Absent{groups.absent.length > 1 ? 's' : ''}</strong> {names(groups.absent)}</span>
				{/if}
			</span>
		</div>
	{/if}

	{#if activity.program.length}
		<p class="program">
			<strong>{activity.type === 'concert' ? 'Setlist' : 'Au programme'}</strong>
			{activity.program.slice(0, PROGRAM_PREVIEW).join(' · ')}{#if activity.program.length > PROGRAM_PREVIEW}{' · '}+{activity.program.length - PROGRAM_PREVIEW}{/if}
		</p>
	{/if}

	<div class="actions">
		{#if activity.open}
			{#if mine && !changing}
				<button type="button" class="btn secondary" onclick={() => (changing = true)} title="Changer ma réponse">
					{MINE_LABELS[mine]}
					<Icon name={mine === 'present' ? 'check' : 'pencil'} size="0.9rem" />
				</button>
			{:else}
				<div class="answer">
					{#if !mine}<span>Tu viens ?</span>{/if}
					<AttendanceButtons
						eventId={activity.event_id}
						value={mine}
						onanswer={() => { changing = false; onanswer?.() }}
					/>
				</div>
			{/if}
		{/if}
		{#each actions as action, i (action.label)}
			<a href={action.href} class="btn {i === 0 ? 'main' : 'secondary'}"><Icon name={action.icon} /> {action.label}</a>
		{/each}
	</div>
</section>

<style>
	.next { margin-bottom: 1.75rem; }
	.photo { text-shadow: 0 1px 5px #140d0d; }

	.top { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
	.type {
		padding: .2rem .6rem; border-radius: var(--radius-pill); background: var(--type-bg); color: var(--type-text);
		font-size: var(--text-xs); font-weight: 700; letter-spacing: .06em; text-transform: uppercase; text-shadow: none;
	}
	.when {
		padding: .2rem .7rem; border-radius: var(--radius-pill); background: var(--sleeve-glass);
		font-size: var(--text-sm); font-weight: 700;
	}

	h2 { margin: 1.1rem 0 .6rem; font-size: clamp(1.6rem, 4vw, 2.4rem); line-height: 1.08; letter-spacing: -.035em; max-width: 70%; text-wrap: balance; }
	h2 a { color: inherit; text-decoration: none; }
	/* Toute la carte mène à l'activité ; les commandes passent au-dessus. */
	h2 a::after { content: ''; position: absolute; inset: 0; border-radius: 1rem; }
	h2 a:hover { text-decoration: underline; text-decoration-thickness: 2px; }
	h2 a:focus-visible { outline: none; }
	h2 a:focus-visible::after { outline: 2px solid var(--sleeve-focus); outline-offset: -4px; }
	.day::first-letter { text-transform: uppercase; }
	h2 .day { display: inline-block; }

	p { margin: 0; }
	.meta, .meta span { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem 1rem; font-size: var(--text-sm); }
	.meta span { gap: .35rem; min-width: 0; }

	.people { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem .9rem; margin-top: 1.1rem; }
	.pile { display: flex; align-items: center; }
	.person { position: relative; z-index: 1; display: inline-flex; border-radius: 50%; background: var(--sleeve-bg); box-shadow: 0 0 0 2px var(--sleeve-text); text-shadow: none; }
	.person + .person { margin-left: -.35rem; }
	/* Une réponse se lit au contour : plein, en tirets, ou éteint. Le texte à côté dit tout. */
	.maybe, .pending { box-shadow: none; outline: 2px dashed color-mix(in srgb, var(--sleeve-text) 70%, transparent); outline-offset: -1px; }
	.maybe :global(.avatar) { opacity: .75; }
	.pending { --avatar-bg: transparent; --avatar-fg: var(--sleeve-text); }
	.pending :global(.avatar) { opacity: .6; }
	.absent { box-shadow: 0 0 0 2px color-mix(in srgb, var(--sleeve-text) 33%, transparent); }
	.absent :global(.avatar) { opacity: .4; filter: grayscale(1); }
	.more { margin-left: .4rem; font-size: var(--text-sm); }
	.summary { display: flex; flex-direction: column; font-size: var(--text-sm); }
	.absents { color: #ffd3c4; }

	.program { margin-top: 1.1rem; font-size: var(--text-sm); max-width: 38rem; }
	.program strong { display: block; font-size: var(--text-xs); letter-spacing: .06em; text-transform: uppercase; color: var(--sleeve-kicker); }

	.actions { display: flex; align-items: center; flex-wrap: wrap; gap: .6rem; margin-top: 1.4rem; }
	.actions > * { position: relative; z-index: 1; text-shadow: none; }
	.btn { min-height: 40px; padding-inline: 1rem; border-radius: var(--radius-pill); font-weight: 600; }
	.main { background: var(--sleeve-action); border-color: var(--sleeve-action); color: var(--sleeve-action-text); font-weight: 700; }
	.main:hover { background: var(--sleeve-action-hover); border-color: var(--sleeve-action-hover); }
	.secondary { background: var(--sleeve-glass); border-color: var(--sleeve-edge); color: inherit; }
	.secondary:hover { background: var(--sleeve-glass-hover); }
	.btn:focus-visible { outline-color: var(--sleeve-focus); }
	.answer { display: flex; align-items: center; flex-wrap: wrap; gap: .3rem .6rem; font-size: var(--text-sm); font-weight: 600; color: var(--color-text); }
	.answer > span { color: var(--sleeve-text); }
	.answer :global(.attendance-buttons button) { min-height: 38px; padding-inline: .8rem; }
	.answer :global(.attendance-error) { color: #ffd3c4; }

	@media (max-width: 640px) {
		h2 { max-width: none; }
		.btn { min-height: 44px; flex: 1 1 auto; }
		.answer { flex: 1 0 100%; }
		.answer :global(.attendance-buttons button) { min-height: 42px; }
	}
</style>
