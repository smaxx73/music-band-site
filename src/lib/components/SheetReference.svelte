<!--
	La feuille de répétition face à la grille de référence du morceau : les endroits où elles diffèrent, et de quoi
	reprendre la référence, un à la fois. Les paroles ne bougent pas. Rien ne se reprend d'office.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation'
	import { setBars } from '$lib/chord-correction'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import type { MeasuredSheet } from '$lib/measured-sheet'
	import type { SheetLoss } from '$lib/practice'
	import { showChord } from '$lib/recording-grid'
	import { rewriteSheet, saveSheet, type SheetText } from '$lib/sheet-edit'
	import type { SheetGapPlace, SheetGaps } from '$lib/sheet-reference'
	import { lossMessage } from '$lib/sheet-versions'

	let { songId, saved, sheet, gaps, ontakes }: {
		songId: number
		/** La feuille enregistrée, dont `sheet` est la lecture. */
		saved: { id: number; revision: number }
		sheet: MeasuredSheet
		gaps: SheetGaps
		/** Aller à « Ce qu'on joue », où la référence se décide. Absent : trop peu de prises. */
		ontakes?: () => void
	} = $props()

	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`
	const ready = $derived(gaps.places.filter((place) => place.wanted))
	/** Assez pour s'y retrouver ; une feuille très différente se reprend dans l'atelier. */
	const LISTED = 4
	const say = (bars: (string | null)[][]) => bars.slice(0, LISTED).map((bar) => bar.map(showChord).join(' ')).join(' | ') + (bars.length > LISTED ? ' | …' : '')
	function placeOf({ kind, section, first, last, count }: SheetGapPlace): string {
		if (kind === 'missing') {
			const where = first === 0 ? 'au début' : first === null ? 'à la fin' : `avant la mesure ${first}${section ? ` (${section})` : ''}`
			return `${plural(count, 'mesure')} de plus dans les accords décidés, ${where}`
		}
		return `${section ? `${section}, ` : ''}${count > 1 ? `mesures ${first} à ${last}` : `mesure ${first}`}`
	}

	let busy = $state(false)
	let trouble = $state<string | null>(null)
	let question = $state<{ message: string; answer: (sure: boolean) => void } | null>(null)
	let done = $state<{ said: string; before: SheetText; revision: number } | null>(null)
	async function sure(loss: SheetLoss) {
		const answer = await new Promise<boolean>((answer) => { question = { message: lossMessage(loss), answer } })
		question = null
		return answer
	}

	async function run(work: () => Promise<void>) {
		if (busy) return
		busy = true
		trouble = null
		try {
			await work()
			await invalidateAll()
		} catch (error) {
			trouble = error instanceof Error ? error.message : 'Le serveur ne répond pas.'
		} finally { busy = false }
	}
	const take = (places: SheetGapPlace[], said: string) => run(async () => {
		done = null
		const wanted = new Map(places.flatMap((place) => [...(place.wanted ?? [])]))
		const written = await rewriteSheet(saved, songId, (sources) => setBars(sources, sheet, wanted), sure)
		if (written === 'stale') trouble = 'Quelqu’un vient de modifier la feuille : la voici à jour. Vérifie les écarts, puis recommence.'
		else if (written !== 'given-up') done = { said, ...written }
	})
	const undo = () => run(async () => {
		const written = await saveSheet(saved.id, songId, done!.before, done!.revision)
		if (written === 'stale') trouble = 'Quelqu’un a modifié la feuille depuis. L’ancienne reste dans ses versions précédentes.'
		done = null
	})
</script>

<section class="link" aria-label="La feuille et les accords décidés">
	{#if gaps.unlike}
		<p>La feuille et les accords décidés se ressemblent trop peu pour être comparés mesure à mesure.</p>
	{:else if !gaps.places.length}
		<p><Icon name="check" size="0.9rem" /> La feuille suit les accords décidés.</p>
	{:else}
		<div class="head">
			<p><strong>La feuille diffère des accords décidés à {plural(gaps.places.length, 'endroit')}.</strong> Reprendre change ses accords, pas ses paroles. Les mesures sont numérotées comme dans la feuille.</p>
			{#if ready.length > 1}<button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={() => take(ready, `${ready.length} endroits repris`)}>{ready.length === gaps.places.length ? 'Tout reprendre' : `Reprendre les ${ready.length} possibles`}</button>{/if}
		</div>
		{#if gaps.shift}<p class="quiet">La feuille est écrite {plural(Math.abs(gaps.shift), 'demi-ton')} plus {gaps.shift > 0 ? 'haut' : 'bas'} que les accords décidés : ils sont donnés ici dans le ton de la feuille.</p>{/if}
		<ul>
			{#each gaps.places as place (`${place.kind}${place.first}`)}
				<li>
					<div class="what">
						<span class="where">{placeOf(place)}{#if place.passages > 1}<span class="quiet">&nbsp;· {place.passages} passages, écrits une fois</span>{/if}</span>
						{#if place.kind === 'chords'}<span class="chords"><span>Feuille <b>{say(place.sheet)}</b></span> <span>Décidé <b>{say(place.reference)}</b></span></span>
						{:else if place.kind === 'extra'}<span class="chords"><span>Feuille <b>{say(place.sheet)}</b></span> <span>absente{place.count > 1 ? 's' : ''} des accords décidés</span></span>
						{:else}<span class="chords"><b>{say(place.reference)}</b></span>{/if}
						{#if place.uneven}<span class="quiet">Ce passage n’a pas toujours les mêmes accords : il faut l’écrire en toutes lettres dans l’atelier.</span>{/if}
					</div>
					{#if place.wanted}<button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={() => take([place], `${placeOf(place)} : repris`)} aria-label="Reprendre les accords décidés, {placeOf(place)}">Reprendre</button>
					{:else}<a class="btn btn-ghost btn-sm" href="/songs/{songId}/partition?modifier">Ouvrir l’atelier</a>{/if}
				</li>
			{/each}
		</ul>
		{#if ontakes}<p class="quiet">C’est la feuille qui a raison ? Les accords décidés se changent dans <button type="button" class="btn-link" onclick={ontakes}>« Ce qu’on joue »</button>, prises à l’appui.</p>{/if}
	{/if}
	{#if trouble}<p class="message-error" role="alert">{trouble}</p>{/if}
	{#if done}<p class="done" role="status">{done.said}, pour tout le groupe. <button type="button" class="btn-link" disabled={busy} onclick={undo}>Défaire</button></p>{/if}
</section>

<ConfirmDialog
	open={!!question} title="Reprendre quand même ?" message={question ? `${question.message} La feuille actuelle restera dans les versions précédentes.` : ''}
	confirmLabel="Reprendre quand même" onConfirm={() => question?.answer(true)} onCancel={() => question?.answer(false)}
/>

<style>
	.link { display: grid; gap: var(--space-2); margin-bottom: var(--space-3); padding: var(--space-3); border: 1px solid var(--color-border-light); border-radius: var(--radius-card); font-size: var(--text-sm); }
	p { margin: 0; }
	.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); }
	.head p { flex: 1 1 16rem; }
	ul { margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding-block: var(--space-2); border-top: 1px solid var(--color-border-light); }
	li > :last-child { flex: none; }
	.what { display: grid; gap: .15rem; min-width: 0; }
	.where { font-weight: 600; }
	.chords { display: flex; flex-wrap: wrap; gap: .1rem var(--space-4); color: var(--color-text-secondary); }
	.chords b { color: var(--color-text); }
	.quiet { color: var(--color-text-secondary); font-weight: 400; }
</style>
