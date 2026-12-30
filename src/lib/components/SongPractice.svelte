<!--
	« Travailler » : la feuille de répétition suit une prise. Paroles, accords et mesures s'allument au
	temps où le groupe les joue ; on touche une ligne pour y aller, on ralentit, on tourne sur une section.
	« Corriger » change un accord dans la feuille elle-même, pour tout le groupe.
	Toute la fenêtre, comme le pupitre : on a son instrument en main.
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { page } from '$app/state'
	import { backLinkFrom, type BackLink } from '$lib/back-link'
	import { correctChord, moveChord, removeChord, type ChordFix, type Span } from '$lib/chord-correction'
	import { guitarShape, keyboardShape, type Instrument } from '$lib/chord-shapes'
	import ChordDiagram from '$lib/components/ChordDiagram.svelte'
	import ChordEditor from '$lib/components/ChordEditor.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { formatDateOnly } from '$lib/date'
	import { lineText, type MeasuredSheet, type SheetChord, type SheetLine } from '$lib/measured-sheet'
	import { scrollBehavior } from '$lib/motion'
	import { player } from '$lib/player.svelte'
	import { FOLLOWS, type SheetLoss, type TakeTiming } from '$lib/practice'
	import { partTint, showChord } from '$lib/recording-grid'
	import type { GridRun } from '$lib/recording-grid-state'
	import { lossMessage } from '$lib/sheet-versions'
	import { transpose } from '$lib/song-grid'
	import { formatTimecode } from '$lib/youtube'

	type Take = { id: number; take: number; session_date: string; duration_s: number | null; ready: boolean }
	type View = 'all' | 'lyrics' | 'chords'

	let { song, saved, sheet, practice }: {
		song: { id: number; title: string; cover_version: number | null }
		/** La version de la feuille qu'on lit ; `null` : pas de feuille. */
		saved: { id: number; revision: number; sources: string[] } | null
		sheet: MeasuredSheet | null
		practice: { takes: Take[]; current: Take | null; timing: TakeTiming | null } | null
	} = $props()

	// --- La feuille ---

	const starts = $derived(new Set(sheet?.bars))
	const barsIn = (from: number, to: number) => sheet?.bars.filter((at) => at >= from && at < to).length ?? 0
	const lines = $derived(sheet?.sections.flatMap((section, s) => section.lines.map((line) => {
		// Une ligne qui commence par une levée s'allume avec elle.
		const early = Math.min(3, Math.ceil(line.pickup.trim().length / 7))
		return { line, section: s, early }
	})) ?? [])
	/** Les changements d'accord, dans l'ordre : ce que la main doit préparer. */
	const changes = $derived(lines.flatMap(({ line, section }) => line.chords.map((chord) => ({ ...chord, section })))
		.filter((chord, i, all) => !i || all[i - 1].symbol !== chord.symbol || all[i - 1].section !== chord.section))

	// --- La prise ---

	const take = $derived(practice?.current ?? null)
	const timing = $derived(practice?.timing && practice.timing.match >= FOLLOWS ? practice.timing : null)
	const times = $derived(timing?.at.flatMap((ms, i) => (ms === null ? [] : [{ beat: i, s: ms / 1000 }])) ?? [])
	const shift = $derived(timing?.shift ?? 0)
	const flats = $derived(sheet?.beats.some((symbol) => symbol?.[1] === 'b') ?? false)
	const isPlayed = (section: number) => !timing || timing.played[section]

	/** Le nom d'un accord, dans le ton de la prise. */
	const named = (symbol: string | null) => transpose(symbol === null ? null : sheet?.shapes.names[symbol] ?? symbol, shift, flats)

	const track = $derived(take && {
		recordingId: take.id, songId: song.id, songTitle: song.title, take: take.take,
		sessionDate: take.session_date, durationS: take.duration_s, coverVersion: song.cover_version
	})
	const mine = $derived(!!take && player.isRecording(take.id))
	const playing = $derived(mine && player.isPlaying)
	const duration = $derived((mine && player.duration) || take?.duration_s || 0)
	/** Où l'on en est tant que le lecteur ne porte pas cette prise. */
	let cue = $state(0)

	/** L'instant d'un temps de la feuille ; à défaut, le premier qui suit dans sa section. */
	function timeOf(beat: number): number | null {
		const end = sheet?.sections.find((section) => beat < section.to)?.to ?? 0
		return times.find((time) => time.beat >= beat && time.beat < end)?.s ?? null
	}
	// Le navigateur arrondit : un rien plus loin, pour ne pas tomber juste avant le temps visé.
	const NUDGE = .012

	function seek(seconds: number, play = false) {
		const to = Math.max(0, seconds) + NUDGE
		if (mine) {
			player.seek(to)
			if (play) player.play()
		} else if (play && track) {
			player.load(track, true)
			player.seek(to)
		} else cue = to
		sync()
	}
	function toggle() {
		until = null
		if (mine) player.toggle()
		else seek(cue, true)
	}

	onMount(() => {
		player.attachView()
		if (!player.track && track) player.load(track)
		else if (!mine) player.pause()
		let frame = requestAnimationFrame(function step() {
			sync()
			frame = requestAnimationFrame(step)
		})
		return () => { cancelAnimationFrame(frame); player.detachView() }
	})

	// --- Suivre ---

	let beat = $state(-1)
	let second = $state(0)
	let loop = $state<number | null>(null)
	const section = $derived(sheet?.sections.findIndex(({ from, to }) => beat >= from && beat < to) ?? -1)
	const current = $derived(lines.findLastIndex(({ line, early }) => beat >= line.from - early && beat >= 0))

	function sync() {
		const at = mine ? player.media?.currentTime ?? 0 : cue
		if (until !== null && at >= until) { until = null; player.pause() }
		if (loop !== null && playing && sheet) {
			const next = sheet.sections[loop + 1]
			// La toute fin du fichier arrêterait la lecture avant de boucler.
			const end = Math.min((next && timeOf(next.from)) ?? duration, duration - .3)
			const start = timeOf(sheet.sections[loop].from)
			if (start !== null && end > start && at >= end - .03 && at < end + 1) return player.seek(start + NUDGE)
		}
		let low = 0
		let high = times.length
		while (low < high) {
			const middle = (low + high) >> 1
			if (times[middle].s <= at) low = middle + 1
			else high = middle
		}
		beat = low ? times[low - 1].beat : -1
		second = Math.floor(at)
	}
	const where = $derived.by(() => {
		if (!timing || !sheet) return { name: take ? `Prise ${take.take}` : '', bar: null }
		if (section < 0) return { name: 'Avant le début', bar: null }
		const { name, from, to } = sheet.sections[section]
		return { name, bar: { at: barsIn(from, beat + 1), of: barsIn(from, to) } }
	})

	function toLine(index: number, play = false) {
		until = null
		const target = lines[index]
		const at = target && timeOf(target.line.from)
		if (at === null || at === undefined) return
		if (loop !== null) loop = target.section
		following = true
		// Lancée d'un toucher, une ligne laisse le temps de sa levée.
		seek(play ? at - .8 : at, play)
	}
	function toSection(index: number) {
		until = null
		const at = timeOf(sheet!.sections[index].from)
		if (at === null) return
		if (loop !== null) loop = index
		following = true
		seek(at)
	}

	// Qui fait défiler la feuille lui-même garde la main, jusqu'à ce qu'il la rende.
	let following = $state(true)
	let scroller = $state<HTMLElement>()
	let hands = $state<HTMLElement>()
	const rows: HTMLElement[] = []
	function reveal() {
		const row = rows[current]
		if (!row || !scroller) return
		// Masquée par l'affichage choisi, une ligne se montre par sa section.
		const shown = row.offsetParent ? row : row.closest('section')!
		const top = shown.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
		scroller.scrollTo({ top: top - Math.max(scroller.clientHeight * .28, (hands?.offsetHeight ?? 0) + 32), behavior: scrollBehavior() })
	}
	$effect(() => {
		void current; void prefs.view; void prefs.size; void prefs.instrument
		if (following && current >= 0) void tick().then(reveal)
	})

	// --- Changer de prise, sans perdre l'endroit du morceau ---

	async function pick(id: number) {
		const [was, on] = [beat, playing]
		if (on) player.pause()
		await goto(`?prise=${id}`, { replaceState: true, keepFocus: true, noScroll: true })
		cue = 0
		if (was >= 0) seek(timeOf(was) ?? 0, on)
		else if (on) seek(0, true)
		else sync()
	}

	let back = $state<BackLink>({ href: '', label: 'Morceau', fromHistory: false })
	afterNavigate(({ from }) => {
		if (from?.url.pathname !== page.url.pathname) back = backLinkFrom(from?.url, { href: `/songs/${song.id}`, label: 'Morceau' })
	})
	function leave(event: MouseEvent) {
		if (!back.fromHistory || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		history.back()
	}

	// --- Corriger un accord ---

	let fixing = $state(false)
	let editing = $state<{ chord: SheetChord; section: number } | null>(null)
	/** On fait entendre un accord dans la prise : s'arrêter là. */
	let until = $state<number | null>(null)
	let busy = $state(false)
	let trouble = $state<string | null>(null)
	let question = $state<{ message: string; answer: (sure: boolean) => void } | null>(null)
	type Text = { title: string; manifest: { id: number; type: string; label: string }[]; contents: Record<string, string> }
	/** La dernière correction, et la feuille d'avant. */
	let done = $state<{ said: string; before: Text; revision: number } | null>(null)
	const STALE = 'Quelqu’un vient de modifier la feuille : la voici à jour. Vérifie l’accord, puis recommence.'

	function open(chord: SheetChord, section: number) {
		if (playing) player.pause()
		trouble = done = null
		editing = { chord, section }
	}
	function close() {
		if (until !== null) { until = null; player.pause() }
		editing = null
	}
	const place = $derived(editing && sheet && `${sheet.sections[editing.section].name}, mesure ${barsIn(sheet.sections[editing.section].from, editing.chord.at + 1)}`)
	const hearable = $derived(!!editing && timing?.at[editing.chord.at] != null)
	function hear() {
		if (until !== null) { until = null; return player.pause() }
		const { at, beats } = editing!.chord
		const start = timeOf(at)
		if (start === null) return
		loop = null
		until = Math.min(timeOf(at + beats) ?? start + beats * .6, duration - .1)
		seek(start, true)
	}

	async function call(init?: RequestInit) {
		const response = await fetch(`/api/score-documents/${saved!.id}`, init && { ...init, headers: { 'Content-Type': 'application/json' } })
		return { status: response.status, body: await response.json().catch(() => null) }
	}
	/** `null` : enregistrée ailleurs entre-temps, ou l'on a renoncé. */
	async function write(text: Text, revision: number, accept = false): Promise<number | null> {
		const { title, manifest, contents } = text
		const { status, body } = await call({ method: 'PATCH', body: JSON.stringify({ title, song_id: song.id, manifest, contents, expected_revision: revision, accept }) })
		if (status === 200) return body.document.revision
		if (status !== 409) throw new Error(body?.error ?? 'Le serveur ne répond pas.')
		if (body.reason !== 'practice') { trouble = STALE; return null }
		const sure = await new Promise<boolean>((answer) => { question = { message: lossMessage(body.loss as SheetLoss), answer } })
		question = null
		return sure ? write(text, revision, true) : null
	}
	const say = (name: string | null) => (name === 'N' ? 'N.C.' : showChord(name && (sheet!.shapes.names[name] ?? name)))
	function correct(fix: ChordFix, chord?: SheetChord, span?: Span) {
		const { symbol } = editing!.chord
		const [was, now] = [say(symbol), say(fix.name)]
		void change((sources) => correctChord(sources, sheet!, symbol, fix, chord, span),
			span ? `${now} ajouté pendant ${was}` : `${was === now ? `Position de ${now} changée` : `${was} devient ${now}`} ${chord ? 'à cet endroit' : 'partout'}`)
	}
	const remove = (chord: SheetChord) => void change((sources) => removeChord(sources, sheet!, chord), `${say(chord.symbol)} retiré à cet endroit`)

	const move = (chord: SheetChord, cut: number) => void change((sources) => moveChord(sources, sheet!, chord, cut), `${say(chord.symbol)} déplacé`)

	/** Récrit la feuille du groupe, à partir de la version qu'on a sous les yeux. */
	async function change(edit: (sources: string[]) => string[] | null, said: string) {
		if (!editing || !sheet || busy) return
		busy = true
		trouble = null
		try {
			const { status, body } = await call()
			if (status !== 200) throw new Error(body?.error ?? 'Le serveur ne répond pas.')
			const before: Text & { revision: number } = body.document
			// Les places des accords sont celles de la feuille affichée.
			if (before.revision !== saved!.revision) trouble = STALE
			else {
				const ids = before.manifest.filter((block) => block.type === 'chordpro').map((block) => block.id)
				const sources = edit(ids.map((id) => before.contents[id] ?? ''))
				if (!sources) throw new Error('Cette mesure a une faute : corrige-la d’abord dans la feuille.')
				const contents = { ...before.contents, ...Object.fromEntries(ids.map((id, i) => [id, sources[i]])) }
				const revision = await write({ ...before, contents }, before.revision)
				if (revision !== null) done = { said, before, revision }
			}
			if (trouble || done) { close(); await invalidateAll() }
		} catch (error) {
			trouble = error instanceof Error ? error.message : 'Le serveur ne répond pas.'
		} finally { busy = false }
	}
	async function undo() {
		if (!done || busy) return
		busy = true
		trouble = null
		try {
			// La feuille d'avant suivait la prise : rien à redemander.
			const revision = await write(done.before, done.revision, true)
			if (revision === null) trouble = 'Quelqu’un a modifié la feuille depuis. L’ancienne reste dans ses versions précédentes.'
			done = null
			await invalidateAll()
		} catch (error) {
			trouble = error instanceof Error ? error.message : 'Le serveur ne répond pas.'
		} finally { busy = false }
	}

	// --- Une prise dont on ne connaît pas encore les mesures ---

	let analysing = $state(false)
	let problem = $state<string | null>(null)
	async function analyse() {
		const id = take!.id
		const url = `/api/recordings/${id}/grid/runs`
		const ask = async (path: string, init?: RequestInit): Promise<GridRun> => {
			const response = await fetch(path, init)
			const body = await response.json().catch(() => null)
			if (!response.ok) throw new Error(body?.error ?? 'Le serveur ne répond pas.')
			return body
		}
		analysing = true
		problem = null
		try {
			let run = await ask(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
			while (run.state === 'queued' || run.state === 'running') {
				await new Promise((done) => setTimeout(done, 2000))
				// Prise changée, ou page quittée : l'analyse continue sans nous.
				if (take?.id !== id || !scroller) return
				run = await ask(`${url}/${run.id}`)
			}
			if (run.state === 'done') await invalidateAll()
			else problem = run.error ?? 'L’analyse a été arrêtée.'
		} catch (error) {
			problem = error instanceof Error ? error.message : 'Le serveur ne répond pas.'
		} finally { analysing = false }
	}
	$effect(() => { void take?.id; untrack(() => { problem = null }) })

	// --- Réglages, gardés dans ce navigateur ---

	const PREFS_KEY = 'practice'
	const SIZES = [.85, 1, 1.2, 1.4, 1.7, 2]
	let prefs = $state<{ view: View; size: number; instrument: Instrument | '' }>({ view: 'all', size: 1, instrument: '' })
	let speed = $state(1)
	let settings = $state(false)
	let loaded = false
	onMount(() => {
		try {
			const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
			if (['all', 'lyrics', 'chords'].includes(saved.view)) prefs.view = saved.view
			if (SIZES[saved.size]) prefs.size = saved.size
			if (['', 'guitar', 'keyboard'].includes(saved.instrument)) prefs.instrument = saved.instrument
		} catch { /* navigation privée : les réglages de départ suffisent */ }
		loaded = true
	})
	$effect(() => {
		const saved = JSON.stringify(prefs)
		if (loaded) try { localStorage.setItem(PREFS_KEY, saved) } catch { /* idem */ }
	})
	// Le média est partagé avec toute l'application : il reprend sa vitesse en partant.
	$effect(() => {
		const media = player.media
		if (!media || !mine) return
		media.defaultPlaybackRate = media.playbackRate = speed
		return () => { media.defaultPlaybackRate = media.playbackRate = 1 }
	})
	// Mains prises, l'écran ne doit pas s'éteindre.
	$effect(() => {
		if (!playing || !('wakeLock' in navigator)) return
		let lock: WakeLockSentinel | null = null
		let gone = false
		const hold = () => {
			if (document.visibilityState !== 'visible') return
			navigator.wakeLock.request('screen').then((held) => { if (gone) void held.release(); else lock = held }).catch(() => {})
		}
		hold()
		document.addEventListener('visibilitychange', hold)
		return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release().catch(() => {}) }
	})

	// --- Schémas d'accords ---

	const palette = $derived([...new Set(changes.map((chord) => chord.symbol))].filter((symbol) => symbol && symbol !== 'N'))
	let handsWidth = $state(0)
	const cardWidth = $derived(prefs.instrument === 'guitar' ? (handsWidth > 600 ? 104 : 82) : handsWidth > 600 ? 150 : 112)
	/** L'accord en cours, puis les suivants. Une section en boucle revient à son début. */
	const upcoming = $derived.by(() => {
		if (!prefs.instrument) return []
		const own = changes.filter((chord) => (loop !== null ? chord.section === loop : isPlayed(chord.section)))
		const at = own.findLastIndex((chord) => chord.at <= beat)
		const count = Math.min(6, Math.max(1, Math.floor((handsWidth + 4) / (cardWidth + 4))))
		return Array.from({ length: count }, (_, k) => {
			const chord = loop !== null ? own[(Math.max(0, at) + k) % own.length] : own[Math.max(0, at) + k]
			return chord && { symbol: chord.symbol, now: k === 0 && at >= 0 }
		}).filter((chord) => !!chord)
	})

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement
		if (editing || event.ctrlKey || event.metaKey || event.altKey || target.closest('select, input, textarea')) return
		if (event.key === ' ') {
			if (target.closest('button, a, summary')) return
			event.preventDefault()
			if (!event.repeat) toggle()
		} else if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && timing) {
			event.preventDefault()
			toLine(Math.max(0, Math.min(lines.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1))))
		}
	}
	// Touché à la souris ou au doigt, un bouton rend la barre d'espace à la lecture ; atteint au clavier, il la garde.
	function onclick(event: MouseEvent) {
		if (event.detail) (event.target as HTMLElement).closest('button')?.blur()
	}
	const short = (name: string) => name.replace(/^(\p{L}+)/u, (word) => (/^(ref|int|ins|fin|pon)/i.test(word) ? word.slice(0, 3) : word.charAt(0))).replace(/\s+/g, '').slice(0, 4)
	const takeLabel = (item: Take) => `${item.take} · ${formatDateOnly(item.session_date, { day: 'numeric', month: 'long' })}${item.ready ? '' : ' · à caler'}`
