<!--
	Un endroit de la feuille où le groupe a un accord à choisir, dans « Jouer » : ce qu'en font les prises, chaque version à
	écouter. Choisir écrit la feuille et le décide pour tout le groupe.
-->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import { formatDateOnly } from '$lib/date'
	import { parseChordSymbol, showChord } from '$lib/recording-grid'
	import type { SheetChoice } from '$lib/sheet-choices'
	import { alike, spread, type BarVersion } from '$lib/takes-grid'

	let { choice, where, rank, total, written, named, takes, current, listening, busy, problem, onlisten, onchoose, ongo, oncorrect, onclose }: {
		choice: SheetChoice
		where: string
		rank: number
		total: number
		/** Ce que la feuille dit là, temps par temps. */
		written: (string | null)[]
		named: (symbol: string | null) => string | null
		takes: Map<number, { take: number; session_date: string }>
		/** La prise de l'écran, la même qu'en haut : en écouter une autre la remplace. */
		current: { id: number; take: number } | null
		/** Son extrait est en train de jouer. */
		listening: number | null
		busy: boolean
		problem: string | null
		onlisten: (take: { id: number; at_ms: number } | null) => void
		onchoose: (beats: (string | null)[]) => void
		ongo: (step: -1 | 1) => void
		/** Corriger cet accord autrement : position, syllabe, durée. */
		oncorrect: () => void
		onclose: () => void
	} = $props()

	const say = (beats: (string | null)[]) => beats.filter((symbol, i) => !i || symbol !== beats[i - 1]).map((symbol) => showChord(named(symbol))).join(' ')
	const isWritten = (version: BarVersion) => alike(written, version.beats)
	const isDecided = (version: BarVersion) => !!choice.decided && alike(choice.decided, version.beats)
	const day = (value: string) => formatDateOnly(value, { day: 'numeric', month: 'short' })
	/** Les plus récentes d'abord : c'est comme ça qu'on joue aujourd'hui. */
	const ordered = (version: BarVersion) => [...version.takes].sort((a, b) => (takes.get(b.id)?.take ?? 0) - (takes.get(a.id)?.take ?? 0))
	function when(version: BarVersion) {
		const days = version.takes.flatMap(({ id }) => takes.get(id)?.session_date ?? []).map(String).sort()
		const [first, last] = [day(days[0]), day(days.at(-1)!)]
		return first === last ? `le ${first}` : `du ${first} au ${last}`
	}
	const SHOWN = 5
	/** Les versions dont on a demandé toutes les prises. */
	let whole = $state<Record<number, boolean>>({})
	const listed = (version: BarVersion, k: number) => ordered(version).filter(({ id }, i) => whole[k] || i < SHOWN || id === current?.id)
	const elsewhere = $derived(!!current && !choice.versions.some((version) => version.takes.some(({ id }) => id === current.id)))

	let writing = $state(false)
	let other = $state('')
	let unread = $state(false)
	function write(event: SubmitEvent) {
		event.preventDefault()
		const chords = other.trim().split(/\s+/).map(parseChordSymbol)
		unread = !other.trim() || chords.length > written.length || chords.includes(undefined)
		if (!unread) onchoose(spread(chords as (string | null)[], written.length))
	}
	const alone = $derived(!choice.versions.some(isWritten))
	const kept = $derived(choice.settled)
</script>

