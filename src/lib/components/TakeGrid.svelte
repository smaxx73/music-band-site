<!--
	Grille d'une prise : demander l'analyse, lire en suivant la musique, corriger, enregistrer.
	L'analyse propose ; rien n'est au groupe avant « Garder pour le groupe ».
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import { beforeNavigate } from '$app/navigation'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import GridBarEditor from '$lib/components/GridBarEditor.svelte'
	import GridReference from '$lib/components/GridReference.svelte'
	import GridSections from '$lib/components/GridSections.svelte'
	import GridStructure from '$lib/components/GridStructure.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import Menu from '$lib/components/Menu.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import RecordingGrid from '$lib/components/RecordingGrid.svelte'
	import { formatModifiedAt } from '$lib/date'
	import { gridToChordPro } from '$lib/measured-sheet'
	import {
		activeBar, blankGrid, gridDifference, METERS, meterFrom, needsReview, parseChordSymbol, partSpans, showChord, suggestParts,
		type GridV1
	} from '$lib/recording-grid'
	import type { GridRun, GridState } from '$lib/recording-grid-state'
	import { compareGrids } from '$lib/song-grid'
	import { TEMPO_MAX_BPM, TEMPO_MIN_BPM } from '$lib/tempo'

	let { recordingId, time, duration, playing = false, refresh = 0, follows = false, bpm = null, onseek, onlisten, onpresent, onchanged }: {
		recordingId: number
		time: number
		duration: number
		/** Cette prise joue : une boucle n'a pas à la relancer. */
		playing?: boolean
		/** Change quand il faut relire : pistes séparées parues ou effacées, analyse demandée depuis la feuille. */
		refresh?: number
		/** La feuille du morceau se cale sur cette analyse. */
		follows?: boolean
		/** Tempo mesuré de la prise : le départ proposé à l'analyse. */
		bpm?: number | null
		onseek: (seconds: number) => void
		/** Aller à cet instant et lancer la lecture. */
		onlisten: (seconds: number) => void
		/** Une grille est à l'écran : la bande d'accords n'a plus rien à ajouter. */
		onpresent?: (present: boolean) => void
		/** La grille du groupe, ou l'analyse, n'est plus la même. */
		onchanged?: () => void
	} = $props()

	const base = $derived(`/api/recordings/${recordingId}/grid`)
	let server = $state.raw<GridState | null>(null)
	let error = $state<string | null>(null)
	let busy = $state(false)

	// Le brouillon : ce qu'on retouche, et de quoi revenir en arrière.
	let draft = $state.raw<GridV1 | null>(null)
	let history = $state.raw<GridV1[]>([])
	let draftRun = $state<number | null>(null)
	let selected = $state<string | null>(null)
	let conflict = $state.raw<GridState | null>(null)
	/** Ce qu'on retouche : les sections, ou une mesure. */
	let panel = $state<'sections' | 'bars'>('bars')

	const shown = $derived(draft ?? server?.grid ?? server?.proposal ?? null)
	const isProposal = $derived(!draft && !server?.grid && !!server?.proposal)
	const working = $derived(server?.run && (server.run.state === 'queued' || server.run.state === 'running') ? server.run : null)
	const unnamed = $derived(shown?.parts.filter((part) => part.review === 'suggested').length ?? 0)
	const dirty = $derived(!!draft && (history.length > 0 || draft !== server?.grid))
	$effect(() => onpresent?.(!!shown))

	// Face à la référence du morceau : la même mesure pour la grille du groupe, une proposition ou un brouillon.
	let comparing = $state(false)
	let promoting = $state(false)
	const isReference = $derived(!!server?.grid && !draft && server.reference?.recording?.id === recordingId && server.reference.revision === server.revision)
	const comparison = $derived(shown && server?.reference && !isReference ? compareGrids(shown, server.reference.grid) : null)
	const compared = $derived(comparing ? comparison : null)

	async function call<T>(path: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; status: number; data: Record<string, unknown> }> {
		const response = await fetch(base + path, init).catch(() => null)
		const data = await response?.json().catch(() => null)
		if (response?.ok) return { ok: true, data }
		return { ok: false, status: response?.status ?? 0, data: data ?? { error: 'Le serveur ne répond pas.' } }
	}
	const messageOf = (data: Record<string, unknown>) => typeof data.error === 'string' ? data.error : 'Quelque chose n’a pas marché.'

	async function load() {
		const result = await call<GridState>('')
		if (result.ok) {
			server = result.data
			error = null
			// L'analyse n'a rien donné : un autre tempo ou une grille vide sont ce qui reste.
			if (server.run?.state === 'failed') settingsOpen = true
		} else error = messageOf(result.data)
	}
	onMount(load)
	$effect(() => { if (refresh) untrack(load) })
	const version = $derived(server && `${server.revision}-${server.run?.id}-${server.run?.state}`)
	let known: string | null = null
	$effect(() => {
		if (known !== null && version !== known) onchanged?.()
		known = version
	})

	// L'analyse dure de quelques secondes à une minute ou deux : on la suit tant que l'onglet est visible.
	$effect(() => {
		const run = working
		if (!run) return
		const timer = setInterval(async () => {
			if (document.hidden) return
			const result = await call<GridRun>(`/runs/${run.id}`)
			if (!result.ok && result.status !== 404) return
			const next = result.ok ? result.data : null
			if (next?.state === run.state) return
			if (next && (next.state === 'queued' || next.state === 'running')) server = server && { ...server, run: next }
			else await load()
		}, 1500)
		return () => clearInterval(timer)
	})

	// --- Demander une analyse ---

	let asking = $state(false)
	/** Mesure, tempo et grille vide : repliés tant que l'analyse n'a pas eu besoin d'eux. */
	let settingsOpen = $state(false)
	let meter = $state('4/4')
	let tempo = $state<number | null>(untrack(() => (bpm ? Math.round(bpm * 10) / 10 : null)))

	function analyse(event: SubmitEvent) {
		event.preventDefault()
		return request(meter, tempo)
	}
	/** Mêmes réglages, avec les pistes séparées depuis. */
	const again = () => server?.run && request(server.run.meter, server.run.bpm)

	async function request(meter: string, tempo: number | null) {
		busy = true
		// Le tempo proposé, laissé tel quel, repart à sa valeur exacte.
		const untouched = bpm !== null && tempo === Math.round(bpm * 10) / 10
		const result = await call<GridRun>('/runs', {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ meter, bpm: untouched ? bpm : tempo || null })
		})
		busy = false
		if (!result.ok) { error = messageOf(result.data); return }
		asking = false
		await load()
	}

	async function stop() {
		if (!working) return
		await call(`/runs/${working.id}`, { method: 'DELETE' })
		await load()
	}

	function startBlank() {
		const signature = meterFrom(meter)
		if (!signature || !tempo) return
		asking = false
		edit(blankGrid(Math.round(duration * 1000), Math.round(time * 1000), tempo, signature), null)
	}

	// --- Retoucher ---

	/** Les sections de la nouvelle analyse, posées sur la grille du groupe, qui garde ses mesures. */
	function takeSections() {
		if (!server?.grid || !server.proposal) return
		edit(server.grid, null, 'sections')
		change(suggestParts(server.grid, partSpans(server.proposal)))
	}

	/** Celles de la référence, aux instants de cette prise : elles restent à valider. */
	function takeReferenceSections() {
		if (!shown || !comparison) return
		const { parts } = comparison
		if (draft) panel = 'sections'
		else edit(shown, isProposal ? (server?.run?.id ?? null) : null, 'sections')
		if (draft) change(suggestParts(draft, parts))
	}

	function edit(grid: GridV1, run: number | null, first: 'sections' | 'bars' = 'bars') {
		panel = first
		draft = grid
		draftRun = run
		history = []
		conflict = null
		stopLoop()
		selected = grid.bars[Math.max(0, activeBar(grid.bars, Math.round(time * 1000)))]?.id ?? null
	}
	function change(next: GridV1) {
		if (!draft || next === draft) return
		history = [...history.slice(-99), draft]
		draft = next
		if (!next.bars.some((bar) => bar.id === selected)) selected = next.bars[0]?.id ?? null
	}
	function undo() {
		const last = history.at(-1)
		if (!last) return
		history = history.slice(0, -1)
		draft = last
		if (!last.bars.some((bar) => bar.id === selected)) selected = last.bars[0]?.id ?? null
	}
	function close() {
		draft = null
		history = []
		selected = null
		conflict = null
	}

	async function save(expected = server?.revision ?? 0, document = draft, run = draftRun) {
		if (!document || !server || busy) return
		busy = true
		error = null
		const result = await call<GridState>('', {
			method: 'PATCH', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ source_version: server.source_version, expected_revision: expected, run_id: run, document })
		})
		busy = false
		if (result.ok) {
			server = result.data
			close()
			return
		}
		error = messageOf(result.data)
		if (result.status === 409 && result.data.reason === 'revision' && result.data.state) {
			error = null
			// Partir d'une proposition sans l'avoir retouchée vaut brouillon : on ne la perd pas non plus.
			if (!draft) edit(document, run)
			conflict = result.data.state as GridState
		}
	}
	const gap = $derived(conflict?.grid && draft ? gridDifference(draft, conflict.grid) : null)
	function takeTheirs() {
		server = conflict
		close()
	}

	// --- Répéter une section ---

	let loop = $state.raw<{ id: string; start: number; end: number } | null>(null)
	let before = 0
	function toggleLoop(part: { id: string; start_ms: number; end_ms: number }) {
		if (loop?.id === part.id) return stopLoop()
		// Un peu avant la toute fin du son : au-delà, la lecture s'arrête d'elle-même.
		const inside = time >= part.start_ms / 1000 && time < part.end_ms / 1000 - .3
		loop = { id: part.id, start: part.start_ms / 1000, end: Math.min(part.end_ms / 1000, duration - .3) }
		if (!inside) before = loop.start
		// En pause, répéter sans rien faire entendre passerait pour une panne.
		if (!playing) onlisten(inside ? time : loop.start)
		else if (!inside) onseek(loop.start)
	}
	function stopLoop() { loop = null }
	$effect(() => {
		const now = time
		untrack(() => {
			const last = before
			before = now
			if (!loop || (now >= loop.start - .25 && now < loop.end)) return
			// Sorti en écoutant : on y revient. Sorti en cherchant ailleurs : c'est ailleurs qu'on veut être.
			if (last < loop.end && now >= loop.end && now - last < 1.5) onseek(loop.start)
			else if (Math.abs(now - last) > .01 && last >= loop.start - .25 && last < loop.end) stopLoop()
		})
	})

	// --- Mesures douteuses ---

	const doubtful = $derived(shown?.bars.filter(needsReview).map((bar) => bar.start_ms / 1000) ?? [])
	function nextDoubt() {
		const target = doubtful.find((at) => at > time + .05) ?? doubtful[0]
		if (target !== undefined) onseek(target)
	}

	// --- Versions et copie ---

	let menuOpen = $state(false)
	let versions = $state.raw<{ revision: number; updated_by: string | null; updated_at: string }[] | null>(null)
	let copied = $state<'done' | 'manual' | null>(null)

	async function openVersions() {
		menuOpen = false
		const result = await call<NonNullable<typeof versions>>('/revisions')
		if (result.ok) versions = result.data
		else error = messageOf(result.data)
	}
	async function reopen(revision: number) {
		const result = await call<GridV1>(`/revisions/${revision}`)
		versions = null
		if (result.ok) edit(result.data, null)
		else error = messageOf(result.data)
	}
	const chordPro = $derived(copied === 'manual' && shown ? gridToChordPro(shown) : '')
	async function copy() {
		menuOpen = false
		if (!shown) return
		try {
			await navigator.clipboard.writeText(gridToChordPro(shown))
			copied = 'done'
			setTimeout(() => { if (copied === 'done') copied = null }, 4000)
		} catch { copied = 'manual' }
	}

	// --- Ne pas perdre un brouillon ---

	let leaving = $state<(() => void) | null>(null)
	let allowed = false
	beforeNavigate((navigation) => {
		if (!dirty || allowed) return
		navigation.cancel()
		// Onglet fermé : c'est le navigateur qui pose la question.
		if (navigation.willUnload) return
		const target = navigation.to?.url
		leaving = () => { allowed = true; if (target) void import('$app/navigation').then(({ goto }) => goto(target)) }
	})
	const cancelEdit = () => { if (dirty) leaving = close; else close() }
