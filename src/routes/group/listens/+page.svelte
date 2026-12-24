<script lang="ts">
	import type { PageData } from './$types'
	import { page } from '$app/state'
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

	type Take = PageData['recordings'][number]
	type Listener = Take['listeners'][number]

	// ─── Tri ───────────────────────────────────────────────────────────────
	// Dans l'URL (`?tri=`), comme la vue du fil : il survit à l'aller-retour vers une prise.
	// À lectures égales, la session la plus ancienne passe devant dans « Moins écoutées » : une
	// prise d'hier sans écoute n'a rien d'une prise délaissée.
	const SORTS: { param: string | null; label: string; compare?: (a: Take, b: Take) => number }[] = [
		{ param: null, label: 'Écoutées récemment' }, // l'ordre du serveur
		{ param: 'moins', label: 'Moins écoutées', compare: (a, b) => a.plays - b.plays || a.session_date.localeCompare(b.session_date) },
		{ param: 'plus', label: 'Plus écoutées', compare: (a, b) => b.plays - a.plays }
	]
	const sort = $derived(SORTS.find((s) => s.param === page.url.searchParams.get('tri')) ?? SORTS[0])
	const recordings = $derived(sort.compare ? [...data.recordings].sort(sort.compare) : data.recordings)
	const neverCount = $derived(data.recordings.filter((r) => r.plays === 0).length)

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
		{#if data.recordings.length > 0}
			<p class="scope">
				{data.recordings.length} prise{data.recordings.length > 1 ? 's' : ''}{neverCount > 0 ? `, dont ${neverCount} jamais écoutée${neverCount > 1 ? 's' : ''}` : ''}
			</p>
		{/if}
	</div>

	<p class="privacy">
		Les membres ne voient que le nombre d'auditeurs d'une prise. Les noms et les lectures ne se lisent qu'ici.
		Les écoutes sont enregistrées depuis le 8 novembre 2026, et chaque lecture depuis le 24 décembre :
		avant, un jour d'écoute compte pour une lecture. Les liens d'écoute publics et les vidéos n'y sont pas.
	</p>

	{#if data.recordings.length === 0}
		<EmptyState
			icon="headphones"
			title="Aucune prise pour l'instant"
			text="Les prises du groupe apparaîtront ici avec leurs écoutes : une lecture compte dès 30 secondes, ou la moitié d'une prise courte."
		/>
	{:else}
		<nav class="page-tabs" aria-label="Trier les prises">
			{#each SORTS as s (s.label)}
				<a
					href={s.param ? `/group/listens?tri=${s.param}` : '/group/listens'}
					aria-current={sort === s ? 'page' : undefined}
					data-sveltekit-noscroll
					data-sveltekit-replacestate
				>{s.label}</a>
			{/each}
		</nav>

		<div class="table-scroll">
			<table class="data-table listens-table">
				<thead>
					<tr>
						<th>Prise</th>
						<th>Session</th>
						<th>Auditeurs</th>
						<th class="total">Membres</th>
						<th class="total">Lectures</th>
					</tr>
				</thead>
				<tbody>
					{#each recordings as recording (recording.recording_id)}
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
								{#if recording.listeners.length === 0}
									<span class="never">Jamais écoutée</span>
								{:else}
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
								{/if}
							</td>
							<td class="total" data-label="Membres">{recording.listeners.length}</td>
							<td class="total" data-label="Lectures">{recording.plays}</td>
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

	.never { font-size: var(--text-xs); font-style: italic; color: var(--color-text-secondary); }
	.names { font-size: var(--text-xs); color: var(--color-text-secondary); }
	.day { color: var(--color-text-muted); white-space: nowrap; }

	.total { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }

	@media (max-width: 640px) {
		.take-cell { flex-basis: 100%; }
		.listens-table td.total { font-size: var(--text-xs); }
	}
</style>
