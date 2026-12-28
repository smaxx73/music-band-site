<script lang="ts">
	import type { PageData } from './$types'
	import { invalidateAll } from '$app/navigation'
	import { page } from '$app/state'
	import { formatDateOnly, nearDayLabel } from '$lib/date'
	import Avatar from '$lib/components/Avatar.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import { player } from '$lib/player.svelte'
	import { recordingHref } from '$lib/recording-origin'

	let { data }: { data: PageData } = $props()

	// Au-delà, la pile de photos s'arrête sur « +n » : les noms restent écrits à côté.
	const AVATARS_SHOWN = 3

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

	// ─── Suppression ───────────────────────────────────────────────────────
	// La page est réservée à qui gère le groupe : toutes ses prises lui sont supprimables,
	// ce que l'API vérifie de son côté (`canDeleteGroupContent`).
	let pendingDelete = $state<Take | null>(null)
	let deleting = $state(false)
	let deleteError = $state<{ id: number; message: string } | null>(null)

	const plural = (n: number, one: string) => `${n} ${one}${n > 1 ? 's' : ''}`

	// Une prise peu écoutée peut compter quand même : ce qu'elle porte se dit avant de la supprimer.
	function deleteMessage(take: Take): string {
		const lost = [
			take.comment_count > 0 ? plural(take.comment_count, 'commentaire') : '',
			take.playlist_count > 0 ? `sa place dans ${plural(take.playlist_count, 'playlist')}` : ''
		].filter(Boolean)
		return [
			`La prise ${take.take} de « ${take.song_title} » (${formatDateOnly(take.session_date, { day: 'numeric', month: 'long', year: 'numeric' })}) sera supprimée avec ${['son fichier audio', ...lost].join(', ').replace(/, ([^,]*)$/, ' et $1')}.`,
			take.is_reference ? "C'est une prise de référence du morceau." : '',
			take.share_count > 1
				? `Les ${take.share_count} liens d'écoute publics cesseront de fonctionner.`
				: take.share_count === 1 ? "Le lien d'écoute public cessera de fonctionner." : '',
			'Les autres prises du morceau gardent leur numéro. Cette action est irréversible.'
		].filter(Boolean).join(' ')
	}

	async function deleteTake() {
		const target = pendingDelete
		if (!target || deleting) return
		const id = target.recording_id
		deleting = true
		deleteError = null
		try {
			const res = await fetch(`/api/recordings/${id}`, { method: 'DELETE' })
			if (!res.ok) {
				deleteError = { id, message: (await res.json().catch(() => null))?.error ?? 'Erreur.' }
				return
			}
			// Le fichier n'existe plus : la barre du bas ne doit pas continuer à le réclamer.
			if (player.isRecording(id)) player.close()
			await invalidateAll()
		} catch {
			deleteError = { id, message: 'Erreur réseau.' }
		} finally {
			deleting = false
			pendingDelete = null
		}
	}
</script>

<svelte:head>
	<title>Écoutes des prises</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href="/group?gerer">Gestion du groupe</a> /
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

	<details class="privacy">
		<summary>Les membres ne voient que le nombre d'auditeurs : les noms ne se lisent qu'ici. <span class="more-link">Ce qui est compté</span></summary>
		<p>
			Les écoutes sont enregistrées depuis le 8 novembre 2026, et chaque lecture depuis le 24 décembre :
			avant, un jour d'écoute compte pour une lecture. Les liens d'écoute publics et les vidéos n'y sont pas.
		</p>
	</details>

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
						<th aria-label="Supprimer"></th>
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
										<span class="take-number">Prise {recording.take}{recording.is_reference ? ' · Référence' : ''}</span>
									</span>
								</span>
								{#if deleteError?.id === recording.recording_id}
									<p class="message-error" role="alert">{deleteError.message}</p>
								{/if}
							</td>
							<td class="session-cell">
								<a href="/sessions/{recording.session_id}" class="session">
									<span class="sheet"><SessionCover date={recording.session_date} type={recording.session_type} /></span>
									{formatDateOnly(recording.session_date, { day: 'numeric', month: 'short', year: 'numeric' })}
								</a>
							</td>
							<td class="listeners-cell">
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
							<td class="total members-cell">{recording.listeners.length}</td>
							<td class="total" data-label="Lectures">{recording.plays}</td>
							<td class="action-cell">
								<button
									type="button"
									class="btn btn-ghost btn-sm btn-icon"
									title="Supprimer la prise"
									aria-label="Supprimer la prise {recording.take} de {recording.song_title}"
									onclick={() => (pendingDelete = recording)}
								><Icon name="trash" /></button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	<ConfirmDialog
		open={pendingDelete !== null}
		level="danger"
		title="Supprimer cette prise ?"
		message={pendingDelete ? deleteMessage(pendingDelete) : ''}
		confirmLabel="Supprimer la prise"
		busy={deleting}
		onConfirm={deleteTake}
		onCancel={() => { if (!deleting) pendingDelete = null }}
	/>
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

	.privacy { margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--color-text-secondary); }
	.privacy summary { cursor: pointer; list-style: none; }
	.privacy summary::-webkit-details-marker { display: none; }
	.privacy p { margin: var(--space-2) 0 0; }
	.more-link { color: var(--color-accent-dark); text-decoration: underline; white-space: nowrap; }

	/* Une longue liste à parcourir : lignes plus serrées que les autres tableaux. */
	.listens-table td { padding: 0.35rem 0.5rem; }
	.listens-table th { padding-inline: 0.5rem; }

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

	.faces { display: flex; flex: none; padding-left: 0.6rem; }

	/* Pile de photos : chacune mord sur la précédente, cerclée du fond pour s'en détacher. */
	.face {
		display: flex;
		margin-left: -0.6rem;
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

	.listens-table .action-cell { width: 1%; padding-inline: 0; }
	.take-cell .message-error { margin: .4rem 0 0; }

	/* Une carte en deux rangées : la prise, sa date et la corbeille, puis qui l'a écoutée. Les
	   noms sont écrits : ni photos, ni feuillet, ni nombre de membres en plus. */
	@media (max-width: 640px) {
		.listens-table tr {
			display: grid;
			grid-template: 'take session action' auto 'who plays plays' auto / 1fr auto auto;
			gap: 0.3rem 0.6rem;
			padding: 0.5rem 0.65rem;
			margin-bottom: 0.45rem;
		}
		.listens-table td { padding: 0; }
		.take-cell { grid-area: take; }
		.session-cell { grid-area: session; font-size: var(--text-xs); }
		.listeners-cell { grid-area: who; }
		.listens-table td.total { grid-area: plays; font-size: var(--text-xs); }
		.listens-table td.members-cell, .faces, .sheet { display: none; }
		/* La cible garde ses 44 px, sans agrandir la rangée. */
		.listens-table .action-cell { grid-area: action; width: auto; margin: -0.35rem -0.4rem -0.35rem -0.3rem; }
	}
</style>