</script>

{#snippet settings()}
	<form class="ask" onsubmit={analyse}>
		{#if server?.grid || server?.proposal}
			{@render fields()}
			<button class="btn btn-primary" disabled={busy}>Refaire l’analyse</button>
			<button type="button" class="btn-link btn-link-muted" onclick={() => (asking = false)}>Annuler</button>
		{:else}
			<button class="btn btn-primary" disabled={busy}>Analyser la prise</button>
			<details bind:open={settingsOpen}>
				<summary>Réglages : {meter}, {tempo ? `${String(tempo).replace('.', ',')} BPM` : 'tempo inconnu'}</summary>
				<div>{@render fields()}</div>
			</details>
		{/if}
	</form>
{/snippet}

{#snippet fields()}
		<label>Mesure
			<select class="form-input" bind:value={meter}>
				{#each METERS as option (option.label)}<option value={option.label}>{option.label}</option>{/each}
			</select>
		</label>
		<label>Tempo
			<input class="form-input" type="number" min={TEMPO_MIN_BPM} max={TEMPO_MAX_BPM} step="any" placeholder="inconnu" bind:value={tempo}
				oninvalid={() => (settingsOpen = true)} />
		</label>
		<button type="button" class="btn-link" disabled={!tempo || !duration} title={tempo ? undefined : 'Il faut un tempo'} onclick={startBlank}>Partir de mesures vides</button>
		<p class="hint">Les mesures vides se remplissent à la main. La première se place à la position du lecteur.</p>
{/snippet}

<section class="take-grid" aria-label="Analyse de la prise">
	<header>
		<h2>Analyse de la prise
			{#if draft}<span>· en cours de modification</span>
			{:else if isProposal}<span>· proposée automatiquement, à vérifier à l’oreille</span>
			{:else if server?.grid && server.updated_at}<span>· {formatModifiedAt(server.updated_at).toLowerCase()}{server.updated_by ? ` par ${server.updated_by}` : ''}</span>{/if}
		</h2>
		{#if unnamed && !draft && !isProposal}
			<button class="btn-link" onclick={() => shown && edit(shown, isProposal ? (server?.run?.id ?? null) : null, 'sections')}>{unnamed} section{unnamed > 1 ? 's' : ''} à valider</button>
		{/if}
		{#if shown?.key.symbol && !draft}<span class="key">Tonalité {showChord(shown.key.symbol)}</span>{/if}
		{#if draft}
			<label class="key">Tonalité <input class="form-input" type="text" maxlength="16" value={draft.key.symbol ?? ''}
				onchange={(e) => { const symbol = parseChordSymbol(e.currentTarget.value); if (symbol !== undefined && draft) change({ ...draft, key: { symbol, review: 'edited' } }) }} /></label>
		{/if}
		{#if shown && !draft}
			<div class="actions">
				{#if isProposal}
					<button class="btn btn-primary btn-sm" disabled={busy} onclick={() => save(server?.revision ?? 0, server?.proposal ?? null, server?.run?.id ?? null)}>Garder pour le groupe</button>
					<button class="btn btn-secondary btn-sm" onclick={() => server?.proposal && edit(server.proposal, server.run?.id ?? null, unnamed ? 'sections' : 'bars')}>
						{#if !unnamed}<Icon name="pencil" size="0.8rem" />{/if} {unnamed ? `Vérifier ${unnamed > 1 ? `les ${unnamed} sections` : 'la section'}` : 'Corriger'}</button>
				{:else}
					<button class="btn btn-secondary btn-sm" onclick={() => server?.grid && edit(server.grid, null)}><Icon name="pencil" size="0.8rem" /> Corriger</button>
				{/if}
				<Menu bind:open={menuOpen}>
					{#snippet trigger(menu)}
						<button {...menu} class="btn btn-ghost btn-sm btn-icon" aria-label="Autres actions sur l’analyse"><Icon name="more" /></button>
					{/snippet}
					<button class="menu-item" role="menuitem" onclick={copy}><Icon name="sheet" /> Copier pour la feuille de répétition</button>
					<button class="menu-item" role="menuitem" disabled={!!working} onclick={() => { menuOpen = false; asking = true }}><Icon name="waveform" /> Refaire l’analyse</button>
					{#if server?.grid && server.reference && !isReference && !unnamed}
						<button class="menu-item" role="menuitem" onclick={() => { menuOpen = false; promoting = true }}><Icon name="check" /> En faire les accords décidés</button>
					{/if}
					{#if (server?.revision ?? 0) > 1}
						<button class="menu-item" role="menuitem" onclick={openVersions}><Icon name="clock" /> Versions précédentes</button>
					{/if}
				</Menu>
			</div>
		{/if}
	</header>

	{#if error}<p class="message-error">{error} {#if !server}<button class="btn-link" onclick={load}>Réessayer</button>{/if}</p>{/if}
	{#if copied === 'done'}<p class="message-info" role="status">Copié : à coller dans un bloc « Paroles et accords » de la feuille de répétition.</p>{/if}
	{#if copied === 'manual'}
		<label class="manual">Copie ce texte
			<textarea class="form-input" rows="6" readonly value={chordPro} onfocus={(e) => e.currentTarget.select()}></textarea>
		</label>
	{/if}

	{#if !server}
		{#if !error}<p class="loading" role="status"><span class="spinner"></span> Chargement de l’analyse…</p>{/if}
	{:else}
		{#if working}
			<p class="loading" role="status"><span class="spinner"></span>
				{working.state === 'queued' ? 'En attente d’une autre analyse…' : 'Analyse en cours…'}
				<button class="btn-link btn-link-muted" onclick={stop}>Arrêter</button>
			</p>
		{:else if server.run?.state === 'failed' && !draft}
			<p class="message-error">{server.run.error}</p>
		{/if}
		{#if server.stale && !draft}
			<p class="message-info">Le son de la prise a changé depuis : l’analyse peut être décalée.</p>
		{/if}
		{#if server.grid && server.proposal && !draft && !working}
			<p class="message-info">Une nouvelle analyse est prête. Celle que le groupe a gardée n’a pas bougé.
				<button class="btn-link" onclick={() => server?.proposal && edit(server.proposal, server.run?.id ?? null)}>Voir la proposition</button>
				{#if server.proposal.parts.length}<button class="btn-link" onclick={takeSections}>N’en prendre que les sections</button>{/if}</p>
		{/if}
		{#if conflict}
			<div class="message-info conflict" role="alert">
				<p><strong>{conflict.updated_by ?? 'Quelqu’un'} a corrigé cette analyse entre-temps.</strong>
					{#if gap}{gap.bars} mesure{gap.bars > 1 ? 's' : ''} et {gap.parts} section{gap.parts > 1 ? 's' : ''} diffèrent.{/if}
					La version écartée restera dans les versions précédentes si elle était enregistrée.</p>
				<button class="btn btn-secondary btn-sm" disabled={busy} onclick={() => { const now = conflict!; server = now; conflict = null; void save(now.revision) }}>Garder la mienne</button>
				<button class="btn btn-secondary btn-sm" disabled={busy} onclick={takeTheirs}>Prendre la sienne</button>
			</div>
		{/if}

		{#if server.stems_unused && shown && !draft && !working && !asking && !isReference}
			<p class="message-info">Les pistes de cette prise sont séparées : une nouvelle analyse peut être plus juste.{#if server.grid}{' '}Celle que le groupe a gardée ne changera pas d’elle-même.{/if}
				<button class="btn-link" disabled={busy} onclick={again}>Refaire l’analyse avec les pistes</button></p>
		{/if}

		{#if !draft && !working && (asking || !shown)}
			{#if !shown}<p class="intro">Ce que BandStash entend dans cette prise : ses mesures, ses accords, ses couplets et ses refrains. C’est ce qui permet à la feuille de suivre la lecture, et de comparer les prises. Quelques secondes suffisent, le groupe corrige ensuite.</p>{/if}
			{@render settings()}
		{/if}

		{#if server.grid && !server.grid.parts.length && !server.proposal && !draft && !working && !asking}
			<p class="hint foot top">Pas encore de sections. <button class="btn-link" onclick={() => (asking = true)}>Refaire l’analyse pour en proposer</button></p>
		{/if}

		{#if shown}
			{#if !draft}<p class="hint foot top">Ce que BandStash a entendu dans cette prise.{#if follows}{' '}À corriger si la feuille s’allume au mauvais moment.{/if}</p>{/if}
			<GridReference {recordingId} {server} grid={shown} {comparison} drafting={!!draft} {time} bind:comparing bind:asking={promoting}
				{onseek} onsections={takeReferenceSections} onvalidated={(reference) => (server = server && { ...server, reference })} />
			{#if shown.parts.length}<GridStructure grid={shown} {time} {onseek} />{/if}
			{#if doubtful.length && !draft}
				<p class="hint foot doubts"><strong>{doubtful.length} mesure{doubtful.length > 1 ? 's' : ''} à vérifier à l’oreille</strong> :
					accord souligné ou barre en tirets, l’analyse hésite.
					<button class="btn-link" onclick={nextDoubt}>{doubtful.length > 1 ? 'Aller à la suivante' : 'Y aller'}</button></p>
			{/if}
			<RecordingGrid grid={shown} {time} short={!!draft} comparison={compared} selected={panel === 'bars' ? selected : null} loopId={loop?.id ?? null} onloop={toggleLoop}
				onpick={(bar) => { if (draft) { selected = bar.id } onseek(bar.start_ms / 1000) }} />
		{/if}
		{#if draft}
			<div class="panels" role="group" aria-label="Ce que tu corriges">
				<button type="button" class="filter-pill" class:active={panel === 'sections'} aria-pressed={panel === 'sections'} onclick={() => (panel = 'sections')}>Sections</button>
				<button type="button" class="filter-pill" class:active={panel === 'bars'} aria-pressed={panel === 'bars'} onclick={() => (panel = 'bars')}>Mesures</button>
			</div>
			{#if panel === 'sections'}<GridSections grid={draft} {time} onchange={change} {onlisten} />
			{:else if selected}<GridBarEditor grid={draft} barId={selected} {time} onchange={change} onselect={(id) => (selected = id)} {onseek} {onlisten} />{/if}
			<div class="save">
				<button class="btn btn-ghost" disabled={!history.length} onclick={undo}>Défaire</button>
				<button class="btn btn-secondary" onclick={cancelEdit}>Annuler</button>
				<button class="btn btn-primary" disabled={busy || !dirty || !!conflict} onclick={() => save()}>{busy ? 'Sauvegarde…' : 'Garder pour le groupe'}</button>
			</div>
		{/if}
	{/if}
</section>

{#if versions}
	<Modal title="Versions précédentes" size="sm" onClose={() => (versions = null)}>
		{#if versions.length}
			<ul class="versions">
				{#each versions as version (version.revision)}
					<li><span>{formatModifiedAt(version.updated_at)}{version.updated_by ? ` par ${version.updated_by}` : ''}</span>
						<button class="btn btn-secondary btn-sm" onclick={() => reopen(version.revision)}>Rouvrir</button></li>
				{/each}
			</ul>
			<p class="hint">Rouvrir n’écrase rien : la version devient celle du groupe si tu la valides.</p>
		{:else}
			<p class="hint">Aucune version antérieure pour le son actuel de la prise.</p>
		{/if}
	</Modal>
{/if}

<ConfirmDialog
	open={!!leaving}
	level="warning"
	title="Abandonner tes corrections ?"
	message="Tes corrections de l’analyse ne sont pas enregistrées."
	confirmLabel="Abandonner"
	cancelLabel="Continuer à corriger"
	onConfirm={() => { const go = leaving; leaving = null; go?.() }}
	onCancel={() => (leaving = null)}
/>

<style>
	.take-grid {
		min-width: 0;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-md);
		background: var(--color-bg-subtle);
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: 0.4rem 0.6rem;
		border-bottom: 1px solid var(--color-border-light);
		font-size: var(--text-xs);
	}
	h2 { margin: 0; font-size: var(--text-xs); font-weight: 600; color: var(--color-text-secondary); }
	h2 span { font-weight: 400; }
	.key { color: var(--color-text-secondary); }
	.key input { width: 4.5rem; }
	.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 4px; margin-left: auto; }
	.message-error, .message-info, .loading, .intro, .manual { margin: var(--space-2) var(--space-3); }
	.intro { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.manual { display: grid; gap: 0.3rem; font-size: var(--text-sm); }
	.ask { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-2) var(--space-3); padding: var(--space-2) var(--space-3) var(--space-3); }
	.ask label { display: grid; gap: 0.2rem; font-size: var(--text-xs); color: var(--color-text-secondary); }
	.ask :is(select, input) { width: 6.5rem; }
	.ask .btn-link { align-self: center; font-size: var(--text-sm); }
	.ask details { align-self: center; font-size: var(--text-sm); }
	.ask details[open] { flex: 1 1 100%; }
	.ask summary { color: var(--color-text-secondary); cursor: pointer; }
	.ask details div { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-2) var(--space-3); padding-top: var(--space-2); }
	.hint { flex: 1 1 100%; margin: 0; font-size: var(--text-xs); color: var(--color-text-secondary); }
	.foot { padding: 0 var(--space-3) var(--space-2); }
	.top { padding-top: var(--space-2); }
	.doubts { padding-block: var(--space-2) 0; }
	.panels { display: flex; gap: 4px; padding: var(--space-2) var(--space-3); border-top: 1px solid var(--color-border-light); }
	.conflict { display: flex; flex-wrap: wrap; gap: var(--space-2); }
	.conflict p { flex: 1 1 100%; margin: 0; }
	.save { display: flex; justify-content: flex-end; gap: var(--space-2); padding: var(--space-2) var(--space-3); border-top: 1px solid var(--color-border-light); }
	.save .btn-ghost { margin-right: auto; }
	.versions { margin: 0 0 var(--space-3); padding: 0; list-style: none; display: grid; gap: var(--space-2); }
	.versions li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); font-size: var(--text-sm); }
</style>
