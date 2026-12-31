<!-- La feuille de répétition sur la page d'une prise : elle suit la lecture, comme dans « Jouer », où elle se corrige.
     Tant qu'elle ne le peut pas, elle se lit telle quelle. -->
<script lang="ts">
	import { onMount, tick } from 'svelte'
	import PlayedSheet from '$lib/components/PlayedSheet.svelte'
	import SheetText from '$lib/components/SheetText.svelte'
	import { isMeasured } from '$lib/chordpro'
	import { analyseTake } from '$lib/grid-run'
	import type { MeasuredSheet } from '$lib/measured-sheet'
	import { beatAt, beatTimes, chordNamer, FOLLOWS, lineAt, NUDGE, placedLines, timeOfBeat, type TakeTiming } from '$lib/practice'
	import { SheetScroll } from '$lib/sheet-scroll.svelte'
	import type { SheetContent } from '$lib/types'

	let { recordingId, songId, sheet: text, notes, time, gridAt, onseek, onanalysed }: {
		recordingId: number
		songId: number
		sheet: SheetContent
		notes: string | null
		time: number
		/** Change avec la grille de la prise : c'est elle qui donne le temps. */
		gridAt: number
		onseek: (seconds: number) => void
		/** On vient de repérer les mesures de la prise d'ici. */
		onanalysed: () => void
	} = $props()

	type Followed = { sheet: MeasuredSheet | null; ready: boolean; timing: TakeTiming | null }
	let followed = $state.raw<Followed | null>(null)
	let loading = $state(true)
	let gone = false
	let asked = 0
	onMount(() => () => { gone = true })
	async function load() {
		const mine = ++asked
		const response = await fetch(`/api/recordings/${recordingId}/sheet`, { cache: 'no-store' }).catch(() => null)
		const body: Followed | null = response?.ok ? await response.json().catch(() => null) : null
		if (mine !== asked) return
		// Sans réponse, la feuille se lit quand même.
		if (body) followed = body
		loading = false
	}
	$effect(() => { void gridAt; void load() })

	const sheet = $derived(followed?.sheet ?? null)
	const timing = $derived(followed?.timing && followed.timing.match >= FOLLOWS ? followed.timing : null)
	const lines = $derived(placedLines(sheet))
	const times = $derived(timing ? beatTimes(timing) : [])
	const beat = $derived(beatAt(times, time))
	const current = $derived(lineAt(lines, beat))
	const named = $derived(chordNamer(sheet, timing?.shift ?? 0))
	/** Ce que les mesures ne portent pas : mini-partitions, paroles ou accords écrits librement. */
	const others = $derived({ contents: text.contents, manifest: text.manifest.filter((block) => block.type === 'notation' || !isMeasured(text.contents[block.id] ?? '')) })

	function toLine(index: number) {
		const at = timeOfBeat(sheet!, times, lines[index].line.from)
		if (at === null) return
		following = true
		onseek(at + NUDGE)
	}

	// Seul le cadre défile, jamais la page. Qui le fait défiler lui-même garde la main, jusqu'à ce qu'il la rende.
	const scroll = new SheetScroll(() => ({ columns: 1, scale: 1 }), null)
	let following = $state(true)
	$effect(() => {
		if (!following || current < 0) return
		void tick().then(() => {
			const row = scroll.node?.querySelector<HTMLElement>('.line[aria-current]')
			if (row) scroll.show(row)
		})
	})

	let analysing = $state(false)
	let problem = $state<string | null>(null)
	async function analyse() {
		analysing = true
		problem = await analyseTake(recordingId, () => gone)
		analysing = false
		if (!problem && !gone) onanalysed()
	}
</script>

<div class="frame">
	<div class="scroll" role="group" aria-label="Paroles et accords" bind:this={scroll.node} onwheel={() => { following = false }} ontouchmove={() => { following = false }}>
		<div>
			{#if loading}
				<p class="loading" role="status"><span class="spinner"></span> Chargement de la feuille…</p>
			{:else if sheet && timing}
				{#if timing.shift}<p class="hint">Prise jouée {Math.abs(timing.shift)} demi-ton{Math.abs(timing.shift) > 1 ? 's' : ''} plus {timing.shift > 0 ? 'haut' : 'bas'} que la feuille : les accords sont écrits dans son ton.</p>{/if}
				<PlayedSheet {sheet} {beat} {timing} {named} onpick={toLine} />
				{#if others.manifest.length}<div class="more"><SheetText {songId} sheet={others} semitones={timing.shift} /></div>{/if}
				{#if notes?.trim()}<div class="more"><h3>Notes de jeu</h3><SheetText {songId} sheet={null} {notes} /></div>{/if}
			{:else}
				{#if followed && !followed.ready}
					<div class="hint">
						<p>Pour que la feuille suive la lecture, BandStash doit d’abord repérer les mesures de cette prise.</p>
						{#if problem}<p role="alert">{problem}</p>{/if}
						<button class="btn btn-secondary btn-sm" onclick={analyse} disabled={analysing}>{#if analysing}<span class="spinner" aria-hidden="true"></span> Analyse en cours…{:else}Caler cette prise{/if}</button>
					</div>
				{:else if followed?.sheet}
					<p class="hint">La feuille ne suit pas cette prise, qui lui ressemble trop peu : une autre structure, ou une analyse à corriger.</p>
				{/if}
				<SheetText {songId} sheet={text} {notes} />
			{/if}
		</div>
	</div>
	{#if !following && timing && current >= 0}<button class="btn btn-primary btn-sm rejoin" onclick={() => { following = true }}>Revenir à la lecture</button>{/if}
</div>

<style>
	.frame { position: relative; --scale: .9; }
	/* Assez haut pour voir venir la suite, sans chasser les commentaires. */
	.scroll { max-height: min(60vh, 30rem); overflow-y: auto; padding: .6rem; font-size: var(--text-sm); }
	.scroll :global(.sheet > section:first-child h2) { margin-top: 0; }
	.hint { margin: 0 0 .75rem; color: var(--color-text-secondary); }
	.hint p { margin: 0 0 .5rem; }
	.more { margin-top: 1rem; }
	h3 { margin: 0 0 .3rem; font-size: inherit; }
	.rejoin { position: absolute; bottom: .75rem; left: 50%; transform: translateX(-50%); box-shadow: var(--shadow-popover); }
</style>
