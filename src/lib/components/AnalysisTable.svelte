<script lang="ts">
	// Où en sont les prises : un groupe, un morceau ou une prise par ligne, une analyse par colonne, à cocher
	// pour lancer ce qui manque. Partagé par /admin/analyses et /group/analyses.
	import { invalidate } from '$app/navigation'
	import AnalysisLaunch from '$lib/components/AnalysisLaunch.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { ANALYSIS_LABELS, ANALYSIS_MODES, type AnalysisKind, type AnalysisStatus, type Level, type Statuses, type Tallies } from '$lib/analyses'

	let { table, kinds, pace, path, hrefOf, openTakes, limited = false }: {
		table: {
			level: Level; group: { id: number } | null; song: { id: number } | null
			rows: { id: number; name: string; takes: number; tallies: Tallies; statuses: Statuses | null }[]
		}
		kinds: readonly AnalysisKind[]
		pace: Partial<Record<AnalysisKind, number>>
		/** Du plus large au tableau affiché, qui n'a pas d'adresse. */
		path: { name: string; href?: string }[]
		hrefOf: (id: number) => string
		/** Les pages des prises s'ouvrent à qui regarde. */
		openTakes: boolean
		/** Admin d'un groupe : ni priorité, ni date, ni « tout refaire ». */
		limited?: boolean
	} = $props()

	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`

	// Une sélection ne vaut que pour le tableau où elle a été faite.
	const view = $derived(`${table.group?.id}/${table.song?.id}`)
	let picked = $state<{ view: string; ids: number[] }>({ view: '', ids: [] })
	const chosen = $derived(picked.view === view ? table.rows.filter((row) => picked.ids.includes(row.id)) : [])
	const allChosen = $derived(chosen.length > 0 && chosen.length === table.rows.length)
	const pick = (ids: number[]) => (picked = { view, ids })
	const toggle = (id: number, on: boolean) => pick(on ? [...chosen.map((row) => row.id), id] : chosen.map((row) => row.id).filter((other) => other !== id))
	const NOUNS = { groups: ['groupe', 'groupes'], songs: ['morceau', 'morceaux'], takes: ['prise', 'prises'] } as const
	const selection = $derived(plural(chosen.length, NOUNS[table.level][0], NOUNS[table.level][1]))

	let launching = $state(false)
	let notice = $state<string | null>(null)
	function launched(count: number) {
		launching = false
		notice = `${plural(count, 'lancement ajouté', 'lancements ajoutés')}, en haut de la page.`
		pick([])
		void invalidate('analyses')
	}

	/** D'office ou à la demande : dit seulement quand le tableau mêle les deux. */
	const modes = $derived(ANALYSIS_MODES
		.map(({ label, kinds: all }) => ({ label, kinds: kinds.filter((kind) => all.includes(kind)) }))
		.filter((mode) => mode.kinds.length))
	const modeOpenedBy = (kind: AnalysisKind) => (modes.length > 1 ? modes.find((mode) => mode.kinds[0] === kind)?.label : undefined)

	const STATUS: Record<AnalysisStatus, string> = {
		done: 'Fait', old: 'Ancien calcul', todo: 'À faire', failed: 'Sans résultat', busy: 'En cours', none: '–'
	}
</script>

{#if path.length}
	<nav class="path" aria-label="Sélection">
		{#each path as { name, href }, i (i)}
			{#if i}<Icon name="chevron-right" size="0.8rem" />{/if}
			{#if href}<a {href} data-sveltekit-noscroll>{name}</a>{:else}<span>{name}</span>{/if}
		{/each}
	</nav>
{/if}

{#if notice}<p class="message-success" role="status">{notice}</p>{/if}

{#if !table.rows.length}
	<p class="empty">Aucune prise ici.</p>
{:else}
	<label class="all">
		<input type="checkbox" checked={allChosen} indeterminate={chosen.length > 0 && !allChosen}
			onchange={(e) => pick(e.currentTarget.checked ? table.rows.map((row) => row.id) : [])} />
		Tout sélectionner
	</label>
	<div class="table-scroll">
		<table class="data-table">
			<thead>
				{#if modes.length > 1}
					<tr class="modes">
						<td colspan="2"></td>
						{#each modes as { label, kinds: own } (label)}<th colspan={own.length} scope="colgroup">{label}</th>{/each}
					</tr>
				{/if}
				<tr>
					<th aria-label="Choisir"></th>
					<th>{table.level === 'groups' ? 'Groupe' : table.level === 'songs' ? 'Morceau' : 'Prise'}</th>
					{#each kinds as kind (kind)}<th>{ANALYSIS_LABELS[kind]}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each table.rows as row (row.id)}
					<tr>
						<td class="check"><input type="checkbox" checked={chosen.includes(row)} aria-label="Choisir {row.name}" onchange={(e) => toggle(row.id, e.currentTarget.checked)} /></td>
						<td class="name">
							{#if table.level === 'takes'}{#if openTakes}<a href="/recording/{row.id}">{row.name}</a>{:else}<strong>{row.name}</strong>{/if}
							{:else}
								<a href={hrefOf(row.id)} data-sveltekit-noscroll>{row.name}</a>
								<small>{plural(row.takes, 'prise')}</small>
							{/if}
						</td>
						{#each kinds as kind (kind)}
							{@const { done, missing, old } = row.tallies[kind]}
							{@const mode = modeOpenedBy(kind)}
							{#if mode}<td class="mode">{mode}</td>{/if}
							<td data-label={ANALYSIS_LABELS[kind]} class="cell" class:complete={done > 0 && !missing} class:lacking={missing > 0}>
								{#if row.statuses}{STATUS[row.statuses[kind]]}
								{:else if missing}{done} sur {done + missing}{#if old}{' '}<small title="Déjà analysées, par un calcul amélioré depuis">· {old} à refaire</small>{/if}
								{:else if done}<Icon name="check" size="0.85rem" /> {done}
								{:else}–{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if chosen.length}
		<div class="bar">
			<span>{selection}</span>
			<button class="btn btn-ghost btn-sm" onclick={() => pick([])}>Désélectionner</button>
			<button class="btn btn-primary" onclick={() => (launching = true)}>Analyser</button>
		</div>
	{/if}
{/if}

{#if launching && chosen.length}
	<AnalysisLaunch {selection} level={table.level} rows={chosen} {kinds} {limited} {pace} onLaunched={launched} onClose={() => (launching = false)} />
{/if}

<style>
	.path { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin-bottom: var(--space-3); font-size: var(--text-sm); }
	.path span { font-weight: 600; }
	.all { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 34px; font-size: var(--text-sm); cursor: pointer; }
	.check { width: 2.25rem; }
	.modes > * { padding-bottom: var(--space-1); border-bottom: none; }
	.modes th { color: var(--color-text); font-size: var(--text-sm); text-transform: none; }
	/* Le même titre, dans la carte d'une ligne au téléphone, où l'en-tête n'est plus là. */
	.mode { display: none; }
	.name a { font-weight: 600; }
	.name small { display: block; font-size: var(--text-xs); color: var(--color-text-muted); }
	.cell { font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--color-text-muted); }
	.cell.complete { color: var(--color-success-text); }
	.cell.lacking { color: var(--color-text); font-weight: 600; }
	.cell small { font-size: var(--text-xs); font-weight: 400; color: var(--color-text-muted); }

	.bar {
		position: sticky;
		bottom: calc(var(--footer-actions-h) + var(--mini-player-h));
		z-index: 5;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-top: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-bg);
		box-shadow: var(--shadow-popover);
		font-size: var(--text-sm);
	}
	.bar span { margin-right: auto; font-weight: 600; }

	@media (max-width: 640px) {
		.name { flex: 1; }
		.check { width: auto; }
		.mode { display: block; flex: 1 1 100%; margin-top: var(--space-1); font-weight: 600; }
		.cell { flex: 1 1 100%; white-space: normal; }
	}
</style>