</script>

<svelte:window {onkeydown} {onclick} />

{#snippet hand(symbol: string | null, now: boolean)}
	{@const name = named(symbol)}
	{@const guitar = prefs.instrument === 'guitar' && symbol && name ? guitarShape(shift ? name : symbol, sheet!.shapes) : null}
	{@const keyboard = prefs.instrument === 'keyboard' && symbol ? keyboardShape(symbol, sheet!.shapes) : null}
	<div class="hand" class:now style:width="{cardWidth}px">
		<b>{showChord(name)}</b>
		<div class="shape" class:keys={prefs.instrument === 'keyboard'}>
			{#if name && name !== 'N' && (guitar || keyboard)}<ChordDiagram symbol={name} {guitar} {keyboard} />
			{:else if name && name !== 'N'}<p>Pas de schéma pour cet accord</p>{/if}
		</div>
	</div>
{/snippet}

{#snippet chordCell(line: SheetLine, k: number, here: boolean)}
	{@const chord = line.chords[k]}
	{@const next = line.chords[k + 1]?.text}
	<span class="name">{showChord(named(chord.symbol))}</span>
	<span class="ticks" aria-hidden="true">{#each { length: chord.beats } as _, b}<i class={{ bar: starts.has(chord.at + b), done: here && chord.at + b <= beat }}></i>{/each}</span>
	<!-- Un mot à cheval sur deux accords garde son trait d'union. -->
	{#if !line.under && chord.text}<span class="sung">{chord.text}{#if next && /\S$/.test(chord.text) && /^\S/.test(next)}<span class="hyphen">-</span>{/if}</span>{/if}
{/snippet}

{#snippet lineCells(line: SheetLine, index: number, here: boolean)}
	<span class="bars" style:--w="{Math.min(100, barsIn(line.from, line.to) * 25)}%">
		{#if line.pickup.trim()}<span class="chord pickup"><span class="name">&nbsp;</span><span class="ticks"></span><span class="sung">{line.pickup}</span></span>{/if}
		{#each line.chords as chord, k}
			{@const now = here && beat >= chord.at && beat < chord.at + chord.beats}
			{#if fixing}<button type="button" class="chord" class:now style:--n={chord.beats} onclick={() => open(chord, lines[index].section)}>{@render chordCell(line, k, here)}</button>
			{:else}<span class="chord" class:now style:--n={chord.beats}>{@render chordCell(line, k, here)}</span>{/if}
		{/each}
	</span>
	{#if line.under}<span class="under">{line.under}</span>{/if}
{/snippet}

{#snippet sheetLine(line: SheetLine, index: number)}
	{@const here = index === current}
	{@const looks = ['line', { here, past: index < current, bare: !lineText(line) }]}
	<!-- En correction, ce sont les accords qui se touchent, plus la ligne. -->
	{#if fixing}<div class={looks} aria-current={here ? 'true' : undefined} {@attach (node) => { rows[index] = node }}>{@render lineCells(line, index, here)}</div>
	{:else}<button type="button" class={looks} aria-current={here ? 'true' : undefined} disabled={!timing} onclick={() => toLine(index, true)} {@attach (node) => { rows[index] = node }}>{@render lineCells(line, index, here)}</button>{/if}
{/snippet}

<main class={['practice', `view-${fixing && prefs.view === 'lyrics' ? 'all' : prefs.view}`, { fixing }]} style:--scale={SIZES[prefs.size]}>
	<header>
		<div class="inner">
			<a class="back" href={back.href || `/songs/${song.id}`} onclick={leave}><Icon name="chevron-left" /> <span>{back.label}</span></a>
			<div class="title"><h1>{song.title}</h1></div>
			{#if practice?.takes.length}
				<label><span class="label">Prise</span>
					<select value={take?.id} onchange={(event) => { const id = Number(event.currentTarget.value); event.currentTarget.blur(); void pick(id) }}>
						{#each practice.takes as item (item.id)}<option value={item.id}>{takeLabel(item)}</option>{/each}
					</select>
				</label>
			{/if}
			<a class="sheet-link" href="/songs/{song.id}#feuille" title="Feuille de répétition" aria-label="Feuille de répétition"><Icon name="sheet" size="1.15rem" /></a>
		</div>
	</header>

	<div class="scroll" role="region" aria-label="Paroles et accords" bind:this={scroller} onwheel={() => { following = false }} ontouchmove={() => { following = false }}>
		<div class="inner">
			{#if prefs.instrument && sheet?.beats.length}
				<div class="hands" role="group" aria-label="Accord en cours et suivants" bind:this={hands} bind:clientWidth={handsWidth}>
					{#each upcoming as chord}{@render hand(chord.symbol, chord.now)}{/each}
				</div>
				<details class="palette">
					<summary>Les {palette.length} accords du morceau</summary>
					<div>{#each palette as symbol (symbol)}{@render hand(symbol, false)}{/each}</div>
				</details>
			{/if}

			{#if sheet?.errors.length}
				<div class="notice" role="alert">
					<p><strong>À corriger dans la feuille :</strong></p>
					{#each sheet.errors.slice(0, 8) as fault}<p>{fault}</p>{/each}
					{#if sheet.errors.length > 8}<p>et {sheet.errors.length - 8} autres.</p>{/if}
					<p><a href="/songs/{song.id}/partition?modifier">Modifier la feuille</a></p>
				</div>
			{/if}
			{#if !sheet?.beats.length}
				<div class="blank"><EmptyState icon="sheet" title={saved ? 'Cette feuille n’est pas encore en mesures' : 'Pas encore de feuille de répétition'}
					text="Écrite en mesures, la feuille suit chaque prise du morceau. La grille tirée des prises en pose les sections et les accords ; il reste à placer les paroles.">
					<a class="btn btn-primary" href="/songs/{song.id}#grille"><Icon name="sheet" /> Partir de la grille des prises</a>
				</EmptyState></div>
			{:else if !take}
				<p class="notice">Ce morceau n’a pas de prise audio à suivre.</p>
			{:else if !take.ready}
				<div class="notice">
					<p>BandStash n’a pas encore repéré les mesures de la prise {take.take} : la feuille ne peut pas la suivre.</p>
					{#if problem}<p role="alert">{problem}</p>{/if}
					<button class="btn btn-primary" onclick={analyse} disabled={analysing}>{#if analysing}<span class="spinner" aria-hidden="true"></span> Analyse en cours…{:else}Caler cette prise{/if}</button>
				</div>
			{:else if !timing}
				<p class="notice">La prise {take.take} ressemble trop peu à la feuille pour la suivre : une autre structure, ou une grille mal lue. <a href="/recording/{take.id}">Voir sa grille</a></p>
			{:else if shift}
				<p class="notice">Prise jouée {Math.abs(shift)} demi-ton{Math.abs(shift) > 1 ? 's' : ''} plus {shift > 0 ? 'haut' : 'bas'} que la feuille : les accords sont écrits dans son ton.</p>
			{/if}

			{#each sheet?.sections ?? [] as part, s}
				{@const first = lines.findIndex((item) => item.section === s)}
				{@const count = barsIn(part.from, part.to)}
				<section class={[partTint(part.name), { skipped: !isPlayed(s) }]}>
					<h2><b>{part.name}</b> {count} mesure{count > 1 ? 's' : ''}{isPlayed(s) ? '' : ' · pas jouée dans cette prise'}</h2>
					{#if !part.lines.some(lineText)}<p class="instrumental">Instrumental</p>{/if}
					{#each part.lines as line, k}{@render sheetLine(line, first + k)}{/each}
				</section>
			{/each}
		</div>
	</div>

	{#if fixing || done || trouble}
		<div class="fix" role="status">
			<div class="inner">
				<p>{trouble ?? (done ? `${done.said}, pour tout le groupe.` : 'Touche un accord pour le remplacer, le déplacer, le retirer ou en ajouter un.')}</p>
				{#if done && !trouble}<button class="btn btn-secondary btn-sm" onclick={undo} disabled={busy}>Défaire</button>{/if}
				<button class="btn btn-primary btn-sm" onclick={() => { fixing = false; done = trouble = null }}>Terminé</button>
			</div>
		</div>
	{/if}
	{#if take && sheet?.beats.length}
		<footer>
			{#if !following && timing && current >= 0}<button class="rejoin" onclick={() => { following = true }}>Revenir à la lecture</button>{/if}
			<div class="inner">
				<div class="strip" role="group" aria-label="Structure du morceau">
					{#each sheet.sections as part, s}
						<button
							type="button" class={partTint(part.name)} style:flex-grow={part.to - part.from}
							aria-label={part.name} title={part.name} aria-current={s === section ? 'true' : undefined}
							disabled={!timing || !isPlayed(s)}
							style:--done="{Math.max(0, Math.min(1, (beat + 1 - part.from) / (part.to - part.from))) * 100}%"
							onclick={() => toSection(s)}
						><span class="long">{part.name}</span><span class="abbr">{short(part.name)}</span></button>
					{/each}
				</div>
				<div class="controls">
					<button class="play" onclick={toggle} aria-label={playing ? 'Pause' : 'Lire'}><Icon name={playing ? 'pause' : 'play'} size="1.35rem" /></button>
					<p class="where">
						<strong>{where.name}{#if where.bar}<span class="wide">&nbsp;· mesure {where.bar.at} sur {where.bar.of}</span>{/if}</strong>
						<span class="time">{formatTimecode(second)}<span class="wide">&nbsp;/ {formatTimecode(Math.floor(duration))}</span>{#if where.bar}<span class="narrow">&nbsp;· mes. {where.bar.at}/{where.bar.of}</span>{/if}</span>
					</p>
					<button class="control" aria-pressed={loop !== null} disabled={!timing} onclick={() => { loop = loop === null ? Math.max(0, section) : null }} aria-label="Section en boucle"><Icon name="repeat" /> <span class="wide">Section en boucle</span></button>
					<select class="control" bind:value={speed} aria-label="Vitesse">{#each [1, .9, .8, .7, .6, .5] as rate}<option value={rate}>{rate * 100} %</option>{/each}</select>
					<button class="control more" aria-expanded={settings} aria-controls="practice-settings" onclick={() => { settings = !settings }} aria-label="Affichage"><Icon name="sliders" /></button>
					<div class="settings" class:open={settings} id="practice-settings">
						<select class="control" bind:value={prefs.instrument} aria-label="Schémas d’accords"><option value="">Sans schéma</option><option value="guitar">Guitare</option><option value="keyboard">Clavier</option></select>
						<div class="group" role="group" aria-label="Afficher">
							{#each [['all', 'Tout'], ['lyrics', 'Paroles'], ['chords', 'Accords']] as const as [value, label]}<button class="control" aria-pressed={prefs.view === value} onclick={() => { prefs.view = value }}>{label}</button>{/each}
						</div>
						<div class="group" role="group" aria-label="Taille du texte">
							<button class="control" onclick={() => { prefs.size-- }} disabled={prefs.size === 0} aria-label="Réduire le texte">A−</button>
							<button class="control" onclick={() => { prefs.size++ }} disabled={prefs.size === SIZES.length - 1} aria-label="Agrandir le texte">A+</button>
						</div>
						<button class="control" aria-pressed={fixing} onclick={() => { fixing = !fixing; settings = false; done = trouble = null }}><Icon name="pencil" /> Corriger</button>
					</div>
				</div>
			</div>
		</footer>
	{/if}
</main>

{#if editing && sheet}
	<ChordEditor
		{sheet} symbol={editing.chord.symbol} chord={editing.chord} where={place ?? ''} {busy} problem={trouble}
		note={shift ? `La feuille est écrite ${Math.abs(shift)} demi-ton${Math.abs(shift) > 1 ? 's' : ''} plus ${shift > 0 ? 'bas' : 'haut'} que cette prise : l’accord se corrige dans le ton de la feuille.` : undefined}
		hearing={until !== null} onHear={hearable ? hear : undefined}
		saveLabel="Corriger pour le groupe" onSave={correct} onRemove={remove} sources={saved?.sources} onMove={move} onClose={close}
	/>
{/if}
<ConfirmDialog
	open={!!question} title="Corriger quand même ?" message={question ? `${question.message} La feuille actuelle restera dans les versions précédentes.` : ''}
	confirmLabel="Corriger quand même" onConfirm={() => question?.answer(true)} onCancel={() => question?.answer(false)}
/>

<style>
	/* Au-dessus de toute l'application, comme le pupitre ; la page derrière ne défile pas. */
	:global(html:has(.app-shell .practice)) { overflow: hidden; scrollbar-gutter: auto; }
	.practice { position: fixed; inset: 0; z-index: 200; display: flex; flex-direction: column; margin: 0; padding: 0; background: var(--color-bg); color: var(--color-text); }
	.inner { box-sizing: border-box; width: 100%; max-width: 900px; margin: 0 auto; padding-inline: 1rem; }

	header { background: var(--sleeve-bg); color: var(--sleeve-text); }
	header .inner { display: flex; align-items: center; gap: .75rem; padding-block: .6rem; }
	header :focus-visible, footer :focus-visible { outline-color: var(--sleeve-focus); }
	.back { display: inline-flex; flex: none; align-items: center; gap: .15rem; min-height: 38px; color: var(--sleeve-kicker); font-size: var(--text-sm); text-decoration: none; }
	.back:hover span { text-decoration: underline; }
	.title { flex: 1; min-width: 0; }
	h1 { margin: 0; overflow: hidden; font-size: var(--text-lg); line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
	header label { display: flex; flex: none; align-items: center; gap: .5rem; font-size: var(--text-sm); }
	header select, .sheet-link { min-height: 38px; border: 1px solid var(--sleeve-edge); border-radius: var(--radius-xl); background: var(--sleeve-glass-hover); color: var(--sleeve-text); font: inherit; font-size: var(--text-sm); }
	header select { padding: .25rem .6rem; }
	.sheet-link { display: grid; flex: none; width: 38px; place-items: center; }

	.scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
	/* La fin du morceau remonte à hauteur d'yeux. */
	.scroll > .inner { padding-bottom: 50vh; }

	.hands { position: sticky; top: 0; z-index: 2; display: flex; gap: 4px; padding-block: .5rem; border-bottom: 1px solid var(--color-border-light); background: var(--color-bg); }
	.hand { box-sizing: border-box; flex: none; padding: 4px; border: 1px solid transparent; border-radius: var(--radius-xl); color: var(--color-text-secondary); text-align: center; }
	.hand.now { border-color: var(--color-accent); background: var(--color-accent-light); color: var(--color-text); }
	.hand b { display: block; font-size: var(--text-base); line-height: 1.3; }
	.hand.now b { color: var(--color-accent-dark); }
	.shape { display: grid; height: 90px; place-items: center; }
	.shape.keys { height: 50px; }
	.shape p { margin: 0; font-size: var(--text-xs); line-height: 1.2; }
	.palette { margin-top: .75rem; font-size: var(--text-sm); }
	.palette summary { min-height: 34px; padding-block: .4rem; cursor: pointer; }
	.palette > div { display: flex; flex-wrap: wrap; gap: .5rem; }

	.blank { margin-top: 1.5rem; }
	.notice { display: grid; gap: .5rem; justify-items: start; margin: 1rem 0 0; padding: .75rem 1rem; border-radius: var(--radius-card); background: var(--color-warning-bg); color: var(--color-warning-text); font-size: var(--text-sm); }
	p.notice { display: block; }
	.notice p { margin: 0; }
	.notice a { color: inherit; font-weight: 600; }

	h2 { display: flex; align-items: baseline; gap: .5rem; margin: 1.75rem 0 .5rem; color: var(--color-text-secondary); font-size: var(--text-sm); font-weight: 400; }
	h2 b { padding: .1rem .5rem; border-radius: var(--radius-md); background: var(--tint); color: #fff; }
	.skipped .line { opacity: .45; }
	.line {
		display: block; width: 100%; padding: .5rem .6rem; border: 0; border-left: 4px solid transparent; border-radius: var(--radius-lg);
		background: none; color: inherit; font: inherit; font-size: calc(var(--text-lg) * var(--scale)); line-height: 1.3; text-align: left; cursor: pointer;
		--tick: var(--color-border-light); --mark: var(--color-mid);
	}
	.line:disabled { cursor: default; }
	@media (hover: hover) { .line:not(:disabled):hover { background: var(--color-bg-muted); } }
	.line.here { border-left-color: var(--color-accent); background: var(--color-accent-light); --tick: color-mix(in srgb, var(--color-accent) 22%, var(--color-accent-light)); }
	.line.past { color: var(--color-text-secondary); --tick: var(--color-mid); }
	.bars { display: flex; width: var(--w); }
	/* La largeur dit la durée, tant que les mots tiennent. */
	.chord { flex: var(--n) 0 0; min-width: max-content; padding-right: 6px; }
	.chord.pickup { flex: none; }
	.name { display: inline-block; min-height: 1.4em; margin-left: -6px; padding: 0 6px; border-radius: var(--radius-md); color: var(--color-accent-dark); font-size: .85em; font-weight: 700; line-height: 1.4; }
	.past .name { color: inherit; }
	.chord.now .name { background: var(--color-accent-strong); color: #fff; }
	.ticks { display: flex; gap: 2px; align-items: end; height: 8px; margin: 2px 0 3px; }
	.ticks i { flex: 1; min-width: 3px; height: 3px; border-radius: 1px; background: var(--tick); }
	/* Le premier temps d'une mesure porte sa barre. */
	.ticks i.bar { height: 8px; border-radius: 0; background: linear-gradient(var(--mark), var(--mark)) left / 2px 100% no-repeat, linear-gradient(var(--tick), var(--tick)) bottom / 100% 3px no-repeat; }
	.ticks i.done { --tick: var(--color-accent-strong); --mark: var(--color-accent-strong); }
	.sung { white-space: pre; }
	.under { display: block; }
	.instrumental { display: none; margin: 0; color: var(--color-text-secondary); font-style: italic; }

	.view-lyrics :is(.name, .ticks, .hyphen, .bare), .view-chords :is(.sung, .under, .pickup) { display: none; }
	.view-lyrics .instrumental { display: block; }
	.view-lyrics :is(.bars, .chord) { display: inline; padding: 0; }

	/* Les fenêtres s'ouvrent par-dessus la page, qui couvre déjà toute l'application. */
	:global(html:has(.practice) .modal-backdrop) { z-index: 210; }
	.fixing .line { cursor: default; }
	@media (hover: hover) { .fixing .line:hover:not(.here) { background: none; } }
	/* Un bouton centre ce qu'il contient : sans paroles dessous, son accord descendrait. */
	.fixing .chord { display: flex; flex-direction: column; }
	button.chord { min-height: 2.125rem; margin: 0; padding: 0 6px 0 0; border: 0; border-radius: var(--radius-md); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
	button.chord .name { align-self: flex-start; box-sizing: border-box; min-width: 30px; text-align: center; box-shadow: inset 0 0 0 1px var(--color-accent-dark); }
	button.chord.now .name { box-shadow: none; }
	@media (hover: hover) { button.chord:hover { background: var(--color-bg-muted); } .here button.chord:hover { background: var(--color-bg); } }
	.fix { border-top: 1px solid var(--color-border-light); background: var(--color-bg-subtle); }
	.fix .inner { display: flex; align-items: center; gap: .5rem; padding-block: .5rem; }
	.fix p { flex: 1; margin: 0; font-size: var(--text-sm); }

	footer { position: relative; background: var(--color-nav); color: var(--sleeve-text); }
	footer .inner { padding-block: .5rem calc(.6rem + env(safe-area-inset-bottom)); }
	.strip { display: flex; gap: 2px; }
	.strip button { position: relative; flex: 1 1 0; min-width: 0; height: 36px; padding: 0; overflow: hidden; border: 0; border-radius: var(--radius-md); background: var(--tint); color: #fff; font: inherit; font-size: var(--text-xs); font-weight: 600; white-space: nowrap; cursor: pointer; }
	.strip button:disabled { opacity: .35; cursor: default; }
	.strip button::before { content: ''; position: absolute; inset: auto auto 0 0; width: var(--done); height: 4px; background: var(--sleeve-text); }
	.strip button[aria-current] { box-shadow: inset 0 0 0 2px var(--sleeve-text); }
	.abbr { display: none; }
	.controls { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-top: .5rem; }
	.play { display: grid; flex: none; width: 48px; height: 48px; padding: 0; border: 0; border-radius: 50%; place-items: center; background: var(--sleeve-action); color: var(--sleeve-action-text); cursor: pointer; }
	.play:hover { background: var(--sleeve-action-hover); }
	.where { flex: 1 1 9rem; min-width: 0; margin: 0; font-size: var(--text-sm); font-variant-numeric: tabular-nums; line-height: 1.35; }
	.where > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.where .time { color: var(--color-on-ink); }
	.narrow { display: none; }
	.control { display: inline-flex; align-items: center; justify-content: center; gap: .35rem; min-height: 38px; padding: .25rem .7rem; border: 1px solid var(--sleeve-edge); border-radius: var(--radius-xl); background: var(--color-nav); color: inherit; font: inherit; font-size: var(--text-sm); cursor: pointer; }
	.control[aria-pressed='true'], .control[aria-expanded='true'] { background: var(--sleeve-text); color: var(--sleeve-bg); }
	.control:disabled { opacity: .45; cursor: default; }
	.settings { display: flex; flex-wrap: wrap; gap: .5rem; }
	.more { display: none; }
	.group { display: flex; }
	.group .control { margin-left: -1px; border-radius: 0; }
	.group .control:first-child { border-radius: var(--radius-xl) 0 0 var(--radius-xl); }
	.group .control:last-child { border-radius: 0 var(--radius-xl) var(--radius-xl) 0; }
	.rejoin { position: absolute; left: 50%; bottom: calc(100% + .75rem); min-height: 40px; padding: .25rem 1rem; border: 0; border-radius: var(--radius-pill); background: var(--sleeve-bg); color: var(--sleeve-text); box-shadow: var(--shadow-popover); font: inherit; font-size: var(--text-sm); transform: translateX(-50%); cursor: pointer; }

	@media (max-width: 640px) {
		.inner { padding-inline: .5rem; }
		header .inner { gap: .5rem; }
		.back span, header .label, .wide, .strip .long { display: none; }
		.back { justify-content: center; width: 38px; }
		h1 { font-size: var(--text-base); }
		header select { max-width: 11rem; }
		.shape { height: 72px; }
		.shape.keys { height: 38px; }
		.line { font-size: calc(var(--text-base) * var(--scale)); }
		.bars { flex-wrap: wrap; width: 100%; row-gap: 4px; }
		.chord { max-width: 100%; padding-right: 4px; }
		.strip .abbr, .narrow { display: inline; }
		.where { flex-basis: 6rem; }
		.controls .control { padding-inline: .55rem; }
		/* La feuille d'abord : ce qui se règle une fois attend derrière un bouton. */
		.more { display: inline-flex; }
		.settings { display: none; }
		.settings.open { display: flex; }
	}
	@media print { .practice { position: static; } header, footer, .hands, .palette { display: none; } }
</style>
