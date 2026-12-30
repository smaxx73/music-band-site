<!--
	Corriger un accord de la feuille : son nom, sa position à la guitare, pour lui seul ou pour tous les mêmes ;
	en ajouter un pendant qu'il tient, le changer de syllabe, ou le retirer.
	Dessiné note à note, il dit quel accord c'est. Sert à l'écran « Jouer » et à l'atelier.
-->
<script lang="ts">
	import { onDestroy, untrack } from 'svelte'
	import ChordDiagram from '$lib/components/ChordDiagram.svelte'
	import GuitarNeck, { draftOf, type Draft } from '$lib/components/GuitarNeck.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import { chordCount, heirOf, nearestWord, sameShape, sungAt, syllablesOf, type ChordFix, type Span } from '$lib/chord-correction'
	import { chordNames, sameChord, spelling } from '$lib/chord-names'
	import { guitarShape, type GuitarShape } from '$lib/chord-shapes'
	import { ChordSound, midiNotes } from '$lib/chord-sound'
	import { classicShapes } from '$lib/guitar-positions'
	import type { MeasuredSheet, SheetChord } from '$lib/measured-sheet'
	import { parseChordSymbol, showChord } from '$lib/recording-grid'

	let { sheet, symbol, chord, where, note, drawing = false, busy = false, problem = null, hearing = false, onHear, saveLabel, onSave, onRemove, sources, onMove, onClose }: {
		sheet: MeasuredSheet
		/** L'accord tel que la feuille l'écrit : `Bm(2)` pour une seconde position. */
		symbol: string | null
		/** Celui qu'on a touché ; sans lui, la correction vaut pour tous. */
		chord?: SheetChord
		/** Où il est : « Couplet 1, mesure 3 ». */
		where?: string
		note?: string
		/** Ouvrir le manche d'emblée. */
		drawing?: boolean
		busy?: boolean
		problem?: string | null
		hearing?: boolean
		/** Faire entendre la prise à cet endroit. */
		onHear?: () => void
		saveLabel: string
		/** `span` : un accord ajouté, sur ces temps-là de `chord`. */
		onSave: (fix: ChordFix, chord?: SheetChord, span?: Span) => void
		onRemove?: (chord: SheetChord) => void
		/** Les sources que `sheet` a lues, pour y déplacer l'accord. */
		sources?: string[]
		/** `cut` : sa nouvelle place dans ses `Syllables`. */
		onMove?: (chord: SheetChord, cut: number) => void
		onClose: () => void
	} = $props()

	const nameOf = (other: string) => sheet.shapes.names[other] ?? other
	const say = (name: string) => (name === 'N' ? 'N.C.' : showChord(name))
	const shapeOf = (other: string | null) => (other && other !== 'N' ? guitarShape(other, sheet.shapes) : null)
	const before = untrack(() => ({ name: symbol && nameOf(symbol), shape: shapeOf(symbol) }))
	const written = $derived(symbol ? sheet.shapes.guitar[symbol] : undefined)

	// --- Remplacer, ajouter, déplacer ou retirer ---

	let mode = $state<'replace' | 'add' | 'move' | 'remove'>('replace')
	const adding = $derived(mode === 'add')
	const moving = $derived(mode === 'move')
	const removing = $derived(mode === 'remove')
	/** Ni l'un ni l'autre ne touchent à l'accord lui-même. */
	const naming = $derived(!moving && !removing)
	const heir = $derived(chord ? heirOf(sheet, chord) : 'alone')
	const farewell = $derived(
		heir === 'held' ? 'Il ne fait que tenir l’accord de la ligne d’avant : retire-le là où il commence.'
		: heir === 'alone' ? 'C’est le seul accord de cette partie : rien ne peut prendre sa place. Écris N.C. si rien ne joue.'
		: heir.before ? `${say(nameOf(heir.chord.symbol!))}, juste avant, tiendra à sa place. Les paroles restent.`
		: `${say(nameOf(heir.chord.symbol!))}, juste après, commencera plus tôt. Les paroles restent.`)
	/** Les temps de l'accord touché, mesure par mesure. */
	const bars = $derived.by(() => {
		if (!chord) return []
		const end = chord.at + chord.beats
		return sheet.bars.flatMap((from, i) => {
			const to = sheet.bars[i + 1] ?? sheet.beats.length
			if (to <= chord.at || from >= end) return []
			const beats = Array.from({ length: Math.min(to, end) - Math.max(from, chord.at) }, (_, k) => Math.max(from, chord.at) + k)
			return [{ from, to: Math.min(to, end), beats }]
		})
	})
	let span = $state<Span>({ from: 0, to: 0 })
	const whole = $derived(!!chord && span.from === chord.at && span.to === chord.at + chord.beats)
	/** Du temps touché à la fin de sa mesure : c'est là qu'un accord change le plus souvent. */
	function startAt(beat: number) {
		span = { from: beat, to: bars.find((bar) => beat < bar.to)!.to }
		cut = null
	}
	/** Les paroles qu'il vient couper, et la lettre où il tombe : au mot le plus proche tant qu'on n'a pas choisi. */
	const sung = $derived(adding && chord ? sungAt(chord, span.from) : null)
	let cut = $state<number | null>(null)
	const around = $derived(chord && sources ? syllablesOf(sources, sheet, chord) : null)
	const stuck = $derived(
		heir === 'held' ? 'Il ne fait que tenir l’accord de la ligne d’avant : déplace-le là où il commence.'
		: 'Pas de paroles à cet endroit, ou elles sont écrites sur la ligne du dessous, sans place précise.')
	/** Les paroles à l'écran, et la lettre où l'accord tombe tant qu'on n'a rien touché. */
	const words = $derived(moving ? (around?.text ?? '') : (sung?.text ?? ''))
	const landing = $derived(moving ? (around?.cut ?? 0) : sung ? nearestWord(sung.text, (span.from - sung.at) / (sung.to - sung.at)) : 0)
	const letter = $derived(cut ?? landing)
	/** Un accord tombe sur une lettre, pas sur l'espace d'avant. */
	function land(at: number, by: 1 | -1 = 1) {
		while (at > 0 && at < words.length && !words[at].trim()) at += by
		cut = Math.max(0, Math.min(words.length, at))
	}
	function turn(to: typeof mode) {
		if (mode === to) return
		mode = to
		drawn = false
		cut = null
		if (adding) startAt(bars.length > 1 ? bars[1].from : chord!.at + Math.ceil(chord!.beats / 2))
		rename(adding ? '' : before.name === 'N' ? 'N.C.' : (before.name ?? ''))
	}

	// --- Le nom ---

	let typed = $state(before.name === 'N' ? 'N.C.' : (before.name ?? ''))
	const name = $derived(typed.trim() ? parseChordSymbol(typed) || undefined : undefined)
	const palette = $derived([...new Set(sheet.beats.filter((beat) => beat !== null && beat !== 'N').map((beat) => nameOf(beat!)))])

	// --- La position ---

	let draft = $state<Draft>(draftOf(before.shape))
	/** Touché : la position est à soi, le nom qu'on tape ne la remplace plus. */
	let drawn = $state(false)
	const empty = $derived(draft.frets.every((fret) => fret === null))
	const classics = $derived(name && name !== 'N' ? classicShapes(name) : [])
	const finished = $derived<GuitarShape>({ base: draft.base, frets: [...draft.frets], fingers: draft.fingers.some((finger) => finger !== null) ? [...draft.fingers] : null })

	/** Ce que disent les notes dessinées. */
	const spell = $derived(spelling(sheet.beats))
	const heard = $derived(chordNames(midiNotes(draft), spell))
	const agreed = $derived(!!name && name !== 'N' && heard.some((other) => sameChord(other, name)))

	function rename(to: string) {
		typed = to
		followName()
	}
	function followName() {
		if (drawn) return
		// Une position dessinée dans la feuille qui a déjà les notes du nouveau nom : c'est le nom qui était faux.
		const right = !adding && written && name && name !== 'N' && chordNames(midiNotes(written), spell).some((other) => sameChord(other, name!))
		draft = draftOf(right || name === before.name ? before.shape : shapeOf(name ?? null))
	}
	function useShape(shape: GuitarShape | null) {
		draft = draftOf(shape)
		drawn = true
	}
	function undraw() {
		drawn = false
		followName()
	}

	// --- Pour lui seul, ou pour tous ---

	const count = $derived(chordCount(sheet, symbol, chord))
	let every = $state(untrack(() => !chord))
	const choice = $derived(mode === 'replace' && !!chord && symbol !== null && count.all > count.here)

	const moved = $derived(!empty && name !== 'N' && !sameShape(finished, shapeOf(name === before.name ? symbol : (name ?? null))))
	const changed = $derived(!!name && (name !== before.name || moved))
	function save(event: SubmitEvent) {
		event.preventDefault()
		if (busy) return
		if (removing) { if (typeof heir !== 'string') onRemove?.(chord!); return }
		if (moving) { if (around && letter !== landing) onMove?.(chord!, letter); return }
		if (!changed) return
		onSave({ name: name!, ...(moved ? { shape: finished } : {}) }, every && !adding ? undefined : chord, adding ? { ...span, ...(sung ? { cut: letter } : {}) } : undefined)
	}

	const sound = new ChordSound()
	onDestroy(() => sound.destroy())
