<!--
	« Jouer » : la feuille de répétition en pleine fenêtre, instrument en main. Le même écran avec une prise ou sans.
	- Avec une prise, paroles et accords s'allument au temps où le groupe les a joués.
	- Sans prise, une feuille en mesures avance au tempo du morceau ; une autre défile sur sa durée.
	« Corriger » change un accord, ou décale des paroles, dans la feuille elle-même, pour tout le groupe.
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { page } from '$app/state'
	import { backLinkFrom, type BackLink } from '$lib/back-link'
	import { correctChord, moveChord, removeChord, setBars, type ChordFix, type Span } from '$lib/chord-correction'
	import { guitarShape, keyboardShape } from '$lib/chord-shapes'
	import { isMeasured, type SheetView } from '$lib/chordpro'
	import ChordDiagram from '$lib/components/ChordDiagram.svelte'
	import ChordEditor from '$lib/components/ChordEditor.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import MetronomeControl from '$lib/components/Metronome.svelte'
	import PlayedSheet from '$lib/components/PlayedSheet.svelte'
	import RecordingGrid from '$lib/components/RecordingGrid.svelte'
	import SheetChoicePanel from '$lib/components/SheetChoicePanel.svelte'
	import SheetText from '$lib/components/SheetText.svelte'
	import { formatDateOnly } from '$lib/date'
	import { analyseTake } from '$lib/grid-run'
	import { shiftLine } from '$lib/line-shift'
	import { lineText, readMeasuredSheet, sheetGrid, type MeasuredSheet, type SheetChord, type SheetLine } from '$lib/measured-sheet'
	import { Metronome, type Pulse } from '$lib/metronome.svelte'
	import { player } from '$lib/player.svelte'
	import {
		barsBetween, beatAt, beatTimes, chordNamer, FOLLOWS, lineAt, NUDGE, placedLines, timeOfBeat, type SheetLoss, type TakeTiming
	} from '$lib/practice'
	import { partTint, showChord, type Bar, type GridChord } from '$lib/recording-grid'
	import type { SheetChoicesState } from '$lib/server/sheet-choices'
	import { MAX_COLUMNS, readSheetPrefs, saveSheetPrefs, SHEET_SCALES, type SheetPrefs } from '$lib/sheet-prefs'
	import { SCROLL_SPEEDS, SheetScroll } from '$lib/sheet-scroll.svelte'
	import { rewriteSheet, saveSheet, type SheetText as SheetSource } from '$lib/sheet-edit'
	import { lossMessage } from '$lib/sheet-versions'
	import { BEAT_MS, transpose } from '$lib/song-grid'
	import type { SheetContent } from '$lib/types'
	import { formatTimecode, parseTimecode } from '$lib/youtube'

	type Take = { id: number; take: number; session_date: string; duration_s: number | null; ready: boolean }

	let { song, saved, sheet: read, practice }: {
		song: { id: number; title: string; cover_version: number | null; tempo_bpm: number | null; reference_duration_s: number | null; has_takes: boolean }
		/** La version de la feuille qu'on lit ; `null` : pas de feuille. */
		saved: (SheetContent & { id: number; revision: number }) | null
		sheet: MeasuredSheet | null
		practice: { takes: Take[]; current: Take | null; timing: TakeTiming | null } | null
	} = $props()

	// --- La feuille ---

	/** Des paroles qu'on décale, à l'essai : la ligne, dans la feuille enregistrée, et de combien de mesures. */
	let shifting = $state.raw<{ section: number; rank: number; bar: number; text: string; last: boolean; by: number; rest: boolean; sheet: MeasuredSheet } | null>(null)
	/** La feuille lue : celle du groupe, ou l'essai en cours. La musique est la même, le suivi de la prise aussi. */
	const sheet = $derived(shifting?.sheet ?? read)
	/** Écrite en mesures ou non : la page recrée l'écran si cela change. */
	const measured = untrack(() => !!sheet?.beats.length)
	const sources = $derived(saved?.manifest.filter((block) => block.type === 'chordpro').map((block) => saved!.contents[block.id] ?? ''))
	/** Ce que les mesures ne portent pas : mini-partitions, paroles ou accords écrits librement. */
	const others = $derived(saved && { contents: saved.contents, manifest: saved.manifest.filter((block) => block.type === 'notation' || !isMeasured(saved!.contents[block.id] ?? '')) })
	const starts = $derived(new Set(sheet?.bars))
	const barsIn = (from: number, to: number) => (sheet ? barsBetween(sheet, from, to) : 0)
	const lines = $derived(placedLines(sheet))
	/** Les changements d'accord, dans l'ordre : ce que la main doit préparer. */
	const changes = $derived(lines.flatMap(({ line, section }) => line.chords.map((chord) => ({ ...chord, section })))
		.filter((chord, i, all) => !i || all[i - 1].symbol !== chord.symbol || all[i - 1].section !== chord.section))

	// --- Ce qui mène la feuille : une prise, le tempo, ou le défilement ---

	/** Le tempo de la fiche, sinon celui qui tient dans la durée du morceau. */
	const tempo = untrack(() => song.tempo_bpm ?? (measured && song.reference_duration_s ? (sheet!.beats.length * 60) / song.reference_duration_s : measured ? 100 : null))
	const clock = untrack(() => tempo ? new Metronome(tempo, measured ? nextPulse : null) : null)
	const scroll = new SheetScroll(() => ({ columns: prefs.columns, scale: SHEET_SCALES[prefs.scale] }), untrack(() => measured ? null : song.reference_duration_s))

	// --- La prise ---

	/** Cet appareil joue sans prise, tant que l'adresse n'en demande pas une. */
	let alone = $state(false)
	const take = $derived(alone && !page.url.searchParams.has('prise') ? null : practice?.current ?? null)
	const timing = $derived(practice?.timing && practice.timing.match >= FOLLOWS ? practice.timing : null)
	/** Sans prise, c'est le tempo du morceau qui mène la feuille. */
	const free = $derived(measured && !take)
	/** Quelque chose mène la feuille : on peut toucher une ligne pour y aller. */
	const led = $derived(free || !!timing)
	const times = $derived(free ? sheet!.beats.map((_, i) => ({ beat: i, s: (i * 60) / clock!.bpm }))
		: timing ? beatTimes(timing) : [])
	/** Choisie par le lecteur, un capo par exemple ; la feuille ne change pas. */
	let transposed = $state(untrack(() => Math.max(-5, Math.min(5, Math.trunc(Number(page.url.searchParams.get('ton'))) || 0))))
	const shift = $derived((timing?.shift ?? 0) + transposed)
	const isPlayed = (section: number) => !timing || timing.played[section]

	/** Le nom d'un accord, dans le ton de la prise. */
	const named = $derived(chordNamer(sheet, shift))

	const track = $derived(take && {
		recordingId: take.id, songId: song.id, songTitle: song.title, take: take.take,
		sessionDate: take.session_date, durationS: take.duration_s, coverVersion: song.cover_version
	})
	const mine = $derived(!!take && player.isRecording(take.id))
	const playing = $derived(free ? clock!.running : measured ? mine && player.isPlaying : scroll.running)
	const duration = $derived(free ? (sheet!.beats.length * 60) / clock!.bpm : (mine && player.duration) || take?.duration_s || 0)
	/** Où l'on en est tant que le lecteur ne porte pas cette prise. `?t=` : là où l'écoutait la page d'où l'on vient. */
	let cue = $state(untrack(() => parseTimecode(page.url.searchParams.get('t')) ?? 0))

	const timeOf = (beat: number) => (sheet ? timeOfBeat(sheet, times, beat) : null)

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
	function pause() {
		if (free) clock!.stop()
		else if (measured) player.pause()
		else scroll.running = false
	}
	function toggle() {
		until = null
		if (!measured) scroll.toggle()
		else if (free) {
			if (playing) pause()
			else { following = true; go(beat >= sheet!.beats.length - 1 ? 0 : beat, true) }
		} else if (mine) player.toggle()
		else seek(cue, true)
	}

	onMount(() => {
		// Avant tout le reste : sans prise, le lecteur partagé n'a rien à charger.
		alone = readSheetPrefs().alone ?? false
		player.attachView()
		if (!player.track && track) {
			player.load(track)
			// Page tout juste ouverte : le lecteur partagé n'a encore ni média, ni durée.
			if (cue) void tick().then(() => player.media?.addEventListener('loadedmetadata', () => player.seek(cue), { once: true }))
		}
		else if (!mine && player.isPlaying) player.pause()
		let frame = requestAnimationFrame(function step() {
			sync()
			frame = requestAnimationFrame(step)
		})
		return () => { cancelAnimationFrame(frame); player.detachView(); clock?.destroy() }
	})

	// --- Sans prise : le tempo du morceau ---

	let click = $state(false)
	/** Le prochain temps à poser, et les coups à compter avant de partir. */
	let ahead = 0
	let count = 0
	let counted = $state(0)
	function nextPulse(): Pulse | null {
		if (count) return { at: -count, sound: true, accent: count-- === counted }
		if (loop !== null) {
			const { from, to } = sheet!.sections[loop]
			if (ahead < from || ahead >= to) ahead = from
		}
		if (ahead >= sheet!.beats.length) return null
		return { at: ahead, sound: click, accent: starts.has(ahead++) }
	}
	/** Va à ce temps ; en jouant, part du début de sa mesure. Le clic compte d'abord une mesure. */
	function go(to: number, play = playing) {
		const fresh = !playing
		clock!.stop()
		beat = to
		if (!play) return
		const bar = Math.max(0, sheet!.bars.findLastIndex((start) => start <= to))
		beat = ahead = sheet!.bars[bar]
		counted = (sheet!.bars[bar + 1] ?? sheet!.beats.length) - ahead
		count = click && fresh ? counted : 0
		void clock!.start()
	}

	// --- Suivre ---

	let beat = $state(-1)
	let second = $state(0)
	let loop = $state<number | null>(null)
	const section = $derived(sheet?.sections.findIndex(({ from, to }) => beat >= from && beat < to) ?? -1)
	const current = $derived(lineAt(lines, beat))

	function sync() {
		if (free) {
			if (clock!.running && clock!.at !== null && clock!.at >= 0) beat = clock!.at
			second = Math.floor((Math.max(0, beat) * 60) / clock!.bpm)
			return
		}
		if (clip && player.isRecording(clip.id)) {
			const now = player.media?.currentTime ?? 0
			if (now >= clip.to && now < clip.to + 2) stopClip()
		}
		const at = mine ? player.media?.currentTime ?? 0 : cue
		if (until !== null && at >= until) { until = null; player.pause() }
		if (loop !== null && playing && sheet) {
			const next = sheet.sections[loop + 1]
			// La toute fin du fichier arrêterait la lecture avant de boucler.
			const end = Math.min((next && timeOf(next.from)) ?? duration, duration - .3)
			const start = timeOf(sheet.sections[loop].from)
			if (start !== null && end > start && at >= end - .03 && at < end + 1) return player.seek(start + NUDGE)
		}
		beat = beatAt(times, at)
		second = Math.floor(at)
	}
	const where = $derived.by(() => {
		if (!measured) return { name: scroll.auto ? `Défile en ${formatTimecode(song.reference_duration_s!)}` : `Vitesse ${scroll.speed + 1}`, bar: null }
		if (free && playing && (clock!.at ?? -1) < 0) return { name: `On compte : ${counted + 1 + (clock!.at ?? -counted)}`, bar: null }
		if (!led || !sheet) return { name: take ? `Prise ${take.take}` : '', bar: null }
		if (section < 0) return { name: 'Avant le début', bar: null }
		const { name, from, to } = sheet.sections[section]
		return { name, bar: { at: barsIn(from, beat + 1), of: barsIn(from, to) } }
	})

	function toLine(index: number, play = false) {
		until = null
		const target = lines[index]
		if (free && target) {
			if (loop !== null) loop = target.section
			following = true
			return go(target.line.from, play || playing)
		}
		const at = target && timeOf(target.line.from)
		if (at === null || at === undefined) return
		if (loop !== null) loop = target.section
		following = true
		// Lancée d'un toucher, une ligne laisse le temps de sa levée.
		seek(play ? at - .8 : at, play)
	}
	/** Une mesure touchée dans la grille : la joue, comme une ligne. */
	function toBar(bar: Bar) {
		const to = sheet!.bars[grid!.bars.indexOf(bar)]
		until = null
		const at = timeOf(to)
		if (at === null) return
		if (loop !== null) loop = sheet!.sections.findIndex((part) => to >= part.from && to < part.to)
		following = true
		if (free) go(to, true)
		else seek(at, true)
	}
	function toSection(index: number) {
		until = null
		const at = timeOf(sheet!.sections[index].from)
		if (at === null) return
		if (loop !== null) loop = index
		following = true
		if (free) go(sheet!.sections[index].from)
		else seek(at)
	}

	// Qui fait défiler la feuille lui-même garde la main, jusqu'à ce qu'il la rende.
	let following = $state(true)
	$effect(() => scroll.run())
	function reveal() {
		const row = scroll.node?.querySelector<HTMLElement>(grid ? '.bar[aria-current]' : '.line[aria-current]')
		// Masquée par l'affichage choisi, une ligne se montre par sa section.
		if (row) scroll.show(row.offsetParent ? row : row.closest('section')!)
	}
	function turn(direction: -1 | 1) {
		following = false
		scroll.turn(direction)
	}
	$effect(() => {
		void (grid ? sheet!.bars.findLastIndex((start) => start <= beat) : current); void prefs.view; void prefs.scale; void prefs.columns; void prefs.instrument; void fixing
		if (following && current >= 0) void tick().then(reveal)
	})
	// Les colonnes se remplissent à l'ouverture, au zoom, au changement de vue ou de ton.
	$effect(() => {
		void prefs.columns; void prefs.scale; void prefs.view; void transposed; void saved
		void tick().then(scroll.measure)
	})

	// --- Changer de prise, sans perdre l'endroit du morceau ---

	/** 0 : sans prise. */
	async function pick(id: number) {
		// En correction, on passe d'une prise à l'autre pour comparer : cela ne dit pas comment on joue ici.
		if (!fixing) saveSheetPrefs({ alone: !id })
		const [was, on] = [beat, playing && !clip]
		stopClip()
		if (on) pause()
		await goto(`?prise=${id || 'aucune'}`, { replaceState: true, keepFocus: true, noScroll: true })
		cue = 0
		if (free) go(was, on)
		else if (was >= 0) seek(timeOf(was) ?? 0, on)
		else if (on) seek(0, true)
		else sync()
	}

	let back = $state<BackLink>({ href: '', label: 'Morceau', fromHistory: false })
	afterNavigate(({ from }) => {
		if (from?.url.pathname !== page.url.pathname) back = backLinkFrom(from?.url.pathname.endsWith('/partition') ? null : from?.url, { href: `/songs/${song.id}#feuille`, label: 'Morceau' })
	})
	function leave(event: MouseEvent) {
		if (!back.fromHistory || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		quit()
	}
	function quit() {
		if (back.fromHistory) history.back()
		else void goto(home)
	}
	const home = $derived(back.href || `/songs/${song.id}#feuille`)

	// --- Corriger un accord, décaler des paroles ---

	let fixing = $state(untrack(() => measured && page.url.searchParams.has('corriger')))
	let editing = $state<{ chord: SheetChord; section: number } | null>(null)
	/** On fait entendre un accord dans la prise : s'arrêter là. */
	let until = $state<number | null>(null)
	let busy = $state(false)
	let trouble = $state<string | null>(null)
	let question = $state<{ message: string; answer: (sure: boolean) => void } | null>(null)
	/** La dernière correction, et la feuille d'avant. */
	let done = $state<{ said: string; before: SheetSource; revision: number } | null>(null)
	const STALE = 'Quelqu’un vient de modifier la feuille : la voici à jour. Vérifie l’endroit, puis recommence.'

	/** Un accord touché : s'il y a à choisir, ce que jouent les prises ; sinon, sa correction. */
	function touch(chord: SheetChord, section: number) {
		const under = sheet!.bars.findIndex((from, i) => from < chord.at + chord.beats && (sheet!.bars[i + 1] ?? sheet!.beats.length) > chord.at && marked.has(i))
		if (under >= 0) openChoice(under)
		else open(chord, section)
	}
	function open(chord: SheetChord, section: number) {
		if (playing) pause()
		closeChoice()
		trouble = done = null
		editing = { chord, section }
	}
	/** L'accord de la feuille sous celui qu'on touche dans la grille. */
	function openInGrid(bar: Bar, chord: GridChord) {
		const at = sheet!.bars[grid!.bars.indexOf(bar)] + chord.offset_ms / BEAT_MS
		for (const { line, section } of lines) {
			const found = line.chords.find((held) => at >= held.at && at < held.at + held.beats)
			if (found) return touch(found, section)
		}
	}
	function close() {
		if (until !== null) { until = null; player.pause() }
		editing = null
	}
	const place = $derived.by(() => {
		if (!editing || !sheet) return ''
		const { name, from } = sheet.sections[editing.section]
		const { at, beats } = editing.chord
		const [first, last] = [barsIn(from, at + 1), barsIn(from, at + beats)]
		return `${name}, ${last > first ? `mesures ${first} à ${last}` : `mesure ${first}`}`
	})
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

	async function sure(loss: SheetLoss) {
		const answer = await new Promise<boolean>((answer) => { question = { message: lossMessage(loss), answer } })
		question = null
		return answer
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
		if (!(editing || shifting) || !sheet || busy) return
		busy = true
		trouble = null
		try {
			const written = await rewriteSheet(saved!, song.id, edit, sure)
			if (written === 'stale') trouble = STALE
			else if (written !== 'given-up') done = { said, ...written }
			if (trouble || done) { close(); await invalidateAll(); shifting = null }
		} catch (error) {
			trouble = error instanceof Error ? error.message : 'Le serveur ne répond pas.'
		} finally { busy = false }
	}
	// Décaler s'essaie avant de s'enregistrer : la feuille bouge aussitôt, la prise continue, on écoute si ça tombe juste.
	function startShift(index: number) {
		const { line, section } = lines[index]
		trouble = done = null
		const rank = sheet!.sections[section].lines.indexOf(line)
		const last = !sheet!.sections[section].lines.slice(rank + 1).some(lineText)
		shifting = { section, rank, last, bar: sheet!.bars.indexOf(line.from), text: lineText(line), by: 0, rest: !last, sheet: read! }
	}
	function tryShift(by: number, rest: boolean): MeasuredSheet | null {
		const moved = sources && shifting && shiftLine(sources, read!, shifting, { by, rest })
		if (!moved) return null
		return readMeasuredSheet(saved!.manifest.filter((block) => block.type === 'chordpro').map(({ label }, i) => ({ label, source: moved[i] })))
	}
	function setShift(by: number, rest = shifting!.rest) {
		const next = tryShift(by, rest)
		if (next) shifting = { ...shifting!, by, rest, sheet: next }
	}
	const canShift = $derived({
		earlier: !!shifting && !!tryShift(shifting.by - 1, shifting.rest), later: !!shifting && !!tryShift(shifting.by + 1, shifting.rest),
		other: !!shifting && !!tryShift(shifting.by, !shifting.rest)
	})
	/** La ligne décalée, à sa place du moment. */
	const shifted = $derived(shifting ? lines.findIndex(({ line }) => line.from === sheet!.bars[shifting!.bar + shifting!.by] && !!lineText(line)) : -1)
	/** La prise dit quand elle commence. Sinon l'écoute partirait d'ailleurs, et tromperait. */
	const shiftHeard = $derived.by(() => {
		const from = lines[shifted]?.line.from
		return from !== undefined && times.some(({ beat }) => beat >= from && beat < from + 2)
	})
	const bars = (n: number) => `${n} mesure${n > 1 ? 's' : ''}`
	const shiftLabel = $derived(!shifting?.by ? 'À sa place d’origine' : `${bars(Math.abs(shifting.by))} plus ${shifting.by > 0 ? 'tard' : 'tôt'}`)
	function keepShift() {
		const { section, rank, text, by, rest } = shifting!
		if (playing) pause()
		void change((sources) => shiftLine(sources, read!, { section, rank }, { by, rest }), `« ${text} »${rest ? ' et la suite' : ''} : ${bars(Math.abs(by))} plus ${by > 0 ? 'tard' : 'tôt'}`)
	}

	// --- Choisir, d'après les prises ---

	let found = $state.raw<SheetChoicesState | null>(null)
	/** La mesure dont on choisit l'accord. */
	let asked = $state<number | null>(null)
	const choices = $derived(found?.choices ?? [])
	const rank = $derived(asked === null ? -1 : choices.findIndex((item) => item.bars.includes(asked!)))
	const choice = $derived(rank < 0 ? null : choices[rank])
	const left = $derived(choices.filter((item) => !item.settled).length)
	const marked = $derived(new Map(choices.flatMap((item) => item.bars.map((bar) => [bar, item.settled] as const))))
	const barText = (beats: (string | null)[]) => beats.filter((symbol, i) => !i || symbol !== beats[i - 1]).map((symbol) => showChord(named(symbol))).join(' ')
	const barBeats = (bar: number) => sheet!.beats.slice(sheet!.bars[bar], sheet!.bars[bar + 1]).map((symbol) => (symbol === null ? null : sheet!.shapes.names[symbol] ?? symbol))
	const choicePlace = $derived.by(() => {
		if (asked === null || !sheet) return ''
		const part = sheet.sections.find(({ from, to }) => sheet.bars[asked!] >= from && sheet.bars[asked!] < to)!
		return `${part.name}, mesure ${barsIn(part.from, sheet.bars[asked] + 1)}`
	})

	/** Se calcule à part : la page n'attend pas. La feuille a pu changer entre-temps, ses mesures aussi. */
	async function loadChoices() {
		const response = await fetch(`/api/songs/${song.id}/sheet-choices`).catch(() => null)
		const next: SheetChoicesState | null = response?.ok ? await response.json().catch(() => null) : null
		if (next?.revision === saved?.revision) found = next
	}
	$effect(() => {
		if (!saved || !measured || !song.has_takes || untrack(() => found?.revision) === saved.revision) return
		untrack(() => { found = null; closeChoice(); void loadChoices() })
	})

	function openChoice(bar: number) {
		if (playing) pause()
		stopClip()
		trouble = done = null
		asked = bar
		settings = false
		// La lecture repartira de là.
		const at = timeOf(sheet!.bars[bar])
		if (free) go(sheet!.bars[bar], false)
		else if (at !== null) seek(at)
		// Une prise peut sauter ce passage : on montre l'accord, pas l'endroit où elle reprend.
		following = times.some(({ beat }) => beat >= sheet!.bars[bar] && beat < (sheet!.bars[bar + 1] ?? sheet!.beats.length))
		void tick().then(() => {
			const spot = scroll.node?.querySelector<HTMLElement>(grid ? `[data-rank="${bar}"]` : '.choice.opened')
			if (spot) scroll.show(spot.closest<HTMLElement>('.line') ?? spot)
		})
	}
	function closeChoice() {
		stopClip()
		asked = null
	}
	const stepChoice = (by: -1 | 1) => openChoice(choices[(rank + by + choices.length) % choices.length].bars[0])
	/** Le prochain endroit à choisir, en repartant du début s'il le faut. */
	const nextChoice = (from = -1) => choices.find((item, i) => i > from && !item.settled) ?? choices.find((item) => !item.settled)

	/** Un extrait d'une prise : il s'arrête de lui-même. */
	let clip = $state.raw<{ id: number; to: number } | null>(null)
	const heardTake = $derived(clip && player.isRecording(clip.id) && player.isPlaying ? clip.id : null)
	function stopClip() {
		if (clip && player.isRecording(clip.id)) player.pause()
		clip = null
	}
	/**
	 * Une mesure avant, une après : un accord s'entend dans son enchaînement. La prise écoutée devient celle de l'écran :
	 * il n'y en a jamais deux à la fois.
	 */
	function hearTake(from: { id: number; at_ms: number } | null) {
		const other = from && practice?.takes.find(({ id }) => id === from.id)
		if (!from || !other) return stopClip()
		const size = (barBeats(asked!).length * 60) / (tempo ?? 100)
		if (free) pause()
		loop = until = null
		// Le son part du toucher : un téléphone le refuserait après l'attente de la page.
		player.load({ recordingId: other.id, songId: song.id, songTitle: song.title, take: other.take, sessionDate: other.session_date, durationS: other.duration_s, coverVersion: song.cover_version }, true)
		cue = Math.max(0, from.at_ms / 1000 - size)
		player.seek(cue)
		clip = { id: from.id, to: from.at_ms / 1000 + 2 * size }
		following = true
		if (other.id !== take?.id) void goto(`?prise=${other.id}`, { replaceState: true, keepFocus: true, noScroll: true })
	}

	/** La feuille le dit, et c'est décidé : un seul geste. */
	async function choose(beats: (string | null)[]) {
		if (!choice || !sheet || busy) return
		busy = true
		trouble = null
		stopClip()
		const [at, { bars }] = [rank, choice]
		const wanted = new Map(bars.filter((bar) => barBeats(bar).length === beats.length && barBeats(bar).join() !== beats.join()).map((bar) => [bar, beats]))
		try {
			let revision = saved!.revision
			if (wanted.size) {
				const written = await rewriteSheet(saved!, song.id, (sources) => setBars(sources, sheet!, wanted), sure)
				if (written === 'given-up') return
				if (written === 'stale') { trouble = STALE; closeChoice(); return await invalidateAll() }
				revision = written.revision
			}
			const response = await fetch(`/api/songs/${song.id}/sheet-choices`, {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, bars })
			}).catch(() => null)
			if (!response?.ok) trouble = (await response?.json().catch(() => null))?.error ?? 'Le serveur ne répond pas.'
			else {
				// Les autres endroits n'ont pas bougé : inutile de tout recalculer.
				found = { ...found!, revision, choices: choices.map((item, i) => (i === at ? { ...item, decided: beats, settled: true } : item)) }
			}
			if (wanted.size) await invalidateAll()
			if (trouble) return
			const next = nextChoice(at)
			if (next) openChoice(next.bars[0])
			else closeChoice()
		} catch (error) {
			trouble = error instanceof Error ? error.message : 'Le serveur ne répond pas.'
		} finally { busy = false }
	}
	/** Sa position, sa syllabe : la correction ordinaire de cet accord. */
	function openAsked() {
		const start = sheet!.bars[asked!]
		for (const { line, section } of lines) {
			const chord = line.chords.find((held) => start >= held.at && start < held.at + held.beats)
			if (chord) return open(chord, section)
		}
	}

	async function undo() {
		if (!done || busy) return
		busy = true
		trouble = null
		try {
			// La feuille d'avant suivait la prise : rien à redemander.
			const written = await saveSheet(saved!.id, song.id, done.before, done.revision)
			if (written === 'stale') trouble = 'Quelqu’un a modifié la feuille depuis. L’ancienne reste dans ses versions précédentes.'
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
		analysing = true
		// Prise changée, ou page quittée : l'analyse continue sans nous.
		const left = () => take?.id !== id || !scroll.node
		problem = await analyseTake(id, left)
		analysing = false
		if (!problem && !left()) await invalidateAll()
	}
	$effect(() => { void take?.id; untrack(() => { problem = null }) })

	// --- Réglages, gardés dans ce navigateur ---

	let prefs = $state<Pick<SheetPrefs, 'view' | 'scale' | 'columns' | 'dark' | 'instrument'>>({ view: 'all', scale: 1, columns: 1, dark: false, instrument: '' })
	let speed = $state(1)
	let settings = $state(false)
	const views: [SheetView, string][] = [['all', 'Tout'], ['lyrics', 'Paroles'], ['chords', 'Accords'], ...(measured ? [['grid', 'Grille'] as [SheetView, string]] : [])]
	const view = $derived<SheetView>(prefs.view === 'grid' && !measured ? 'all' : prefs.view)
	const grid = $derived(view === 'grid' && sheet ? sheetGrid(sheet, named) : null)
	/** En affichage « Grille », sous la mesure. */
	const notes = $derived(new Map(fixing && grid ? choices.filter((item) => !item.settled).flatMap((item) => item.bars.map((bar) => {
		const shown = barText(barBeats(bar))
		return [grid!.bars[bar]?.id, `ou ${item.versions.map(({ beats }) => barText(beats)).filter((text) => text !== shown).join(', ')}`] as const
	})) : []))
	const skipped = $derived(new Set(grid?.parts.filter((_, i) => !isPlayed(i)).map((part) => part.id)))
	onMount(() => {
		const { speed, alone: _, ...saved } = readSheetPrefs()
		// Au pupitre on lit de loin ; un téléphone, on le tient. Une feuille blanche éblouit dans une salle sombre.
		Object.assign(prefs, { scale: innerWidth > 640 ? 1 : 0, dark: matchMedia('(prefers-color-scheme: dark)').matches }, saved)
		if (speed !== undefined) scroll.speed = speed
	})
	function set(change: Partial<SheetPrefs>) {
		Object.assign(prefs, change)
		saveSheetPrefs(change)
	}
	const zoom = (by: -1 | 1) => set({ scale: Math.max(0, Math.min(SHEET_SCALES.length - 1, prefs.scale + by)) })
	function columns(count: number) {
		// Un autre axe de lecture : la position d'avant ne veut plus rien dire.
		scroll.running = false
		scroll.top()
		set({ columns: count })
	}
	function pace(direction: -1 | 1) {
		scroll.change(direction)
		saveSheetPrefs({ speed: scroll.speed })
	}
	let canFill = $state(false)
	let filled = $state(false)
	onMount(() => {
		canFill = document.fullscreenEnabled
		const look = () => { filled = !!document.fullscreenElement }
		look()
		document.addEventListener('fullscreenchange', look)
		return () => {
			document.removeEventListener('fullscreenchange', look)
			if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
		}
	})
	const fill = () => void (filled ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
	// Le média est partagé avec toute l'application : il reprend sa vitesse en partant.
	$effect(() => {
		const media = player.media
		if (!media || !mine) return
		media.defaultPlaybackRate = media.playbackRate = speed
		return () => { media.defaultPlaybackRate = media.playbackRate = 1 }
	})
	// Mains prises, l'écran ne doit pas s'éteindre.
	let awake = $state(true)
	onMount(() => {
		if (!('wakeLock' in navigator)) { awake = false; return }
		let lock: WakeLockSentinel | null = null
		let gone = false
		const hold = () => {
			// Le verrou tombe quand l'onglet passe en arrière-plan.
			if (document.visibilityState !== 'visible') return
			navigator.wakeLock.request('screen').then((held) => { awake = true; if (gone) void held.release(); else lock = held }).catch(() => { awake = false })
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
		if (editing || question || busy || event.ctrlKey || event.metaKey || event.altKey || target.closest('select, input, textarea')) return
		const forward = event.key === 'ArrowRight' || event.key === 'PageDown'
		if (event.key === ' ') {
			if (target.closest('button, a, summary')) return
			event.preventDefault()
			if (!event.repeat && saved) toggle()
		} else if (event.key === 'Escape') {
			if (settings) settings = false
			else if (shifting) shifting = null
			else if (choice) closeChoice()
			else if (fixing) stopFixing()
			else quit()
		} else if (event.key === '+' || event.key === '=') zoom(1)
		else if (event.key === '-') zoom(-1)
		else if (event.key.toLowerCase() === 'f') { if (canFill && !event.repeat) fill() }
		else if (shifting && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
			event.preventDefault()
			setShift(shifting.by + (forward ? 1 : -1))
		} else if (timing && event.key.startsWith('Arrow') && (forward || event.key === 'ArrowLeft')) {
			event.preventDefault()
			toLine(Math.max(0, Math.min(lines.length - 1, current + (forward ? 1 : -1))))
		} else if (forward || event.key === 'ArrowLeft' || event.key === 'PageUp') {
			// Sans prise, les flèches tournent la page : c'est ce qu'envoient les pédales Bluetooth.
			event.preventDefault()
			turn(forward ? 1 : -1)
		}
	}
	function stopFixing() {
		fixing = false
		closeChoice()
		done = trouble = shifting = null
	}
	// Touché à la souris ou au doigt, un bouton rend la barre d'espace à la lecture ; atteint au clavier, il la garde.
	function onclick(event: MouseEvent) {
		if (event.detail) (event.target as HTMLElement).closest('button')?.blur()
	}
	const short = (name: string) => name.replace(/^(\p{L}+)/u, (word) => (/^(ref|int|ins|fin|pon)/i.test(word) ? word.slice(0, 3) : word.charAt(0))).replace(/\s+/g, '').slice(0, 4)
	const takeLabel = (item: Take) => `Avec la prise ${item.take} · ${formatDateOnly(item.session_date, { day: 'numeric', month: 'long' })}${item.ready ? '' : ' · à caler'}`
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

<main class={['play-screen', `view-${fixing && view === 'lyrics' ? 'all' : view}`, { fixing, night: prefs.dark, paged: prefs.columns > 1 }]} style:--scale={SHEET_SCALES[prefs.scale]} style:--cols={prefs.columns}>
	<header>
		<div class="inner">
			<a class="back" href={home} onclick={leave} title="Quitter (Échap)" aria-label={back.label}><Icon name="chevron-left" /> <span>{back.label}</span></a>
			<div class="title">
				<h1>{song.title}</h1>
				{#if practice?.takes.length}
					<select value={take?.id ?? 0} aria-label="Jouer avec une prise, ou sans" onchange={(event) => { const id = Number(event.currentTarget.value); event.currentTarget.blur(); void pick(id) }}>
						<option value={0}>Sans prise, au tempo</option>
						{#each practice.takes as item (item.id)}<option value={item.id}>{takeLabel(item)}</option>{/each}
					</select>
				{/if}
			</div>
			{#if measured}<button class="control fixer" aria-pressed={fixing} aria-label={left ? `Corriger, ${left} accord${left > 1 ? 's' : ''} à choisir` : undefined} onclick={() => { if (fixing) stopFixing(); else { fixing = true; done = trouble = null } }}><Icon name="pencil" /> Corriger{#if left}<span class="left">{left}</span>{/if}</button>{/if}
			{#if canFill}<button class="control fixer" aria-pressed={filled} onclick={fill} aria-label="Plein écran" title="Plein écran (F)"><Icon name="fullscreen" /> <span class="wide">Plein écran</span></button>{/if}
		</div>
	</header>

	{#if prefs.instrument && measured}
		<div class="hands">
			<div class="inner" role="group" aria-label="Accord en cours et suivants"><div bind:clientWidth={handsWidth}>
				{#each upcoming as chord}{@render hand(chord.symbol, chord.now)}{/each}
			</div></div>
		</div>
	{/if}

	<div class="scroll" role="region" aria-label="Paroles et accords" bind:this={scroll.node} onscroll={scroll.measure} onwheel={() => { following = false }} ontouchmove={() => { following = false }} {@attach scroll.hold}>
		<div class="inner">
			{#if !awake}<p class="notice">Ce navigateur ne permet pas de garder l’écran allumé : il peut se mettre en veille pendant que tu joues.</p>{/if}
			{#if sheet?.errors.length}
				<div class="notice" role="alert">
					<p><strong>À corriger dans la feuille :</strong></p>
					{#each sheet.errors.slice(0, 8) as fault}<p>{fault}</p>{/each}
					{#if sheet.errors.length > 8}<p>et {sheet.errors.length - 8} autres.</p>{/if}
					<p><a href="/songs/{song.id}/partition?modifier">Modifier le texte</a></p>
				</div>
			{/if}
			{#if !saved}
				<div class="blank"><EmptyState icon="sheet" title="Pas encore de feuille de répétition" text="C’est elle qui se lit ici : les paroles, avec les accords au-dessus.">
					<a class="btn btn-primary" href="/songs/{song.id}/partition?modifier"><Icon name="plus" /> Créer la feuille</a>
				</EmptyState></div>
			{:else if !measured}
				{#if song.has_takes}<p class="notice">Écrite en mesures, cette feuille suivrait vos prises, accord par accord. <a href="/songs/{song.id}/partition?modifier&grille">La mettre en mesures</a></p>{/if}
			{:else if take && !take.ready}
				<div class="notice">
					<p>BandStash n’a pas encore repéré les mesures de la prise {take.take} : la feuille ne peut pas la suivre.</p>
					{#if problem}<p role="alert">{problem}</p>{/if}
					<button class="btn btn-primary" onclick={analyse} disabled={analysing}>{#if analysing}<span class="spinner" aria-hidden="true"></span> Analyse en cours…{:else}Caler cette prise{/if}</button>
				</div>
			{:else if take && !timing}
				<p class="notice">La prise {take.take} ressemble trop peu à la feuille pour la suivre : une autre structure, ou une analyse à corriger. <a href="/recording/{take.id}#analyse">Voir son analyse</a></p>
			{:else if timing?.shift}
				<p class="notice">Prise jouée {Math.abs(timing.shift)} demi-ton{Math.abs(timing.shift) > 1 ? 's' : ''} plus {timing.shift > 0 ? 'haut' : 'bas'} que la feuille : les accords sont écrits dans son ton.</p>
			{/if}

			{#if prefs.instrument && measured}
				<details class="palette">
					<summary>Les {palette.length} accords du morceau</summary>
					<div>{#each palette as symbol (symbol)}{@render hand(symbol, false)}{/each}</div>
				</details>
			{/if}
			{#if grid}
				<div class="whole-grid"><RecordingGrid {grid} whole time={beat < 0 ? -1 : (beat * BEAT_MS) / 1000} {skipped} notes={fixing ? notes : null} selected={asked === null ? null : grid.bars[asked]?.id} onpick={led ? toBar : undefined} onchord={fixing ? openInGrid : undefined} /></div>
			{:else if sheet}<PlayedSheet {sheet} {beat} {timing} {named} {view} onpick={led ? (index) => toLine(index, true) : undefined}
				fix={fixing ? { busy: !!shifting, shifted, onchord: touch, onshift: startShift } : null}
				choices={fixing && !shifting ? { bars: marked, open: new Set(choice?.bars) } : null} />{/if}
			{#if others?.manifest.length}<div class="text"><SheetText songId={song.id} sheet={others} view={view === 'grid' ? 'chords' : view} semitones={shift} scores /></div>{/if}
		</div>
	</div>

	{#if shifting}
		<div class="fix" role="group" aria-label="Décaler les paroles">
			<div class="inner shift">
				<p class="what"><strong>« {shifting.text} »</strong> <span aria-live="polite">{shiftLabel}</span></p>
				<div class="moves">
					<button class="btn btn-secondary" onclick={() => setShift(shifting!.by - 1)} disabled={!canShift.earlier || busy}><Icon name="chevron-left" /> Plus tôt</button>
					<button class="btn btn-secondary" onclick={() => setShift(shifting!.by + 1)} disabled={!canShift.later || busy}>Plus tard <Icon name="chevron-right" /></button>
					{#if led}<button class="btn btn-secondary" disabled={!playing && !shiftHeard} title={!shiftHeard ? 'Cette prise ne permet pas de suivre ce passage : choisis-en une autre' : undefined} onclick={() => (playing ? pause() : toLine(shifted, true))}><Icon name={playing ? 'pause' : 'play'} /> {playing ? 'Pause' : 'Écouter'}</button>{/if}
				</div>
				{#if !shifting.last}<label class="rest"><input type="checkbox" checked={shifting.rest} disabled={!canShift.other || busy} onchange={(event) => setShift(shifting!.by, event.currentTarget.checked)} /> Avec la suite de cette partie</label>{/if}
				{#if trouble}<p class="trouble" role="alert">{trouble}</p>{/if}
				<div class="ends">
					<button class="btn btn-secondary" onclick={() => { shifting = null }} disabled={busy}>Annuler</button>
					<button class="btn btn-primary" onclick={keepShift} disabled={!shifting.by || busy}>{busy ? 'Sauvegarde…' : 'Valider pour le groupe'}</button>
				</div>
			</div>
		</div>
	{:else if choice && sheet && asked !== null}
		<div class="fix">
			<div class="inner choosing">
				{#key asked}<SheetChoicePanel {choice} where={choicePlace} rank={rank + 1} total={choices.length} written={barBeats(asked)} {named}
					takes={new Map(practice?.takes.map((item) => [item.id, item]))} current={take} listening={heardTake} {busy} problem={trouble}
					onlisten={hearTake} onchoose={choose} ongo={stepChoice} oncorrect={openAsked} onclose={closeChoice} />{/key}
			</div>
		</div>
	{:else if fixing || done || trouble}
		<div class="fix" role="status">
			<div class="inner">
				<p>{trouble ?? (done ? `${done.said}, pour tout le groupe.` : view === 'grid' ? 'Touche un accord pour le corriger. Les paroles se décalent en affichage « Tout ».' : 'Touche un accord pour le corriger, ou la double flèche d’une ligne pour décaler ses paroles.')}
					{#if left && fixing && !trouble && !done}<strong>{left} endroit{left > 1 ? 's' : ''} où vous ne jouez pas toujours pareil, marqué{left > 1 ? 's' : ''} « ? ».</strong>{/if}</p>
				{#if left && fixing && !trouble && !done}<button class="btn btn-secondary btn-sm" onclick={() => openChoice(nextChoice()!.bars[0])}>Choisir</button>{/if}
				{#if done && !trouble}<button class="btn btn-secondary btn-sm" onclick={undo} disabled={busy}>Défaire</button>{/if}
				<button class="btn btn-primary btn-sm" onclick={stopFixing}>Terminé</button>
			</div>
		</div>
	{/if}
	{#if saved}
		<footer>
			{#if !following && led && current >= 0 && !choice}<button class="rejoin" onclick={() => { following = true }}>Revenir à la lecture</button>{/if}
			<div class="inner">
				{#if sheet && measured}
					<div class="strip" role="group" aria-label="Structure du morceau">
						{#each sheet.sections as part, s}
							<button
								type="button" class={partTint(part.name)} style:flex-grow={part.to - part.from}
								aria-label={part.name} title={part.name} aria-current={s === section ? 'true' : undefined}
								disabled={!led || !isPlayed(s)}
								style:--done="{Math.max(0, Math.min(1, (beat + 1 - part.from) / (part.to - part.from))) * 100}%"
								onclick={() => toSection(s)}
							><span class="long">{part.name}</span><span class="abbr">{short(part.name)}</span></button>
						{/each}
					</div>
				{/if}
				<div class="controls">
					<button class="play" onclick={toggle} aria-label={playing ? 'Pause' : measured ? 'Lire' : 'Défiler'} title="Espace"><Icon name={playing ? 'pause' : 'play'} size="1.35rem" /></button>
					<p class="where">
						<strong>{where.name}{#if where.bar}<span class="wide">&nbsp;· mesure {where.bar.at} sur {where.bar.of}</span>{/if}</strong>
						{#if measured}<span class="time">{formatTimecode(second)}<span class="wide">&nbsp;/ {formatTimecode(Math.floor(duration))}</span>{#if where.bar}<span class="narrow">&nbsp;· mes. {where.bar.at}/{where.bar.of}</span>{/if}</span>
						{:else if prefs.columns > 1}<span class="time">Col. {scroll.column}–{Math.min(scroll.column + prefs.columns - 1, scroll.total)} / {scroll.total}</span>{/if}
					</p>
					{#if measured}<button class="control" aria-pressed={loop !== null} disabled={!led} onclick={() => { loop = loop === null ? Math.max(0, section) : null }} aria-label="Section en boucle"><Icon name="repeat" /> <span class="wide">Section en boucle</span></button>{/if}
					{#if free && clock}
						<div class="pace">
							<div class="group" role="group" aria-label="Tempo">
								<button class="control" onclick={() => clock.nudge(-1)} aria-label="Ralentir" title="Plus lent">−</button>
								<button class="control bpm" onclick={() => clock.reset()} disabled={clock.bpm === clock.reference} title="Revenir à {clock.reference} BPM">{clock.bpm} BPM</button>
								<button class="control" onclick={() => clock.nudge(1)} aria-label="Accélérer" title="Plus vite">+</button>
							</div>
							<button class="control" aria-pressed={click} onclick={() => { click = !click }} title="Un clic à chaque temps, plus haut sur le premier de la mesure"><i class="light" class:lit={click && clock.lit}></i> Clic</button>
						</div>
					{:else if measured}
						<select class="control" bind:value={speed} aria-label="Vitesse">{#each [1, .9, .8, .7, .6, .5] as rate}<option value={rate}>{rate * 100} %</option>{/each}</select>
					{:else}
						<div class="pace night">
							<div class="group" role="group" aria-label="Vitesse du défilement">
								<button class="control" onclick={() => pace(-1)} disabled={!scroll.auto && scroll.speed === 0} aria-label="Défiler plus lentement" title="Plus lent">−</button>
								{#if song.reference_duration_s}<button class="control" aria-pressed={scroll.auto} onclick={() => { scroll.auto = true }} title="Défiler sur la durée du morceau">Auto</button>{/if}
								<button class="control" onclick={() => pace(1)} disabled={!scroll.auto && scroll.speed === SCROLL_SPEEDS.length - 1} aria-label="Défiler plus vite" title="Plus vite">+</button>
							</div>
							{#if clock}<MetronomeControl metronome={clock} />{/if}
						</div>
					{/if}
					<button class="control" aria-expanded={settings} aria-controls="play-settings" onclick={() => { settings = !settings }} aria-label="Affichage"><Icon name="sliders" /> <span class="wide">Affichage</span></button>
				</div>
				{#if settings}
					<div class="settings" id="play-settings">
						<div class="group" role="group" aria-label="Afficher">
							{#each views as [value, label]}<button class="control" aria-pressed={view === value} onclick={() => set({ view: value })}>{label}</button>{/each}
						</div>
						<div class="group" role="group" aria-label="Taille du texte">
							<button class="control" onclick={() => zoom(-1)} disabled={prefs.scale === 0} aria-label="Réduire le texte">A−</button>
							<button class="control" onclick={() => zoom(1)} disabled={prefs.scale === SHEET_SCALES.length - 1} aria-label="Agrandir le texte">A+</button>
						</div>
						{#if measured}<select class="control" value={prefs.instrument} onchange={(event) => set({ instrument: event.currentTarget.value as SheetPrefs['instrument'] })} aria-label="Schémas d’accords"><option value="">Sans schéma</option><option value="guitar">Schémas guitare</option><option value="keyboard">Schémas clavier</option></select>{/if}
						<select class="control" value={prefs.columns} onchange={(event) => columns(Number(event.currentTarget.value))} aria-label="Colonnes">{#each { length: MAX_COLUMNS } as _, k}<option value={k + 1}>{k + 1} colonne{k ? 's' : ''}</option>{/each}</select>
						<select class="control" bind:value={transposed} aria-label="Transposer">{#each { length: 11 } as _, k}{@const by = k - 5}<option value={by}>{by ? `Transposer ${by > 0 ? '+' : '−'}${Math.abs(by)}` : 'Ton d’origine'}</option>{/each}</select>
						<button class="control" aria-pressed={prefs.dark} onclick={() => set({ dark: !prefs.dark })}>Sombre</button>
					</div>
				{/if}
			</div>
		</footer>
	{/if}
</main>

{#if editing && sheet}
	<ChordEditor
		{sheet} symbol={editing.chord.symbol} chord={editing.chord} where={place} {busy} problem={trouble}
		note={shift ? `La feuille est écrite ${Math.abs(shift)} demi-ton${Math.abs(shift) > 1 ? 's' : ''} plus ${shift > 0 ? 'bas' : 'haut'} que ce que tu lis : l’accord se corrige dans le ton de la feuille.` : undefined}
		hearing={until !== null} onHear={hearable ? hear : undefined}
		saveLabel="Corriger pour le groupe" onSave={correct} onRemove={remove} {sources} onMove={move} onClose={close}
	/>
{/if}
<ConfirmDialog
	open={!!question} title="Corriger quand même ?" message={question ? `${question.message} La feuille actuelle restera dans les versions précédentes.` : ''}
	confirmLabel="Corriger quand même" onConfirm={() => question?.answer(true)} onCancel={() => question?.answer(false)}
/>

<style>
	/* Au-dessus de toute l'application ; la page derrière ne défile pas. */
	:global(html:has(.app-shell .play-screen)) { overflow: hidden; scrollbar-gutter: auto; }
	.play-screen { position: fixed; inset: 0; z-index: 200; display: flex; flex-direction: column; margin: 0; padding: 0; background: var(--color-bg); color: var(--color-text); }
	/* La colonne s'élargit avec le texte. */
	.inner { box-sizing: border-box; width: 100%; max-width: calc(900px * var(--scale)); margin: 0 auto; padding-inline: 1rem; }

	header { background: var(--sleeve-bg); color: var(--sleeve-text); }
	header .inner { display: flex; align-items: center; gap: .75rem; padding-block: .6rem; }
	header :focus-visible, footer :focus-visible { outline-color: var(--sleeve-focus); }
	.back { display: inline-flex; flex: none; align-items: center; gap: .15rem; min-height: 38px; color: var(--sleeve-kicker); font-size: var(--text-sm); text-decoration: none; }
	.back:hover span { text-decoration: underline; }
	.title { flex: 1; min-width: 0; }
	h1 { margin: 0; overflow: hidden; font-size: var(--text-lg); line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
	.title { display: flex; flex-wrap: wrap; align-items: center; gap: .1rem .75rem; }
	.title select { max-width: 100%; min-height: 36px; padding: .2rem .5rem; border: 1px solid var(--sleeve-edge); border-radius: var(--radius-xl); background: var(--sleeve-glass-hover); color: var(--sleeve-text); font: inherit; font-size: var(--text-sm); }
	.title option { background: var(--color-nav); }

	.scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
	/* La fin du morceau remonte à hauteur d'yeux. */
	.scroll > .inner { padding-bottom: 50vh; }
	/* En colonnes : une bande horizontale, chaque colonne à la hauteur de l'écran, N tiennent exactement. */
	.paged .scroll { overflow: auto hidden; scrollbar-gutter: auto; container-type: size; }
	.paged .scroll > .inner { max-width: none; height: 100%; padding: 1rem; column-fill: auto; column-gap: 2rem; column-width: calc((100cqw - 2rem - (var(--cols) - 1) * 2rem) / var(--cols) - 1px); }
	.text { margin-top: 1.5rem; font-size: calc(var(--text-lg) * var(--scale)); }
	.scroll .notice + .text { margin-top: 1rem; }

	/* Les tokens redéfinis sur ce seul écran : boutons, champs, accords et gravure ABC suivent. */
	.night {
		color-scheme: dark;
		--color-bg: #1E1D1B; --color-bg-subtle: #262522; --color-bg-muted: #36342F;
		--color-border: #57534C; --color-border-light: #3D3B37; --color-border-input: #57534C;
		--color-text: #ECE8E0; --color-text-secondary: #B8B2A8; --color-text-muted: var(--color-mid);
		--color-accent-dark: #F2926D; /* accords : l'orange foncé ne se lit pas sur fond sombre */
		--color-accent-light: #4A2B20;
		--color-primary: #ECE8E0; --color-primary-hover: #FFFFFF;
		--color-warning-bg: #3A3118; --color-warning-text: #E9D49A;
	}
	/* .btn-primary écrit en blanc : sur le bouton clair du thème sombre, le texte passe au fond. */
	.night :global(.btn-primary) { color: var(--color-bg); }

	.hands { flex: none; border-bottom: 1px solid var(--color-border-light); }
	.hands .inner > div { display: flex; gap: 4px; padding-block: .5rem; }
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

	/* Quatre mesures par ligne à toutes les tailles : le texte s'arrête de grossir quand un accord remplirait sa case. */
	.whole-grid { margin-top: .75rem; --grid-text: min(calc(var(--text-lg) * var(--scale)), calc((100vw - 3rem) / var(--cols) / 15)); --grid-now: var(--color-accent-strong); --grid-now-soft: #fff; }
	/* Les fenêtres s'ouvrent par-dessus la page, qui couvre déjà toute l'application. */
	:global(html:has(.play-screen) .modal-backdrop) { z-index: 210; }
	.left { display: inline-grid; place-items: center; min-width: 1.35rem; height: 1.35rem; padding: 0 .3rem; border-radius: var(--radius-pill); background: var(--color-warning-bg); color: var(--color-warning-text); font-size: var(--text-xs); font-weight: 700; }
	.fix .choosing { display: block; max-height: 55vh; overflow-y: auto; }
	.fix .shift { flex-wrap: wrap; gap: .5rem .75rem; }
	.fix .what { flex: 1 1 100%; }
	.fix .trouble { flex: 1 1 100%; color: var(--color-error); }
	.moves, .ends { display: flex; flex-wrap: wrap; gap: .5rem; }
	.ends { margin-left: auto; }
	.rest { display: inline-flex; align-items: center; gap: .4rem; min-height: 34px; font-size: var(--text-sm); }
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
	.settings { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .5rem; padding-top: .5rem; border-top: 1px solid var(--sleeve-edge); }
	.pace { display: flex; flex-wrap: wrap; gap: .5rem; }
	.bpm { min-width: 5.5rem; font-variant-numeric: tabular-nums; }
	.bpm:disabled { opacity: 1; }
	.light { width: .7em; height: .7em; border: 1.5px solid currentColor; border-radius: 50%; }
	.light.lit { border-color: var(--color-accent); background: var(--color-accent); }
	.fixer { flex: none; border-color: var(--sleeve-edge); background: var(--sleeve-glass-hover); }
	.group { display: flex; }
	.group .control { margin-left: -1px; border-radius: 0; }
	.group .control:first-child { border-radius: var(--radius-xl) 0 0 var(--radius-xl); }
	.group .control:last-child { border-radius: 0 var(--radius-xl) var(--radius-xl) 0; }
	.rejoin { position: absolute; left: 50%; bottom: calc(100% + .75rem); min-height: 40px; padding: .25rem 1rem; border: 0; border-radius: var(--radius-pill); background: var(--sleeve-bg); color: var(--sleeve-text); box-shadow: var(--shadow-popover); font: inherit; font-size: var(--text-sm); transform: translateX(-50%); cursor: pointer; }

	@media (max-width: 640px) {
		.inner { padding-inline: .5rem; }
		header .inner { gap: .5rem; }
		.back span, .wide, .strip .long { display: none; }
		.back { justify-content: center; width: 38px; }
		.title { flex-direction: column; flex-wrap: nowrap; align-items: stretch; }
		h1 { font-size: var(--text-base); }
		.shape { height: 72px; }
		.shape.keys { height: 38px; }
		.text { font-size: calc(var(--text-base) * var(--scale)); }
		.strip .abbr, .narrow { display: inline; }
		.where { flex-basis: 6rem; }
		.controls .control { padding-inline: .7rem; }
		/* Le tempo sur sa rangée : les autres commandes gardent leur place, avec une prise ou sans. */
		.pace:not(:has(> :only-child)) { order: 1; flex-basis: 100%; }
	}
	@media print { .play-screen { position: static; } header, footer, .hands, .palette { display: none; } }
</style>
