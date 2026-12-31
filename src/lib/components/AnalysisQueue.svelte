<script lang="ts">
	// Lancements d'analyses en cours, prévus et finis, et ce que les membres ont demandé : /admin/analyses, où tout
	// se règle, et /group/analyses, où l'on n'arrête que les siens.
	import type { SubmitFunction } from '@sveltejs/kit'
	import { enhance } from '$app/forms'
	import { invalidate } from '$app/navigation'
	import { ANALYSIS_LABELS, PRIORITIES, remainingSeconds, roughDuration, type AnalysisKind, type Batch } from '$lib/analyses'
	import { formatModifiedAt } from '$lib/date'

	let { batches, asked, full = false, group = null }: {
		batches: Batch[]
		asked: { takes: { kind: AnalysisKind; name: string; requested_by: string | null; running: boolean }[]; imports: number }
		/** Tous les réglages : admin global. */
		full?: boolean
		/** Le groupe de la page : inutile de le répéter à chaque ligne. */
		group?: string | null
	} = $props()

	const waiting = $derived(batches.filter((batch) => batch.state !== 'done'))
	const finished = $derived(batches.filter((batch) => batch.state === 'done'))
	const quiet = $derived(!waiting.length && !asked.takes.length && !asked.imports)
	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`
	const short = (name: string) => (group && name.endsWith(` · ${group}`) ? name.slice(0, -group.length - 3) : name)
	const labelOf = (batch: Batch) => short(batch.label)

	let busy = $state(false)
	let failure = $state<string | null>(null)
	const act: SubmitFunction = () => {
		busy = true
		failure = null
		return async ({ result }) => {
			if (result.type === 'failure') failure = String(result.data?.error ?? 'Erreur.')
			else if (result.type !== 'success') failure = 'La demande n’a pas abouti. Recharge la page.'
			await invalidate('analyses')
			busy = false
		}
	}

	function stateOf(batch: Batch): string {
		if (batch.state === 'scheduled') return `Prévu ${formatModifiedAt(batch.run_at)}`
		if (batch.state === 'paused') return 'En pause'
		return batch.current ? 'En cours' : 'En attente'
	}
</script>

{#snippet button(action: string, batch: Batch, label: string, look = 'btn-secondary')}
	<form method="POST" action="?/{action}" use:enhance={act}>
		<input type="hidden" name="id" value={batch.id} />
		<button class="btn {look} btn-sm" disabled={busy}>{label}</button>
	</form>
{/snippet}

{#if failure}<p class="message-error" role="alert">{failure}</p>{/if}
{#if quiet}<p class="empty">Rien ne tourne en ce moment.</p>{/if}
<ul class="batches">
	{#each waiting as batch (batch.id)}
		{@const left = batch.state === 'running' && batch.current ? remainingSeconds(batch) : null}
		<li>
			<div class="what">
				<strong>{ANALYSIS_LABELS[batch.kind]}</strong>
				<span>{labelOf(batch)}</span>
			</div>
			<p class="state">
				<b class:on={!!batch.current}>{stateOf(batch)}</b>
				{#if batch.state === 'scheduled'}· {plural(batch.total, 'prise')} à ce jour
				{:else}· {batch.done} sur {plural(batch.total, 'prise')}{#if left}&nbsp;· encore {roughDuration(left)}{/if}{/if}
				{#if batch.redo}· tout refaire{/if}
				{#if batch.failed}· {batch.failed} sans résultat{/if}
				{#if batch.current && batch.total > 1}<br />{batch.current}{/if}
			</p>
			{#if batch.state !== 'scheduled'}
				<progress max={batch.total || 1} value={batch.done} aria-label="{ANALYSIS_LABELS[batch.kind]}, {labelOf(batch)}"></progress>
			{/if}
			{#if batch.error}<p class="message-error">{full ? batch.error : 'Plusieurs échecs de suite. Arrête ce lancement et recommence ; si cela se répète, préviens l’équipe de BandStash.'}</p>{/if}
			<div class="actions">
				{#if full}
				<form method="POST" action="?/priority" use:enhance={act}>
					<input type="hidden" name="id" value={batch.id} />
					<label>Priorité
						<select class="form-input" name="priority" value={String(batch.priority)} disabled={busy} onchange={(e) => e.currentTarget.form?.requestSubmit()}>
							{#each PRIORITIES as priority (priority.value)}<option value={String(priority.value)}>{priority.label}</option>{/each}
						</select>
					</label>
				</form>
				{/if}
				{#if !full}
					{#if batch.mine}{@render button('drop', batch, batch.state === 'scheduled' ? 'Annuler' : 'Arrêter', 'btn-secondary')}
					{:else}<span class="by">Lancé par {batch.requested_by ?? 'un ancien membre'}</span>{/if}
				{:else if batch.state === 'scheduled'}
					{@render button('now', batch, 'Lancer maintenant')}
					{@render button('drop', batch, 'Annuler', 'btn-ghost')}
				{:else}
					{#if batch.state === 'running'}{@render button('pause', batch, 'Pause')}{:else}{@render button('resume', batch, 'Reprendre', 'btn-primary')}{/if}
					{@render button('drop', batch, 'Arrêter', 'btn-ghost')}
				{/if}
			</div>
		</li>
	{/each}
</ul>

{#if asked.takes.length || asked.imports}
	<h3>Demandé par les membres</h3>
	<ul class="asked">
		{#each asked.takes as one (one.kind + one.name)}
			<li><strong>{ANALYSIS_LABELS[one.kind]}</strong> {short(one.name)} · {one.running ? 'en cours' : 'en attente'}{#if one.requested_by}, par {one.requested_by}{/if}</li>
		{/each}
		{#if asked.imports}<li>{plural(asked.imports, 'enregistrement à découper', 'enregistrements à découper')}</li>{/if}
	</ul>
{/if}

{#if finished.length}
	<details>
		<summary>Derniers lancements terminés</summary>
		<ul class="asked">
			{#each finished as batch (batch.id)}
				<li>
					<strong>{ANALYSIS_LABELS[batch.kind]}</strong> {labelOf(batch)} · {plural(batch.total, 'prise')}{#if batch.failed}, {batch.failed} sans résultat{/if},
					fini {formatModifiedAt(batch.finished_at)}
				</li>
			{/each}
		</ul>
	</details>
{/if}

<style>
	h3 { margin: var(--space-4) 0 var(--space-2); font-size: var(--text-sm); }
	.batches, .asked { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
	.batches li { display: grid; gap: var(--space-2); padding: var(--space-3) var(--space-4); border: 1px solid var(--color-border-light); border-radius: var(--radius-card); }
	.what { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); }
	.what span { color: var(--color-text-secondary); overflow-wrap: anywhere; }
	.state { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.state b { color: var(--color-text); }
	.state b.on { color: var(--color-accent-dark); }
	progress { width: 100%; accent-color: var(--color-accent); }
	.actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
	.actions label { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-xs); color: var(--color-text-secondary); }
	.actions select { width: auto; min-height: 34px; padding-block: 0.2rem; font-size: var(--text-sm); }
	.asked { gap: var(--space-1); font-size: var(--text-sm); color: var(--color-text-secondary); }
	.asked strong { color: var(--color-text); }
	details { margin-top: var(--space-4); font-size: var(--text-sm); }
	summary { cursor: pointer; margin-bottom: var(--space-2); }
	.by { font-size: var(--text-xs); color: var(--color-text-muted); }
</style>
