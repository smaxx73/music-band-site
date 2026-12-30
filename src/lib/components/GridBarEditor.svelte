<!-- Une mesure de la grille en retouche : accords, barre, premier temps, section. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import { formatTimecode } from '$lib/youtube'
	import {
		approveChords, barPulses, MIN_BAR_MS, mergeBar, METERS, meterFrom, meterLabel, moveBarStart, needsReview,
		parseChordSymbol, partSpans, PART_LABEL_MAX, PART_NAMES, pulseOf, removeBar, setBar, setPart, setPulseChord, shiftDownbeat,
		showChord, similarPassages, splitBar, trustDownbeat, type GridV1, type Similar
	} from '$lib/recording-grid'

	let { grid, barId, time, onchange, onselect, onseek, onlisten }: {
		grid: GridV1
		barId: string
		time: number
		onchange: (next: GridV1) => void
		onselect: (id: string) => void
		onseek: (seconds: number) => void
		onlisten: (seconds: number) => void
	} = $props()

	const rank = $derived(grid.bars.findIndex((bar) => bar.id === barId))
	const bar = $derived(grid.bars[rank])
	const pulses = $derived(bar ? barPulses(bar) : 1)
	const cells = $derived(Array.from({ length: pulses }, (_, pulse) => bar?.chords.find((chord) => pulseOf(bar, chord) === pulse)))
	const doubts = $derived(bar?.chords.filter((chord) => chord.alt && chord.review === 'suggested') ?? [])
	const part = $derived(grid.parts.find((p) => p.first_bar_id === barId))
	const nextDoubt = $derived([...grid.bars.slice(rank + 1), ...grid.bars.slice(0, Math.max(rank, 0))].find(needsReview))
	const doubtCount = $derived(grid.bars.filter(needsReview).length)
	const here = $derived(Math.round(time * 1000))

	let wrong = $state<number | null>(null)
	let label = $state('')
	let length = $state(8)
	let similar = $state<Similar[] | null>(null)
	$effect(() => {
		// Une autre mesure : la saisie repart de la sienne.
		void barId
		label = part?.label ?? ''
		wrong = null
	})
	$effect(() => {
		// Les reprises trouvées sont des rangs : une mesure coupée ou retirée les fausse.
		void [barId, grid.bars.length]
		similar = null
	})

	function write(pulse: number, raw: string) {
		const symbol = raw.trim() ? parseChordSymbol(raw) : undefined
		if (raw.trim() && symbol === undefined) { wrong = pulse; return }
		wrong = null
		onchange(setPulseChord(grid, barId, pulse, symbol))
	}

	function step(by: number) {
		const next = grid.bars[rank + by]
		if (next) onselect(next.id)
	}

	function remove() {
		const next = grid.bars[rank + 1] ?? grid.bars[rank - 1]
		if (!next) return
		onchange(removeBar(grid, barId))
		onselect(next.id)
	}

	function name() {
		onchange(setPart(grid, barId, label))
		const spans = partSpans(setPart(grid, barId, label))
		const span = spans.find((s) => s.first_bar_id === barId)
		if (span && spans.indexOf(span) < spans.length - 1) length = span.last - span.first + 1
	}

	function nameSimilar(found: Similar) {
		onchange(setPart(grid, grid.bars[found.first].id, part?.label ?? label))
		similar = similar?.filter((other) => other !== found) ?? null
	}
</script>

