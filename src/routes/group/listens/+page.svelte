<script lang="ts">
	import type { PageData } from './$types'
	import { formatDateOnly, nearDayLabel } from '$lib/date'
	import Avatar from '$lib/components/Avatar.svelte'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import { recordingHref } from '$lib/recording-origin'

	let { data }: { data: PageData } = $props()

	// Au-delà, la pile de photos s'arrête sur « +n » : les noms restent écrits à côté.
	const AVATARS_SHOWN = 5

	function dayLabel(day: string) {
		return nearDayLabel(day)?.toLowerCase() ?? formatDateOnly(day, { day: 'numeric', month: 'short' })
	}

	type Listener = PageData['recordings'][number]['listeners'][number]

	// « Julie, Marc (aujourd'hui) · Thomas (hier) » : le jour une fois par groupe de noms,
	// plutôt que répété après chacun.
	function byDay(listeners: Listener[]): { day: string; names: string }[] {
		const days: { day: string; names: string[] }[] = []
		for (const listener of listeners) {
			const last = days.at(-1)
			if (last && last.day === listener.last_day) last.names.push(listener.name)
			else days.push({ day: listener.last_day, names: [listener.name] })
		}
		return days.map((d) => ({ day: dayLabel(d.day), names: d.names.join(', ') }))
	}
</script>

<svelte:head>
	<title>Écoutes des prises</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/group">Infos du groupe</a> /
		<span>Écoutes des prises</span>
	</nav>

	<div class="listens-head">
		<div>
			<p class="kicker">{data.groupName ? `${data.groupName} · ` : ''}réservé aux admins du groupe</p>
			<h1>Écoutes des prises</h1>
		</div>
		<p class="scope">Les {data.limit} prises écoutées le plus récemment</p>
	</div>

	<p class="privacy">
		Les membres ne voient que le nombre d'auditeurs d'une prise. Les noms ne se lisent qu'ici.
	</p>

	{#if data.recordings.length === 0}
		<EmptyState
			icon="headphones"
			title="Aucune écoute pour l'instant"
			text="Une écoute compte dès 30 secondes lues d'une prise, ou la moitié d'une prise courte : une par membre et par jour."
		/>
	{:else}
		<div class="table-scroll">
			<table class="data-table listens-table">
				<thead>
					<tr>
						<th>Prise</th>
						<th>Session</th>
						<th>Auditeurs</th>
						<th class="total">Total</th>
					</tr>
				</thead>
				<tbody>
					{#each data.recordings as recording (recording.recording_id)}
						<tr>
							<td class="take-cell">
								<span class="take">
									<span class="cover"><SongCover songId={recording.song_id} title={recording.song_title} size={36} coverVersion={recording.song_cover_version} /></span>
									<span class="take-text">
										<a href={recordingHref(recording.recording_id)} class="take-link">{recording.song_title}</a>
										<span class="take-number">Prise {recording.take}</span>
									</span>
								</span>
							</td>
							<td data-label="Session">
								<a href="/sessions/{recording.session_id}" class="session">
									<span class="sheet"><SessionCover date={recording.session_date} type={recording.session_type} /></span>
									{formatDateOnly(recording.session_date, { day: 'numeric', month: 'short', year: 'numeric' })}
								</a>
							</td>
							<td data-label="Auditeurs">
								<span class="listeners">
									<span class="faces" aria-hidden="true">
										{#each recording.listeners.slice(0, AVATARS_SHOWN) as listener (listener.user_id)}
											<span class="face"><Avatar userId={listener.user_id} name={listener.name} version={listener.avatar_version} size="1.6rem" /></span>
										{/each}
										{#if recording.listeners.length > AVATARS_SHOWN}
											<span class="face more">+{recording.listeners.length - AVATARS_SHOWN}</span>
										{/if}
									</span>
									<span class="names">
										{#each byDay(recording.listeners) as group, i (i)}{i > 0 ? ' · ' : ''}{group.names} <span class="day">({group.day})</span>{/each}
									</span>
								</span>
							</td>
							<td class="total" data-label="Total">{recording.listeners.length}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</main>

<style>
	.listens-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		margin-bottom: var(--space-3);
	}

	.listens-head h1 { margin: 0; }

	.kicker {
		margin: 0 0 0.2rem;
		font-size: var(--text-2xs);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-secondary);
	}

	.scope { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }

	.privacy {
		margin: 0 0 var(--space-4);
		padding: 0.6rem 0.9rem;
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-lg);
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.take,
	.session,
	.listeners { display: flex; align-items: center; gap: var(--space-2); }

	.take { gap: var(--space-3); }

	.cover {
		width: 36px;
		height: 36px;
		flex: none;
		display: flex;
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	.take-text { display: flex; flex-direction: column; min-width: 0; }
	.take-link { color: var(--color-text); font-weight: 600; text-decoration: none; }
	.take-link:hover { text-decoration: underline; }
	.take-number { font-size: var(--text-xs); color: var(--color-text-secondary); }

	.session { color: inherit; text-decoration: none; white-space: nowrap; }
	.session:hover { text-decoration: underline; }

	.sheet { width: 30px; height: 30px; flex: none; display: flex; }

	.faces { display: flex; flex: none; padding-left: 0.35rem; }

	/* Pile de photos : chacune mord sur la précédente, cerclée du fond pour s'en détacher. */
	.face {
		display: flex;
		margin-left: -0.35rem;
		border: 2px solid var(--color-bg);
		border-radius: var(--radius-pill);
	}

	.face.more {
		align-items: center;
		justify-content: center;
		min-width: 1.6rem;
		height: 1.6rem;
		padding: 0 0.25rem;
		background: var(--color-chip-bg);
		color: var(--color-text-secondary);
		font-size: var(--text-2xs);
		font-weight: 700;
		box-sizing: content-box;
	}

	.names { font-size: var(--text-xs); color: var(--color-text-secondary); }
	.day { color: var(--color-text-muted); white-space: nowrap; }

	.total { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }

	@media (max-width: 640px) {
		.take-cell { flex-basis: 100%; }
		.listens-table td.total { margin-left: auto; }
	}
</style>
