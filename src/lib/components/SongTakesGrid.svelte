<!--
	« Ce qu'on joue » : la grille que les prises d'un morceau ont en commun, les endroits où elles ne
	jouent pas pareil, chaque version à écouter. Le membre tranche, puis en fait la référence du morceau.
	Rien n'est au groupe avant cette validation.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import { beforeNavigate, invalidateAll } from '$app/navigation'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import GridSections from '$lib/components/GridSections.svelte'
	import GridStructure from '$lib/components/GridStructure.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import RecordingGrid from '$lib/components/RecordingGrid.svelte'
	import { formatDateOnly } from '$lib/date'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import { barPulses, parseChordSymbol, partSpans, partTitles, showChord, type Bar, type GridV1 } from '$lib/recording-grid'
	import type { SongReference, SongTakesState } from '$lib/recording-grid-state'
	import { followReference, playBar, questionsOf, spread, type BarVersion, type Question } from '$lib/takes-grid'

	let { songId, reference, trackOf, onvalidated, ready = $bindable(false) }: {
		songId: number
		reference: SongReference | null
		/** La piste d'une prise de ce morceau, pour le lecteur partagé. */
		trackOf: (recordingId: number) => RecordingTrack | null
		onvalidated: () => void
		/** Les prises ont une grille en commun. */
		ready?: boolean
	} = $props()

	const url = $derived(`/api/songs/${songId}/takes-grid`)
	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`

	let server = $state.raw<SongTakesState | null>(null)
	let error = $state<string | null>(null)
	let busy = $state(false)
	/** Prise de départ choisie à la main ; `null` : celle que le calcul préfère. */
	let base = $state<number | null>(null)

	// La grille telle qu'on la tranche, et les mesures déjà tranchées.
	let grid = $state.raw<GridV1 | null>(null)
	let settled = $state.raw<ReadonlySet<string>>(new Set())
	let touched = $state(false)
	let open = $state<string | null>(null)
	let naming = $state(false)

	const common = $derived(server?.common ?? null)
	$effect(() => { ready = !!common })
	const takes = $derived(new Map(server?.takes.map((take) => [take.id, take])))
	const missing = $derived(server?.takes.filter((take) => take.state !== 'ready') ?? [])
	const failed = $derived(server?.takes.filter((take) => take.state === 'failed') ?? [])
	const leftOut = $derived(common?.left_out.flatMap((id) => takes.get(id)?.take ?? []).sort((a, b) => a - b) ?? [])
	const numberOf = (id: number) => takes.get(id)?.take ?? 0

	async function call(init?: RequestInit): Promise<Response | null> {
		const response = await fetch(init ? url : url + (base === null ? '' : `?base=${base}`), init).catch(() => null)
		if (!response?.ok) error = (await response?.json().catch(() => null))?.error ?? 'Le serveur ne répond pas.'
		return response?.ok ? response : null
	}
	async function load() {
		const response = await call()
		if (!response) return
		const next: SongTakesState = await response.json()
		error = null
		server = next
		if (!next.common) return
		// Là où le groupe a déjà tranché, sa référence l'emporte sur le nombre.
		const start = reference ? followReference(next.common.grid, reference.grid) : { grid: next.common.grid, settled: [] }
		grid = start.grid
		settled = new Set(start.settled)
		touched = false
		open = null
		naming = false
	}
	onMount(load)

	// Quelques secondes à une minute par prise : on suit tant que l'onglet est visible.
	const working = $derived(!!server?.job)
	$effect(() => {
		if (!working) return
		const timer = setInterval(() => { if (!document.hidden) void load() }, 3000)
		return () => clearInterval(timer)
	})

	async function analyse() {
		busy = true
		if (await call({ method: 'POST' })) await load()
		busy = false
	}
	async function stop() {
		if (await call({ method: 'DELETE' })) await load()
	}

	// --- Ce qui diffère ---

	const questions = $derived(common ? questionsOf(common) : [])
	const isSettled = (question: Question) => question.bars.every((id) => settled.has(id))
	const left = $derived(questions.filter((question) => !isSettled(question)))
	const say = (beats: (string | null)[]) => beats.filter((symbol, i) => !i || symbol !== beats[i - 1]).map(showChord).join(' ')
	const notes = $derived(new Map(left.flatMap((question) => question.bars.map((id) => {
		const shown = say(beatsAt(id))
		return [id, `ou ${question.versions.map((version) => say(version.beats)).filter((text) => text !== shown).join(', ')}`] as const
	}))))

	const numbers = $derived.by(() => {
		let count = 0
		return new Map(grid?.bars.map((bar) => [bar.id, bar.meter ? ++count : 0]))
	})
	const spans = $derived(grid ? partSpans(grid) : [])
	const titles = $derived(grid ? partTitles(grid) : new Map<string, string>())
	function placeOf(id: string): string {
		const at = grid?.bars.findIndex((bar) => bar.id === id) ?? -1
		const part = spans.find((span) => at >= span.first && at <= span.last)
		return `${part ? `${titles.get(part.id)}, ` : ''}mesure ${numbers.get(id)}`
	}
	function beatsAt(id: string): (string | null)[] {
		const bar = grid?.bars.find((b) => b.id === id)
		if (!bar) return []
		const step = (bar.end_ms - bar.start_ms) / barPulses(bar)
		return Array.from({ length: barPulses(bar) }, (_, k) => bar.chords.findLast((chord) => chord.offset_ms <= k * step + 1)?.symbol ?? null)
	}

	/** Ce qu'on regarde : une divergence et tous ses retours, ou une mesure où les prises s'accordent. */
	const asked = $derived.by((): Question | null => {
		if (!open || !common) return null
		const found = questions.find((question) => question.bars.includes(open!))
		if (found) return found
		const bar = common.bars.find((b) => b.id === open)
		return bar ? { bars: [bar.id], versions: bar.versions } : null
	})
	const rank = $derived(asked ? questions.indexOf(asked) : -1)
	const current = $derived(asked ? say(beatsAt(asked.bars[0])) : '')

	function choose(beats: (string | null)[]) {
		if (!asked || !grid) return
		grid = asked.bars.reduce((next, id) => playBar(next, id, beats), grid)
		settled = new Set([...settled, ...asked.bars])
		touched = true
	}
	let other = $state('')
	let unread = $state(false)
	$effect(() => { void open; untrack(() => { other = ''; unread = false }) })
	function write(event: SubmitEvent) {
		event.preventDefault()
		const bar = grid?.bars.find((b) => b.id === open)
		const chords = other.trim().split(/\s+/).map(parseChordSymbol)
		unread = !bar || !other.trim() || chords.length > barPulses(bar) || chords.includes(undefined)
		if (!unread && bar) choose(spread(chords as (string | null)[], barPulses(bar)))
	}
	function go(step: 1 | -1) {
		if (!questions.length) return
		if (rank >= 0) { open = questions[(rank + step + questions.length) % questions.length].bars[0]; return }
		open = (left[0] ?? questions[0]).bars[0]
	}

	/** « le 16 sept. », « du 16 sept. au 20 oct. » : une façon de jouer qui a fait son temps se voit là. */
	function when(version: BarVersion): string {
		const days = version.takes.flatMap(({ id }) => takes.get(id)?.session_date ?? []).map(String).sort()
		const show = (day: string) => formatDateOnly(day, { day: 'numeric', month: 'short' })
		const [first, last] = [show(days[0]), show(days.at(-1)!)]
		return first === last ? `le ${first}` : `du ${first} au ${last}`
	}

	// --- Écouter ---

	/** L'extrait en cours : il s'arrête de lui-même, sauf si l'on est allé ailleurs. */
	let clip = $state.raw<{ id: number; from: number; to: number } | null>(null)
	function listen(id: number, from: number, to: number | null) {
		const track = trackOf(id)
		if (!track) return
		if (clip && clip.id === id && clip.from === from && player.isPlaying) { player.pause(); clip = null; return }
		player.load(track, true)
		player.seek(from)
		clip = to === null ? null : { id, from, to }
	}
	/** Une mesure avant, une après : un accord s'entend dans son enchaînement. */
	function listenAt({ id, at_ms }: { id: number; at_ms: number }) {
		const bar = grid?.bars.find((b) => b.id === open)
		const size = bar ? (bar.end_ms - bar.start_ms) / 1000 : 2
		listen(id, Math.max(0, at_ms / 1000 - size), at_ms / 1000 + 2 * size)
	}
	$effect(() => {
		const now = player.currentTime
		const playing = player.isPlaying
		untrack(() => {
			if (!clip) return
			if (!player.isRecording(clip.id)) { clip = null; return }
			if (now >= clip.to && now < clip.to + 1.5) { if (playing) player.pause(); clip = null }
			else if (now > clip.to || now < clip.from - 1.5) { if (now > 0) clip = null }
		})
	})
	const time = $derived(common && player.isRecording(common.base) ? player.currentTime : -1)
	const heard = (id: number, at_ms: number) => !!clip && clip.id === id && player.isPlaying && clip.to > at_ms / 1000 && clip.from <= at_ms / 1000

	// --- Valider ---

	const unnamed = $derived(grid?.parts.filter((part) => part.review === 'suggested').length ?? 0)
	let asking = $state(false)
	async function validate() {
		if (!grid || !common) return
		busy = true
		error = null
		const response = await fetch(`/api/songs/${songId}/grid`, {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ document: grid, takes: common.counted.length, replaces: reference?.validated_at ?? null })
		}).catch(() => null)
		if (response?.ok) {
			touched = false
			await invalidateAll()
			onvalidated()
			await load()
		} else error = (await response?.json().catch(() => null))?.error ?? 'Le serveur ne répond pas.'
		busy = false
		asking = false
	}

	// --- Ne pas perdre ses choix ---

	let leaving = $state<(() => void) | null>(null)
	let allowed = false
	beforeNavigate((navigation) => {
		if (!touched || allowed) return
		// Une rubrique de la même page garde la grille où elle en est.
		if (navigation.to?.url.pathname === navigation.from?.url.pathname) return
		navigation.cancel()
		if (navigation.willUnload) return
		const target = navigation.to?.url
		leaving = () => { allowed = true; if (target) void import('$app/navigation').then(({ goto }) => goto(target)) }
	})
	function rebase(event: Event & { currentTarget: HTMLSelectElement }) {
		const select = event.currentTarget
		const next = Number(select.value)
		const apply = () => { base = next; void load() }
		if (!touched) return apply()
		select.value = String(common?.base ?? '')
		leaving = apply
	}
	function again() {
		if (touched) leaving = analyse
		else void analyse()
	}
</script>

{#if error}<p class="message-error" role="alert">{error}</p>{/if}

{#if !server}
	{#if !error}<p class="loading" role="status"><span class="spinner"></span> Lecture des prises…</p>{/if}
{:else if server.job}
	<div class="job" role="status">
		<p><span class="spinner"></span> {server.job.stopping ? 'Arrêt de l’analyse…' : `Analyse des prises : ${server.job.done} sur ${server.job.total}.`}</p>
		<progress max={server.job.total || 1} value={server.job.done} aria-label="Prises analysées"></progress>
		<p class="hint">Tu peux quitter la page, l’analyse continue.</p>
		{#if !server.job.stopping}<button type="button" class="btn btn-secondary btn-sm" onclick={stop}>Arrêter</button>{/if}
	</div>
{:else if !common || !grid}
	{#if server.takes.length < 2}
		<EmptyState icon="sheet" title="Il faut au moins deux prises" text="Avec plusieurs prises de ce morceau, tu verras la grille qu’elles ont en commun, et les endroits où vous ne jouez pas pareil." />
	{:else if missing.length}
		<EmptyState
			icon="sheet"
			title="Ce que vous jouez, d’une prise à l’autre"
			text={`L’analyse écoute les ${server.takes.length} prises, en tire une grille commune, et montre les endroits où elles diffèrent. À vous ensuite de choisir. Compte quelques minutes.`}
		>
			<button type="button" class="btn btn-primary" disabled={busy} onclick={analyse}>Analyser les prises</button>
		</EmptyState>
		{#if failed.length}<p class="hint">{plural(failed.length, 'prise')} n’{failed.length > 1 ? 'ont' : 'a'} rien donné la dernière fois.</p>{/if}
	{:else}
		<EmptyState icon="sheet" title="Pas de grille commune" text="Ces prises n’ont pas assez de mesures nettes pour être comparées. Ouvre la plus claire, corrige sa grille, puis reviens ici." />
	{/if}
{:else}
	<div class="head">
		<p>
			La grille que {common.counted.length} prises ont en commun{leftOut.length ? ` (sans ${leftOut.length > 1 ? 'les prises' : 'la prise'} ${leftOut.join(', ')}, trop ${leftOut.length > 1 ? 'différentes' : 'différente'})` : ''}.
			À chaque mesure, l’accord le plus joué. C’est une lecture automatique : fie-toi à ton oreille.
		</p>
		<label>Structure de la
			<select class="form-input" value={common.base} disabled={busy} onchange={rebase}>
				{#each [...common.counted].sort((a, b) => numberOf(a) - numberOf(b)) as id (id)}<option value={id}>prise {numberOf(id)}</option>{/each}
			</select>
		</label>
	</div>
	{#if missing.length}
		<p class="message-info">{plural(missing.length, 'prise')} de plus à écouter. <button type="button" class="btn-link" disabled={busy} onclick={again}>{missing.length > 1 ? 'Les analyser' : 'L’analyser'}</button></p>
	{/if}

	<div class="sheet">
		<div class="todo">
			{#if left.length}
				<strong>{plural(left.length, 'endroit')} où vous ne jouez pas toujours pareil</strong>
				<button type="button" class="btn btn-secondary btn-sm" onclick={() => { naming = false; open = left[0].bars[0] }}>{left.length < questions.length ? 'Continuer' : 'Les passer en revue'}</button>
			{:else}
				<strong><Icon name="check" size="0.85rem" /> {questions.length ? 'Tout est tranché' : 'Vos prises s’accordent partout'}</strong>
			{/if}
			{#if grid.parts.length}
				<button type="button" class="btn btn-ghost btn-sm" aria-expanded={naming} onclick={() => { naming = !naming; open = null }}>
					{naming ? 'Fermer les sections' : unnamed ? `Vérifier les ${plural(unnamed, 'section')}` : 'Sections'}
				</button>
			{/if}
		</div>

		{#if asked && open}
			<section class="question" aria-label="Façons de jouer cette mesure">
				<div class="place">
					<h3>{placeOf(open)}</h3>
					{#if asked.bars.length > 1}<span>et {plural(asked.bars.length - 1, 'passage semblable', 'passages semblables')}</span>{/if}
					<span class="steps">
						{#if rank >= 0}
							<button type="button" class="btn btn-ghost btn-icon btn-sm" aria-label="Endroit précédent" onclick={() => go(-1)}><Icon name="chevron-left" size="0.9rem" /></button>
							{rank + 1} / {questions.length}
							<button type="button" class="btn btn-ghost btn-icon btn-sm" aria-label="Endroit suivant" onclick={() => go(1)}><Icon name="chevron-right" size="0.9rem" /></button>
						{/if}
						<button type="button" class="btn btn-ghost btn-icon btn-sm" aria-label="Fermer" onclick={() => (open = null)}><Icon name="close" size="0.8rem" /></button>
					</span>
				</div>
				<ul>
					{#each asked.versions as version, i (i)}
						{@const mine = current === say(version.beats)}
						{@const chosen = mine && (rank < 0 || isSettled(asked))}
						<li class:mine class:chosen>
							<button type="button" class="pick" aria-pressed={chosen} onclick={() => choose(version.beats)}>
								<span class="chords">{version.beats.every((symbol) => symbol === 'N') ? 'Rien ne joue' : say(version.beats)}</span>
								<span class="count">{plural(version.takes.length, 'prise')}{version.takes.length ? `, ${when(version)}` : ''}</span>
								<span class="state">{chosen ? 'Choisi' : mine ? 'Garder' : 'Choisir'}</span>
							</button>
							<div class="listen" role="group" aria-label={`Écouter ${say(version.beats)}`}>
								{#each [...version.takes].sort((a, b) => numberOf(b.id) - numberOf(a.id)) as take (take.id)}
									{@const on = heard(take.id, take.at_ms)}
									<button type="button" class="btn btn-ghost btn-sm" class:on aria-label={`${on ? 'Arrêter' : 'Écouter'} la prise ${numberOf(take.id)}`} onclick={() => listenAt(take)}>
										<Icon name={on ? 'pause' : 'play'} size="0.7rem" /> {numberOf(take.id)}
									</button>
								{/each}
							</div>
						</li>
					{/each}
				</ul>
				<form class="other" onsubmit={write}>
					<label>Autre chose <input class="form-input" bind:value={other} placeholder="G7 ou G Gm" autocomplete="off" autocapitalize="off" spellcheck="false" aria-invalid={unread} /></label>
					<button class="btn btn-secondary btn-sm">Écrire</button>
					{#if !unread && !asked.versions.some((version) => say(version.beats) === current)}<span role="status">Retenu : <strong>{current}</strong></span>{/if}
					{#if unread}<span class="wrong" role="alert">Un à {barPulses(grid.bars.find((bar) => bar.id === open) ?? grid.bars[0])} accords, séparés par des espaces.</span>{/if}
				</form>
			</section>
		{/if}

		{#if grid.parts.length}<GridStructure {grid} {time} onseek={(seconds) => listen(common.base, seconds, null)} />{/if}
		{#if naming}
			<GridSections {grid} {time} addable={false} onchange={(next) => { grid = next; touched = true }} onlisten={(seconds) => listen(common.base, seconds, null)} />
		{/if}
		<RecordingGrid {grid} {time} {notes} selected={open} short={!!asked} onpick={(bar: Bar) => { naming = false; open = open === bar.id ? null : bar.id }} />

		<div class="end">
			{#if unnamed}
				<p>Il reste {plural(unnamed, 'section')} à valider avant d’en faire la référence du morceau.</p>
				<button type="button" class="btn btn-secondary" onclick={() => { naming = true; open = null }}>Voir les sections</button>
			{:else}
				<p>{reference ? 'Elle remplacera la référence actuelle du morceau.' : 'Les prises du morceau se compareront ensuite à cette grille.'}</p>
				<button type="button" class="btn btn-primary" disabled={busy || (!!reference && !touched)} onclick={() => (asking = true)}>{reference ? 'Mettre à jour la référence' : 'Valider comme référence'}</button>
			{/if}
		</div>
	</div>
{/if}

<ConfirmDialog
	open={asking}
	level={reference ? 'warning' : 'info'}
	title={reference ? 'Remplacer la grille de référence ?' : 'En faire la grille de référence ?'}
	message={[
		reference ? `Cette grille prendra la place de celle en place${reference.validated_by ? `, validée par ${reference.validated_by}` : ''}.` : 'Les autres prises du morceau se compareront à cette grille.',
		left.length ? `${plural(left.length, 'endroit')} n’${left.length > 1 ? 'ont' : 'a'} pas été tranché${left.length > 1 ? 's' : ''} : la version la plus jouée y sera gardée.` : ''
	].filter(Boolean).join(' ')}
	confirmLabel={reference ? 'Remplacer' : 'Valider la référence'}
	{busy}
	onConfirm={validate}
	onCancel={() => (asking = false)}
/>
<ConfirmDialog
	open={!!leaving}
	level="warning"
	title="Abandonner tes choix ?"
	message="Les accords et les sections que tu viens de choisir ne sont pas encore validés : ils seront perdus."
	confirmLabel="Abandonner"
	onConfirm={() => { const go = leaving; leaving = null; go?.() }}
	onCancel={() => (leaving = null)}
/>

<style>
	p { margin: 0; }
	.hint { font-size: var(--text-xs); color: var(--color-text-secondary); }
	.job { display: grid; justify-items: start; gap: var(--space-2); font-size: var(--text-sm); }
	.job > p:first-child { display: flex; align-items: center; gap: var(--space-2); }
	.job progress { width: min(100%, 20rem); accent-color: var(--color-accent); }
	.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-3); font-size: var(--text-sm); }
	.head p { flex: 1 1 22rem; color: var(--color-text-secondary); }
	.head label { display: inline-flex; align-items: center; gap: var(--space-2); white-space: nowrap; }
	.head select { width: auto; }
	.message-info { margin-bottom: var(--space-3); }
	.sheet { border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg-subtle); }
	.todo, .end { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); padding: var(--space-2) var(--space-3); font-size: var(--text-sm); }
	.todo { border-bottom: 1px solid var(--color-border-light); }
	.todo strong { margin-right: auto; }
	.end { justify-content: space-between; border-top: 1px solid var(--color-border-light); }
	.end p { flex: 1 1 14rem; color: var(--color-text-secondary); }
	.question { padding: var(--space-2) var(--space-3) var(--space-3); border-bottom: 1px solid var(--color-border-light); background: var(--color-bg); font-size: var(--text-sm); }
	.place { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-2); color: var(--color-text-secondary); }
	.place h3 { margin: 0; font-size: var(--text-base); color: var(--color-ink); }
	.steps { display: inline-flex; align-items: center; white-space: nowrap; margin-left: auto; font-variant-numeric: tabular-nums; }
	ul { display: grid; gap: var(--space-2); margin: var(--space-2) 0; padding: 0; list-style: none; }
	li { border: 1px solid var(--color-border-light); border-radius: var(--radius-md); }
	li.mine { border-color: var(--color-primary); }
	.pick { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-3); width: 100%; min-height: 40px; padding: 0.45rem 0.7rem; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
	.chords { font-size: var(--text-base); font-weight: 700; }
	.count { color: var(--color-text-secondary); }
	.state { margin-left: auto; font-weight: 600; color: var(--color-accent-dark); }
	.chosen .state { color: var(--color-ink); }
	.listen { display: flex; flex-wrap: wrap; gap: 2px; padding: 0 0.35rem 0.35rem; }
	.listen .btn { min-width: 44px; font-variant-numeric: tabular-nums; }
	.listen .on { background: var(--color-accent-light); color: var(--color-accent-dark); }
	.other { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
	.other label { display: inline-flex; align-items: center; gap: var(--space-2); }
	.other input { width: 9rem; }
	.wrong { color: var(--color-warning-text); }
	@media (max-width: 640px) {
		.pick { min-height: 44px; }
		.listen .btn { min-height: 34px; }
	}
</style>
