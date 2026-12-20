<script lang="ts">
	import type { Snippet } from 'svelte'
	import { formatDateOnly } from '$lib/date'
	import { locationDetails, type Coords, type GroupPlace } from '$lib/places'
	import { sessionTypeLabel, type SessionType } from '$lib/types'
	import Icon from './Icon.svelte'

	let { date, time, type, title, groupName, location, place, coords, photoUrl, veil, stats, actions }: {
		date: string; time: string | null; type: SessionType; title: string | null; groupName: string | null
		location: string | null; place: GroupPlace | null; coords: Coords | null
		photoUrl: string | null; veil: number; stats: string | null; actions?: Snippet
	} = $props()
	const day = $derived(date && formatDateOnly(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
	const details = $derived(location ? locationDetails(location, place, coords) : null)
</script>

<header class="sleeve" class:photo={photoUrl} style:--veil={veil / 100}>
	{#if photoUrl}
		<img src={photoUrl} alt="" />
	{:else}
		<div class="disc" aria-hidden="true"><span>{groupName}</span></div>
	{/if}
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
	.sleeve {
		position: relative; isolation: isolate; overflow: hidden; background: #351e38; color: #fff6ea;
		border-radius: 1rem; padding: clamp(1.15rem, 3vw, 2rem); overflow-wrap: anywhere;
	}
	img, .sleeve::before { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -2; }
	.sleeve::before { content: ''; z-index: -1; background: linear-gradient(90deg, #351e38 25%, #351e38de 50%, transparent 79%); }
	.photo::before { background: linear-gradient(100deg, rgb(20 16 15 / var(--veil)), rgb(20 16 15 / calc(var(--veil) * .55))); }
	.photo { text-shadow: 0 1px 5px #140d0d; }
	.disc {
		position: absolute; width: clamp(17rem, 42%, 32rem); aspect-ratio: 1; top: 50%; right: -4%;
		transform: translateY(-50%) rotate(-18deg); border-radius: 50%; z-index: -2;
		background: repeating-radial-gradient(#fff1 0 1px, transparent 1px 4px),
			conic-gradient(#151315, #494142, #151315 27%, #191519 50%, #504042, #171316 78%, #151315);
		box-shadow: 0 0 0 4px #18141a, 0 0 0 14px #f4ba72, 0 0 0 23px #d66445,
			0 0 0 32px #aa4351, 0 0 0 42px #753450, 0 0 0 55px #512742;
	}
	.disc span {
		position: absolute; inset: 30%; border-radius: 50%; padding: 8% 5% 0; text-align: center;
		background: radial-gradient(circle,#231a24 4%,transparent 4.5%),linear-gradient(155deg,#ffcc87 45%,#fe8251 45% 65%,#e35e36 65%);
		font: bold .7rem monospace; color: #452039; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
	}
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
		.disc { width: 13rem; right: -5.8rem; top: 26%; }
		.disc span { font-size: 0; }
		.sleeve:not(.photo)::before { background: linear-gradient(0deg,#351e38 5%,transparent 80%),linear-gradient(90deg,#351e38 20%,#351e38bd 58%,transparent); }
		h1 { max-width: 77%; }
		.actions span { flex-basis: 100%; order: -1; }
		.actions :global(.mh-secondary) { width: 44px; height: 44px; padding: 0; justify-content: center; }
		.actions :global(.mh-label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	}
</style>