<div class="panel" role="group" aria-label="Choisir l’accord">
	<div class="head">
		<p><strong>{where}</strong>{#if choice.bars.length > 1}<span> · revient {choice.bars.length} fois</span>{/if}</p>
		<div class="nav">
			<button class="btn btn-secondary btn-sm" onclick={() => ongo(-1)} aria-label="Endroit précédent"><Icon name="chevron-left" /></button>
			<span>{rank} sur {total}</span>
			<button class="btn btn-secondary btn-sm" onclick={() => ongo(1)} aria-label="Endroit suivant"><Icon name="chevron-right" /></button>
			<button class="btn btn-secondary btn-sm" onclick={onclose}>Fermer</button>
		</div>
	</div>
	<ul>
		{#each choice.versions as version, k}
			{@const mine = isWritten(version)}
			{@const list = listed(version, k)}
			<li class:mine>
				<b class="chord">{say(version.beats)}</b>
				<p>{#if version.takes.length}{version.takes.length} prise{version.takes.length > 1 ? 's' : ''} <span>· {when(version)}</span>{:else}Aucune prise{/if}{#if mine}{' '}<span class="here">· dans la feuille</span>{/if}{#if isDecided(version) && !kept}{' '}<span class="here">· décidé avant</span>{/if}</p>
				<button class={['btn btn-sm', mine && kept ? 'btn-secondary' : 'btn-primary']} disabled={busy || (mine && kept)} onclick={() => onchoose(mine ? written : version.beats)}>{mine ? (kept ? 'Choisi' : 'Garder') : 'Choisir'}</button>
				{#if list.length}
					<div class="takes" role="group" aria-label="Écouter {say(version.beats)}">
						<span>Écouter la prise</span>
						{#each list as heard (heard.id)}
							{@const { take, session_date } = takes.get(heard.id) ?? { take: 0, session_date: '' }}
							<button class="take" class:current={heard.id === current?.id} aria-pressed={heard.id === listening} title={session_date && day(session_date)}
								aria-label="{heard.id === listening ? 'Arrêter' : 'Écouter'} la prise {take}" onclick={() => onlisten(heard.id === listening ? null : heard)}><Icon name={heard.id === listening ? 'pause' : 'play'} size="0.7rem" /> {take}</button>
						{/each}
						{#if list.length < version.takes.length}<button class="btn-link" onclick={() => { whole[k] = true }}>+ {version.takes.length - list.length}</button>{/if}
					</div>
				{/if}
			</li>
		{/each}
		{#if alone}<li class="mine"><b class="chord">{say(written)}</b><p>Écrit dans la feuille, mais aucune prise ne le joue ainsi</p><button class="btn btn-sm btn-primary" disabled={busy || kept} onclick={() => onchoose(written)}>{kept ? 'Choisi' : 'Garder'}</button></li>{/if}
	</ul>
	{#if elsewhere}<p class="else">La prise {current!.take}, choisie en haut, saute ce passage ou y joue autre chose.</p>{/if}
	{#if writing}
		<form onsubmit={write}>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="form-input" bind:value={other} placeholder="G7, ou G Gm" aria-label="Autre accord" autofocus autocapitalize="off" autocomplete="off" />
			<button class="btn btn-primary btn-sm" disabled={busy}>Choisir</button>
			{#if unread}<p role="alert">Accord illisible.</p>{/if}
		</form>
	{:else}
		<p class="more"><button class="btn-link" onclick={() => { writing = true }}>Un autre accord</button> <button class="btn-link" onclick={oncorrect}>Sa position, sa syllabe</button> <span>Ton choix change la feuille, pour tout le groupe.</span></p>
	{/if}
	{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</div>

<style>
	.panel { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .6rem; font-size: var(--text-sm); }
	p { margin: 0; }
	.head, .nav, form { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .6rem; }
	.head { justify-content: space-between; }
	.head span, li span { color: var(--color-text-secondary); }
	ul { display: flex; flex-direction: column; gap: .4rem; margin: 0; padding: 0; list-style: none; }
	li { display: grid; grid-template-columns: minmax(3.5rem, max-content) 1fr auto; align-items: center; gap: .3rem .75rem; padding: .45rem .7rem; border: 1px solid var(--color-border-light); border-radius: var(--radius-card); background: var(--color-bg); }
	li.mine { border-color: var(--color-accent); }
	.chord { color: var(--color-accent-dark); font-size: var(--text-lg); }
	li .here { color: var(--color-accent-dark); font-weight: 600; }
	.btn-sm { min-height: 36px; }
	.takes { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
	.takes > span { margin-right: .25rem; }
	.take { display: inline-flex; align-items: center; justify-content: center; gap: .3rem; min-width: 3rem; min-height: 36px; padding: 0 .55rem; border: 1px solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-bg); color: var(--color-ink); font: inherit; font-weight: 600; cursor: pointer; }
	.take:hover { background: var(--color-bg-subtle); }
	.take.current { border-color: var(--color-accent); color: var(--color-accent-dark); box-shadow: inset 0 0 0 1px var(--color-accent); }
	.take[aria-pressed='true'] { background: var(--color-accent-strong); color: #fff; }
	.takes .btn-link { min-height: 36px; padding: 0 .4rem; }
	.else { color: var(--color-text-secondary); }
	li .btn { min-width: 6.2rem; justify-content: center; }
	.more { display: flex; flex-wrap: wrap; gap: .3rem 1rem; }
	.more span { color: var(--color-text-secondary); }
	.problem { color: var(--color-error); }
	form .form-input { width: 10rem; }
	@media (max-width: 640px) {
		li { grid-template-columns: auto 1fr auto; }
		li .btn { min-width: 5.2rem; }
		.takes > span { flex: 1 1 100%; }
	}
</style>
