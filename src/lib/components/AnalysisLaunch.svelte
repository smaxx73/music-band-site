<script lang="ts">
	// « Analyser » de /admin/analyses : quoi, sur quelles prises, quand, et avant ou après le reste.
	import { untrack } from 'svelte'
	import { enhance } from '$app/forms'
	import Modal from '$lib/components/Modal.svelte'
	import {
		addTallies, ANALYSIS_HINTS, ANALYSIS_KINDS, ANALYSIS_LABELS, GROUP_STEMS_LIMIT, nextNight, PRIORITIES, roughDuration, USUAL_PACE,
		type AnalysisKind, type Level, type Tallies
	} from '$lib/analyses'

	let { selection, level, rows, kinds: offered, limited, pace, onLaunched, onClose }: {
		/** « 3 morceaux » */
		selection: string
		level: Level
		rows: { id: number; tallies: Tallies }[]
		kinds: readonly AnalysisKind[]
		/** Admin d'un groupe : ce qui manque, en priorité basse, maintenant ou cette nuit. */
		limited: boolean
		pace: Partial<Record<AnalysisKind, number>>
		onLaunched: (count: number) => void
		onClose: () => void
	} = $props()

	const tallies = $derived(Object.fromEntries(ANALYSIS_KINDS.map((kind) => [kind, addTallies(rows.map((row) => row.tallies), kind)])) as Tallies)
	// Ce qui manque est coché, sauf les pistes : des heures de calcul et des Go ne partent pas d'office.
	let kinds = $state<AnalysisKind[]>(untrack(() => offered.filter((kind) => kind !== 'stems' && tallies[kind].missing > 0)))
	let redo = $state<'0' | '1'>('0')
	let when = $state<'now' | 'night' | 'date'>('now')
	let date = $state('')
	let priority = $state('0')
	let sending = $state(false)
	let error = $state<string | null>(null)

	const countOf = (kind: AnalysisKind) => {
		const count = tallies[kind].missing + (redo === '1' ? tallies[kind].done : 0)
		return limited && kind === 'stems' ? Math.min(count, GROUP_STEMS_LIMIT) : count
	}
	const total = $derived(kinds.reduce((sum, kind) => sum + countOf(kind), 0))
	const seconds = $derived(kinds.reduce((sum, kind) => sum + countOf(kind) * (pace[kind] ?? USUAL_PACE[kind]), 0))
	const runAt = $derived.by(() => {
		if (when === 'now') return ''
		const at = when === 'night' ? nextNight() : new Date(date)
		return Number.isNaN(at.getTime()) ? '' : at.toISOString()
	})
	const blocked = $derived(!kinds.length ? 'Choisis au moins une analyse.' : when === 'date' && !runAt ? 'Choisis la date et l’heure.' : when === 'now' && !total ? 'Rien à faire dans cette sélection.' : null)
</script>

<Modal title="Analyser {selection}" {onClose}>
	<form method="POST" action="?/launch" use:enhance={() => {
		sending = true
		error = null
		return async ({ result }) => {
			sending = false
			if (result.type === 'success') onLaunched(Number(result.data?.launched ?? 1))
			else error = result.type === 'failure' ? String(result.data?.error ?? 'Erreur.') : 'La demande n’a pas abouti. Recharge la page.'
		}
	}}>
		<input type="hidden" name="level" value={level} />
		<input type="hidden" name="ids" value={rows.map((row) => row.id).join(',')} />
		<input type="hidden" name="run_at" value={runAt} />

		<div class="modal-body">
			<fieldset>
				<legend>Analyses</legend>
				{#each offered as kind (kind)}
					<label>
						<input type="checkbox" name="kind" value={kind} bind:group={kinds} />
						<span>{ANALYSIS_LABELS[kind]} <em>{tallies[kind].missing ? `${tallies[kind].missing} à faire` : 'rien ne manque'}</em><small>{ANALYSIS_HINTS[kind]}{limited && kind === 'stems' ? ` ${GROUP_STEMS_LIMIT} prises à la fois, les plus récentes d’abord.` : ''}</small></span>
					</label>
				{/each}
			</fieldset>

			{#if limited}<input type="hidden" name="priority" value="0" />{:else}
			<fieldset>
				<legend>Prises</legend>
				<div class="row">
					<label><input type="radio" name="redo" value="0" bind:group={redo} />Ce qui manque</label>
					<label><input type="radio" name="redo" value="1" bind:group={redo} />Tout refaire</label>
				</div>
				<small>{redo === '1' ? 'Ce que les groupes ont corrigé ou décidé ne change pas.' : 'Et ce qui vient d’un ancien calcul.'}</small>
			</fieldset>
			{/if}

			<fieldset>
				<legend>Quand</legend>
				<div class="row">
					<label><input type="radio" value="now" bind:group={when} />Maintenant</label>
					<label><input type="radio" value="night" bind:group={when} />Cette nuit à 2 h</label>
					{#if !limited}<label><input type="radio" value="date" bind:group={when} />À une date</label>{/if}
				</div>
				{#if when === 'date'}<input class="form-input" type="datetime-local" aria-label="Date et heure" bind:value={date} />{/if}
			</fieldset>

			{#if !limited}
			<fieldset>
				<legend>Priorité</legend>
				<div class="row">
					{#each PRIORITIES as choice (choice.value)}
						<label><input type="radio" name="priority" value={String(choice.value)} bind:group={priority} />{choice.label}</label>
					{/each}
				</div>
				<small>{PRIORITIES[Number(priority)].hint}</small>
			</fieldset>
			{/if}

			<p class="sum" role="status">
				{#if blocked}{blocked}{:else if total}{total} {total > 1 ? 'calculs' : 'calcul'}, {roughDuration(seconds)}. {limited ? 'Le serveur est partagé : cela peut attendre derrière d’autres calculs. Tu peux quitter la page.' : 'Ce que demandent les membres passe toujours entre deux prises.'}{:else}Rien à faire pour l’instant : la sélection sera relue à l’heure dite.{/if}
			</p>
			{#if error}<p class="message-error" role="alert">{error}</p>{/if}
		</div>
		<div class="modal-footer">
			<button type="button" class="btn btn-secondary" onclick={onClose}>Annuler</button>
			<button class="btn btn-primary" disabled={sending || !!blocked}>{when === 'now' ? 'Lancer' : 'Programmer'}</button>
		</div>
	</form>
</Modal>

<style>
	.modal-body { display: grid; gap: var(--space-3); }
	.row { display: flex; flex-wrap: wrap; gap: 0 var(--space-4); }
	fieldset { display: grid; margin: 0; padding: 0; border: 0; min-width: 0; }
	legend { margin-bottom: var(--space-1); padding: 0; font-size: var(--text-sm); font-weight: 700; }
	label { display: flex; align-items: baseline; gap: var(--space-2); padding: 0.3rem 0; font-size: var(--text-sm); cursor: pointer; }
	label input { flex-shrink: 0; }
	em { font-style: normal; color: var(--color-text-secondary); }
	em::before { content: '· '; }
	small { display: block; font-size: var(--text-xs); color: var(--color-text-muted); }
	.sum { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
</style>