{#if bar}
	<div class="editor">
		<div class="head">
			<button type="button" class="btn btn-ghost btn-icon" aria-label="Mesure précédente" disabled={rank === 0} onclick={() => step(-1)}><Icon name="chevron-left" /></button>
			<strong>{bar.meter ? 'Mesure' : 'Passage libre'} à {formatTimecode(bar.start_ms / 1000)}</strong>
			<button type="button" class="btn btn-ghost btn-icon" aria-label="Mesure suivante" disabled={rank === grid.bars.length - 1} onclick={() => step(1)}><Icon name="chevron-right" /></button>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => onlisten(bar.start_ms / 1000)}><Icon name="play" size="0.8rem" /> Écouter</button>
			{#if nextDoubt}
				<button type="button" class="btn-link next" onclick={() => { onselect(nextDoubt.id); onseek(nextDoubt.start_ms / 1000) }}>Suivante à vérifier ({doubtCount})</button>
			{/if}
		</div>

		<div class="line">
			<span class="what">Accords</span>
			<div class="pulses">
				{#each cells as chord, pulse (`${barId}-${pulse}`)}
					<label>
						<span>{pulses > 1 ? `Temps ${pulse + 1}` : 'Accord'}</span>
						<input class="form-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="16"
							aria-invalid={wrong === pulse} placeholder={pulse ? '·' : '?'} value={chord ? (chord.symbol ?? '') : ''}
							onchange={(e) => write(pulse, e.currentTarget.value)} />
					</label>
				{/each}
			</div>
		</div>
		{#if wrong !== null}
			<p class="message-error">Accord illisible. Écris-le comme F#m, Bb7, C/E ou Fa#m ; N quand rien ne joue.</p>
		{/if}
		{#each doubts as chord (chord.offset_ms)}
			<p class="doubt">
				{showChord(chord.symbol)} ou {showChord(chord.alt ?? null)} ? {chord.symbol?.endsWith('°') ? 'Accord diminué ou mineur : la quinte se vérifie à l’oreille.' : 'Les deux analyses ne s’accordent pas.'}
				<button type="button" class="btn-link" onclick={() => onchange(setPulseChord(grid, barId, pulseOf(bar, chord), chord.alt))}>Prendre {showChord(chord.alt ?? null)}</button>
			</p>
		{/each}
		<div class="line">
			<span class="what"></span>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(approveChords(grid, barId))}><Icon name="check" size="0.8rem" /> Accords justes</button>
		</div>

		{#if bar.meter}
			<div class="line">
				<span class="what">Premier temps{#if bar.timing === 'uncertain'}{' '}<em>à vérifier</em>{/if}</span>
				<div class="buttons" role="group" aria-label="Le vrai premier temps est">
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(trustDownbeat(grid, barId))}>Bien placé</button>
					{#each { length: pulses - 1 } as _, i (i)}
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(trustDownbeat(shiftDownbeat(grid, barId, i + 1), barId))}>Sur le temps {i + 2}</button>
					{/each}
				</div>
				<p class="hint">Vaut pour les mesures qui suivent, jusqu’à la prochaine placée à la main.</p>
			</div>
		{/if}

		<details>
			<summary>Barre et découpage</summary>
			<div class="line">
				<span class="what">Début</span>
				<div class="buttons">
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(moveBarStart(grid, barId, bar.start_ms - 50))}>−0,05 s</button>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(moveBarStart(grid, barId, bar.start_ms + 50))}>+0,05 s</button>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(moveBarStart(grid, barId, here))}
						disabled={Math.abs(here - bar.start_ms) > bar.end_ms - bar.start_ms}>À la position du lecteur</button>
				</div>
			</div>
			<div class="line">
				<span class="what">Mesure</span>
				<div class="buttons">
					<select class="form-input meter" aria-label="Signature de cette mesure" value={bar.meter ? meterLabel(bar.meter) : ''}
						onchange={(e) => onchange(setBar(grid, barId, { meter: meterFrom(e.currentTarget.value), timing: e.currentTarget.value ? 'confirmed' : 'free' }))}>
						<option value="">Libre</option>
						{#if bar.meter && !METERS.some((m) => m.label === meterLabel(bar.meter!))}<option value={meterLabel(bar.meter)}>{meterLabel(bar.meter)}</option>{/if}
						{#each METERS as meter (meter.label)}<option value={meter.label}>{meter.label}</option>{/each}
					</select>
					<button type="button" class="btn btn-secondary btn-sm" disabled={bar.end_ms - bar.start_ms < MIN_BAR_MS * 2} onclick={() => onchange(splitBar(grid, barId, here))}>Couper en deux</button>
					<button type="button" class="btn btn-secondary btn-sm" disabled={rank === grid.bars.length - 1} onclick={() => onchange(mergeBar(grid, barId))}>Réunir à la suivante</button>
					<button type="button" class="btn btn-secondary btn-sm" disabled={grid.bars.length < 2} onclick={remove}>Retirer</button>
				</div>
				<p class="hint">« Couper » tombe à la position du lecteur si elle est dans la mesure, au milieu sinon.</p>
			</div>
		</details>

		<form class="line" onsubmit={(e) => { e.preventDefault(); name() }}>
			<label class="what" for="part-name">Section</label>
			<div class="buttons">
				<input id="part-name" class="form-input part-name" list="part-names" maxlength={PART_LABEL_MAX} bind:value={label} placeholder="Commence ici…" />
				<datalist id="part-names">{#each PART_NAMES as option (option)}<option value={option}></option>{/each}</datalist>
				<button class="btn btn-secondary btn-sm" disabled={!label.trim() || label.trim() === part?.label}>{part ? 'Renommer' : 'Nommer'}</button>
				{#if part}
					<button type="button" class="btn-link btn-link-muted" onclick={() => { onchange(setPart(grid, barId, null)); label = ''; similar = null }}>Retirer le nom</button>
				{/if}
			</div>
		</form>
		{#if part}
			<div class="line">
				<span class="what">Reprises</span>
				<div class="buttons">
					<label class="length">sur <input class="form-input" type="number" min="2" max="64" bind:value={length} /> mesures</label>
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => (similar = similarPassages(grid, rank, Math.min(grid.bars.length - 1, rank + Math.max(2, length || 2) - 1)))}>
						<Icon name="search" size="0.8rem" /> Chercher où ça revient
					</button>
				</div>
				{#if similar}
					{#if similar.length}
						<ul>
							{#each similar as found (found.first)}
								<li>
									<button type="button" class="btn-link" onclick={() => onseek(grid.bars[found.first].start_ms / 1000)}>{formatTimecode(grid.bars[found.first].start_ms / 1000)}</button>
									<span>{Math.round(found.score * 100)} % des accords</span>
									<button type="button" class="btn-link" onclick={() => nameSimilar(found)}>Nommer « {part.label} »</button>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="hint">Rien d’assez ressemblant.</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.editor {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-top: 1px solid var(--color-border-light);
		font-size: var(--text-sm);
	}
	.head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
	.next { margin-left: auto; }
	.line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
	.what { flex: 0 0 6.5rem; font-size: var(--text-xs); font-weight: 600; color: var(--color-text-secondary); }
	.what em { font-style: normal; color: var(--color-accent-dark); }
	.pulses { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 5rem); gap: 4px; flex: 1; min-width: 0; }
	.pulses label { display: grid; gap: 2px; min-width: 0; font-size: var(--text-2xs); color: var(--color-text-secondary); }
	.pulses input { width: 100%; min-width: 0; padding-inline: 0.35rem; font-weight: 600; }
	.pulses input[aria-invalid='true'] { border-color: var(--color-error); }
	.buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
	.meter { width: auto; }
	.part-name { width: 11rem; }
	.length { display: inline-flex; align-items: center; gap: 0.35rem; }
	.length input { width: 4rem; }
	.hint, .doubt { flex: 1 1 100%; margin: 0; font-size: var(--text-xs); color: var(--color-text-secondary); }
	.message-error { margin: 0; }
	details { display: grid; }
	details .line { margin-top: var(--space-2); }
	summary { min-height: 34px; line-height: 34px; cursor: pointer; font-size: var(--text-xs); font-weight: 600; color: var(--color-text-secondary); }
	ul { flex: 1 1 100%; margin: 0; padding: 0; list-style: none; display: grid; gap: 0.4rem; }
	li { display: flex; flex-wrap: wrap; gap: var(--space-2); }
	li span { color: var(--color-text-secondary); }
	@media (max-width: 640px) {
		.what { flex-basis: 100%; }
		.what:empty { display: none; }
	}
</style>