</script>

{#snippet syllable()}
	{@const shown = moving ? before.name : name}
	<p class="lead">Touche la syllabe où il tombe :</p>
	<div class="syllable">
		<button type="button" class="btn btn-secondary btn-icon" aria-label="Une lettre plus tôt" disabled={letter === 0} onclick={() => land(letter - 1, -1)}><Icon name="chevron-left" /></button>
		<!-- Au clavier, ce sont les deux boutons qui le déplacent. -->
		<div class="letters" aria-hidden="true">
			{#each words as sign, i}{#if i === letter}<b><i>{shown ? say(shown) : '?'}</i></b>{/if}<button type="button" tabindex="-1" class:after={i >= letter} onclick={() => land(i)}>{sign}</button>{/each}{#if letter === words.length}<b><i>{shown ? say(shown) : '?'}</i></b>{/if}
		</div>
		<button type="button" class="btn btn-secondary btn-icon" aria-label="Une lettre plus loin" disabled={letter === words.length} onclick={() => land(letter + 1)}><Icon name="chevron-right" /></button>
		<span class="unseen" role="status">{letter < words.length ? `Sur « ${words.slice(letter).split(/\s/)[0]} »` : 'Après les paroles'}</span>
	</div>
{/snippet}

<Modal title={moving ? `Déplacer ${say(before.name!)}` : removing ? `Retirer ${say(before.name!)}` : adding ? `Ajouter un accord pendant ${say(before.name!)}` : `Corriger ${symbol ? say(before.name!) : 'cet accord'}`} {onClose}>
	<form onsubmit={save}>
		<div class="modal-body">
			{#if where || onHear}
				<div class="where">
					<span>{where}</span>
					{#if onHear}<button type="button" class="btn btn-secondary btn-sm" onclick={onHear}><Icon name={hearing ? 'pause' : 'play'} /> {hearing ? 'Arrêter' : 'Entendre la prise ici'}</button>{/if}
				</div>
			{/if}
			{#if note}<p class="note">{note}</p>{/if}

			{#if chord && symbol}
				<div class="modes" role="group" aria-label="Que faire de cet accord ?">
					<button type="button" aria-pressed={mode === 'replace'} onclick={() => turn('replace')}>Remplacer</button>
					{#if chord.beats > 1}<button type="button" aria-pressed={adding} onclick={() => turn('add')}>Ajouter</button>{/if}
					{#if onMove}<button type="button" aria-pressed={moving} onclick={() => turn('move')}>Déplacer</button>{/if}
					{#if onRemove}<button type="button" aria-pressed={removing} onclick={() => turn('remove')}>Retirer</button>{/if}
				</div>
			{/if}
			{#if removing}<p class="lead">{farewell}</p>{/if}
			{#if moving}
				{#if around}
					{@render syllable()}
					<p class="lead">Il reste sur le même temps : seule sa place dans les paroles change.</p>
				{:else}<p class="lead">{stuck}</p>{/if}
			{/if}
			{#if adding}
				<p class="lead" id="chord-start">Il commence sur le temps :</p>
				<div class="beats" role="group" aria-labelledby="chord-start">
					{#each bars as bar (bar.from)}
						<div>{#each bar.beats as beat (beat)}<button type="button" class:taken={beat >= span.from && beat < span.to} aria-pressed={beat === span.from} aria-label="Temps {beat - bar.from + 1}{bars.length > 1 ? `, mesure ${bars.indexOf(bar) + 1}` : ''}" onclick={() => startAt(beat)}>{beat - bar.from + 1}</button>{/each}</div>
					{/each}
				</div>
				<div class="length" role="group" aria-label="Durée">
					<span>Il dure <b>{span.to - span.from}</b> temps</span>
					<button type="button" class="btn btn-secondary btn-icon" aria-label="Un temps de moins" disabled={span.to - span.from === 1} onclick={() => span.to--}><Icon name="minus" /></button>
					<button type="button" class="btn btn-secondary btn-icon" aria-label="Un temps de plus" disabled={span.to === chord!.at + chord!.beats} onclick={() => span.to++}><Icon name="plus" /></button>
				</div>
				{#if sung}{@render syllable()}{/if}
				<p class="lead">{whole ? `Il prend toute la place de ${say(before.name!)}.` : `${say(before.name!)} garde les autres temps.`}</p>
			{/if}

			{#if naming}
			<div class="top">
				<div class="naming">
					<label for="chord-name">{adding ? 'Nouvel accord' : 'Accord'}</label>
					<input id="chord-name" class="form-input" bind:value={typed} oninput={followName} autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="16" aria-invalid={!!typed.trim() && !name} aria-describedby="chord-reading" />
					<p id="chord-reading" class:wrong={typed.trim() && !name}>{typed.trim() && !name ? 'Je ne lis pas cet accord. Par exemple : F#m, Bb7, D/F#, ou N.C. pour un silence.' : 'F#m, Bb7, D/F#… ou N.C. si rien ne joue.'}</p>
				</div>
				<div class="shown">
					{#if name === 'N'}<span>Silence</span>
					{:else if empty}<span>Pas de schéma</span>
					{:else}<ChordDiagram symbol={name ?? heard[0] ?? 'C'} guitar={draft} />{/if}
				</div>
			</div>

			<div class="chips" role="group" aria-label="Accords du morceau">
				{#each palette as other (other)}<button type="button" class="chip" aria-pressed={other === name} onclick={() => { drawn = false; rename(other) }}>{say(other)}</button>{/each}
			</div>

			<details bind:open={drawing}>
				<summary>Position à la guitare, note à note</summary>
				{#if classics.length}
					<div class="classics" role="group" aria-label="Positions classiques">
						{#each classics as shape}
							{@const chosen = sameShape(shape, finished)}
							<button type="button" class:chosen aria-pressed={chosen} onclick={() => useShape(shape)}>
								<span class="drawing"><ChordDiagram symbol={name!} guitar={shape} /></span>
								<small>{shape.frets.includes(0) ? 'Ouvert' : `Case ${shape.base}`}</small>
							</button>
						{/each}
					</div>
				{/if}
				<div class="heard" class:odd={drawn && !agreed} role="status">
					{#if empty}<p>Pose des notes : je te dirai quel accord c’est.</p>
					{:else if !heard.length}<p>Je ne reconnais pas d’accord dans ces notes. Son nom reste à écrire.</p>
					{:else}
						<p>{agreed ? 'Ces notes sont bien celles de' : name && name !== 'N' ? `Ces notes ne donnent pas ${say(name)}, mais` : 'Ces notes donnent'}{agreed ? ` ${say(name!)}.` : ' :'}{agreed && heard.length > 1 ? ' On peut aussi l’écrire :' : ''}</p>
						<div class="chips">{#each heard.filter((other) => !agreed || !sameChord(other, name!)) as other (other)}<button type="button" class="chip" onclick={() => { drawn = true; rename(other) }}>{say(other)}</button>{/each}</div>
					{/if}
				</div>
				<GuitarNeck bind:draft onTouch={() => (drawn = true)} />
				{#if drawn}<button type="button" class="btn-link btn-link-muted" onclick={undraw}>Oublier mon dessin</button>
				{:else if written && !classics.length}<button type="button" class="btn-link btn-link-muted" disabled={busy} onclick={() => onSave({ name: before.name!, shape: null })}>Retirer le schéma de la feuille</button>{/if}
			</details>
			{/if}

			{#if choice}
				<fieldset>
					<legend>Corriger</legend>
					<label><input type="radio" bind:group={every} value={false} /> <span>Seulement celui-ci{#if count.here > 1}<small>Le refrain n’est écrit qu’une fois : ses {count.here} passages changent ensemble.</small>{/if}</span></label>
					<label><input type="radio" bind:group={every} value={true} /> <span>Les {count.all} {say(before.name!)} du morceau</span></label>
				</fieldset>
			{:else if chord && count.here > 1}<p class="note">Le refrain n’est écrit qu’une fois : ses {count.here} passages changent ensemble.</p>{/if}
			{#if problem}<p class="wrong" role="alert">{problem}</p>{/if}
		</div>
		<div class="modal-footer">
			{#if naming}<button type="button" class="btn btn-secondary listen" disabled={empty || name === 'N'} aria-label="Écouter l’accord" title="Écouter la position affichée" onclick={() => sound.strum(midiNotes(draft))}><Icon name="volume" /> <span>Écouter</span></button>{/if}
			<button type="button" class="btn btn-secondary" onclick={onClose}>Annuler</button>
			<button class="btn btn-primary" disabled={busy || (removing ? typeof heir === 'string' : moving ? !around || letter === landing : !changed)}>{busy ? 'Un instant…' : moving ? 'Déplacer pour le groupe' : removing ? 'Retirer pour le groupe' : adding ? 'Ajouter pour le groupe' : saveLabel}</button>
		</div>
	</form>
</Modal>

<style>
	p { margin: .3rem 0 0; color: var(--color-text-secondary); font-size: var(--text-xs); line-height: 1.45; }
	.wrong { color: var(--color-error); }
	.where { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; margin-bottom: .75rem; font-size: var(--text-sm); }
	.note { margin: 0 0 .75rem; }
	.modes { display: grid; grid-auto-columns: 1fr; grid-auto-flow: column; margin-bottom: .9rem; }
	.modes button { min-height: 2.4rem; margin-left: -1px; padding: .25rem; border: 1px solid var(--color-border); background: var(--color-bg); color: var(--color-text); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
	.modes button:first-child { margin-left: 0; border-radius: var(--radius-xl) 0 0 var(--radius-xl); }
	.modes button:last-child { border-radius: 0 var(--radius-xl) var(--radius-xl) 0; }
	.modes [aria-pressed='true'] { border-color: var(--color-primary); background: var(--color-primary); color: var(--color-bg); }
	.lead { margin: 0 0 .4rem; font-size: var(--text-sm); }
	.beats { display: flex; flex-wrap: wrap; gap: .4rem .75rem; }
	.beats div { display: flex; gap: 3px; padding-left: 5px; border-left: 2px solid var(--color-mid); }
	.beats button { width: 2.125rem; height: 2.4rem; padding: 0; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; font-size: var(--text-sm); cursor: pointer; }
	.beats .taken { border-color: var(--color-accent); background: var(--color-accent-light); font-weight: 700; }
	.beats [aria-pressed='true'] { border-color: var(--color-accent-strong); background: var(--color-accent-strong); color: #fff; }
	.length { display: flex; align-items: center; gap: .5rem; margin: .6rem 0 .4rem; font-size: var(--text-sm); }
	.length + .lead, .syllable + .lead { margin-bottom: 1rem; }
	.length + .lead:has(+ .syllable) { margin-bottom: .4rem; }
	.syllable { display: flex; align-items: center; gap: .5rem; margin-bottom: .5rem; }
	.syllable > .btn { flex: none; }
	.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	/* L'accord flotte au-dessus de sa lettre : les paroles ne s'écartent pas pour lui. */
	.letters { flex: 1; min-width: 0; padding: .3rem .5rem; border-radius: var(--radius-md); background: var(--color-bg-subtle); font-size: var(--text-lg); line-height: 2.6; }
	.letters button { margin: 0; padding: .3rem 0; border: 0; background: none; color: var(--color-text-secondary); font: inherit; line-height: 1.2; white-space: pre; cursor: pointer; }
	.letters .after { color: var(--color-text); font-weight: 600; }
	.letters b { position: relative; display: inline-block; width: 0; height: 1.3rem; box-shadow: 0 0 0 1px var(--color-accent-strong); vertical-align: middle; }
	.letters i { position: absolute; bottom: 100%; left: -1px; padding: 0 .3rem; border-radius: var(--radius-sm); background: var(--color-accent-strong); color: #fff; font-size: var(--text-xs); font-style: normal; line-height: 1.35; white-space: nowrap; }
	.top { display: flex; gap: 1rem; }
	.naming { flex: 1; min-width: 0; }
	.naming label { display: block; margin-bottom: .25rem; font-size: var(--text-sm); font-weight: 600; }
	.naming input { box-sizing: border-box; width: 100%; font-size: var(--text-lg); font-weight: 700; }
	.shown { display: grid; flex: none; width: 6.5rem; height: 6rem; place-items: center; color: var(--color-text-secondary); font-size: var(--text-xs); text-align: center; }
	.chips { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .75rem; }
	.chip { min-width: 2.75rem; min-height: 2.125rem; padding: .2rem .7rem; border: 1px solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-bg); color: var(--color-text); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
	.chip[aria-pressed='true'] { border-color: var(--color-primary); background: var(--color-primary); color: var(--color-bg); }
	details { margin-top: .9rem; border-top: 1px solid var(--color-border-light); }
	summary { min-height: 2.125rem; padding-block: .6rem; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
	.classics { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: .75rem; }
	.classics button { display: grid; justify-items: center; gap: .15rem; padding: .4rem; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; cursor: pointer; }
	.classics .chosen { border-color: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-accent); }
	.classics small { font-size: var(--text-2xs); }
	.drawing { display: block; width: 4.4rem; height: 4.2rem; }
	/* Au doigt, un survol collant laisserait un choix teinté. */
	@media (hover: hover) { .classics button:hover, .chip:not([aria-pressed='true']):hover { background: var(--color-bg-subtle); } }
	/* Assez haut pour ses deux rangées : le manche, dessous, ne bouge pas sous le doigt. */
	.heard { box-sizing: border-box; min-height: 5.6rem; margin: 0 0 .75rem; padding: .6rem .75rem; border-radius: var(--radius-card); background: var(--color-bg-subtle); }
	.heard p { margin: 0; color: inherit; font-size: var(--text-sm); }
	.heard.odd { background: var(--color-warning-bg); color: var(--color-warning-text); }
	.heard .chips { margin-top: .4rem; }
	.heard .chip { color: var(--color-text); }
	fieldset { display: grid; gap: .1rem; margin: .9rem 0 0; padding: .75rem 0 0; border: 0; border-top: 1px solid var(--color-border-light); }
	legend { float: left; padding: 0; font-size: var(--text-sm); font-weight: 600; }
	fieldset label { display: flex; clear: both; align-items: flex-start; gap: .5rem; padding-block: .4rem; font-size: var(--text-sm); cursor: pointer; }
	fieldset small { display: block; color: var(--color-text-secondary); font-size: var(--text-xs); }
	details > .btn-link { margin-top: .6rem; font-size: var(--text-sm); }
	.listen { margin-right: auto; }
	@media (max-width: 480px) { .listen span { display: none; } }
</style>
