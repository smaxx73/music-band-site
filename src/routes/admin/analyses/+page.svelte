<script lang="ts">
	import type { PageData } from './$types'
	import type { SubmitFunction } from '@sveltejs/kit'
	import { onMount } from 'svelte'
	import { enhance } from '$app/forms'
	import { invalidate } from '$app/navigation'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { createSubmitConfirm, type ConfirmRequest } from '$lib/confirm-submit.svelte'
	import { remainingSeconds, roughDuration, type SweepKind } from '$lib/analysis-sweeps'
	import { formatDateTime } from '$lib/date'

	let { data }: { data: PageData } = $props()

	const ABOUT: Record<SweepKind, { title: string; what: string; unit: [string, string]; keeps: string }> = {
		chords: {
			title: 'Accords', what: 'Les accords entendus dans chaque prise.', unit: ['prise', 'prises'],
			keeps: 'Les feuilles, les accords décidés et les analyses gardées par les groupes ne changent pas.'
		},
		tempo: {
			title: 'Tempo', what: 'Le tempo mesuré de chaque prise.', unit: ['morceau', 'morceaux'],
			keeps: 'Le tempo écrit dans la fiche des morceaux ne change pas.'
		},
		completeness: {
			title: 'Complétude', what: 'Prise complète, partielle ou passage travaillé.', unit: ['morceau', 'morceaux'],
			keeps: 'Les étiquettes choisies à la main ne changent pas.'
		}
	}
	const plural = (n: number, [one, many]: [string, string]) => `${n} ${n > 1 ? many : one}`

	const asked = $derived([
		data.asked.imports && plural(data.asked.imports, ['découpe', 'découpes']),
		data.asked.grids && plural(data.asked.grids, ['analyse de prise', 'analyses de prises']),
		data.asked.stems && plural(data.asked.stems, ['séparation en pistes', 'séparations en pistes'])
	].filter(Boolean).join(', '))

	const question = createSubmitConfirm()
	let busy = $state<SweepKind | null>(null)
	let failure = $state<string | null>(null)

	function send(kind: SweepKind, ask?: ConfirmRequest): SubmitFunction {
		return ({ formElement, cancel }) => {
			if (ask && question.intercept(formElement, cancel, ask)) return
			busy = kind
			failure = null
			return async ({ result }) => {
				if (result.type === 'failure') failure = String(result.data?.error ?? 'Erreur.')
				else if (result.type !== 'success') failure = 'La demande n’a pas abouti. Recharge la page.'
				await invalidate('admin:analyses')
				busy = null
			}
		}
	}

	function startRequest({ kind, takes, sweep }: PageData['analyses'][number]): ConfirmRequest {
		const last = sweep?.state === 'done' && sweep.spent_s ? ` La dernière a demandé ${roughDuration(sweep.spent_s)}.` : ''
		return {
			level: 'info', title: `Tout relire : ${ABOUT[kind].title.toLowerCase()} ?`, confirmLabel: 'Tout relire',
			message: `${plural(takes, ['prise', 'prises'])}, tous groupes confondus, en priorité basse.${last} ${ABOUT[kind].keeps}`
		}
	}

	onMount(() => {
		const timer = setInterval(() => { if (!document.hidden) void invalidate('admin:analyses') }, 5000)
		return () => clearInterval(timer)
	})
</script>

<svelte:head>
	<title>Analyses des prises — Admin</title>
</svelte:head>

<main class="page page-narrow">
	<nav class="breadcrumb">
		<a href="/">Tableau de bord</a> /
		<a href="/admin">Administration</a> /
		<span>Analyses des prises</span>
	</nav>

	<h1>Analyses des prises</h1>
	<p class="form-hint intro">
		Chaque nouvelle prise est analysée d’elle-même. Tout relire ne sert qu’après un changement du calcul.
		Une relecture continue si tu quittes cette page, et reprend après un redémarrage du serveur.
	</p>

	{#if failure}<p class="message-error" role="alert">{failure}</p>{/if}

	<div class="list">
		{#each data.analyses as item (item.kind)}
			{@const { kind, read, takes, sweep, active } = item}
			{@const about = ABOUT[kind]}
			{@const running = sweep?.state === 'running' && active}
			{@const left = sweep && remainingSeconds(sweep)}
			<section aria-labelledby="titre-{kind}">
				<div class="head">
					<div>
						<h2 id="titre-{kind}">{about.title}</h2>
						<p>{about.what}</p>
					</div>
					<div class="actions">
						{#if !sweep || sweep.state === 'done'}
							<form method="POST" action="?/start" use:enhance={send(kind, startRequest(item))}>
								<input type="hidden" name="kind" value={kind} />
								<button class="btn btn-secondary btn-sm" disabled={busy !== null || !takes}>Tout relire</button>
							</form>
						{:else if running}
							<form method="POST" action="?/pause" use:enhance={send(kind)}>
								<input type="hidden" name="kind" value={kind} />
								<button class="btn btn-secondary btn-sm" disabled={busy !== null}>Pause</button>
							</form>
						{:else}
							{#if sweep.state === 'paused'}
								<form method="POST" action="?/drop" use:enhance={send(kind)}>
									<input type="hidden" name="kind" value={kind} />
									<button class="btn btn-ghost btn-sm" disabled={busy !== null}>Abandonner</button>
								</form>
							{/if}
							<form method="POST" action="?/resume" use:enhance={send(kind)}>
								<input type="hidden" name="kind" value={kind} />
								<button class="btn btn-primary btn-sm" disabled={busy !== null}>Reprendre</button>
							</form>
						{/if}
					</div>
				</div>

				{#if sweep && sweep.state !== 'done'}
					<progress max={sweep.total} value={sweep.done} aria-label="Relecture : {about.title}"></progress>
					<p class="state">
						<strong>{running ? 'Relecture en cours' : sweep.state === 'paused' ? 'En pause' : 'Interrompue'}</strong> ·
						{sweep.done} sur {plural(sweep.total, about.unit)}{#if running && left}&nbsp;· {roughDuration(left)}{/if}
					</p>
					{#if sweep.error}<p class="message-error">{sweep.error}</p>{/if}
				{:else}
					<p class="state">
						{#if !takes}Aucune prise à analyser.
						{:else if read >= takes}Toutes les prises sont analysées ({takes}).
						{:else}{read} sur {plural(takes, ['prise analysée', 'prises analysées'])}, les autres suivent d’elles-mêmes.{/if}
						{#if sweep?.finished_at}Dernière relecture : {formatDateTime(sweep.finished_at)}.{/if}
					</p>
				{/if}
				{#if sweep?.failed}
					<p class="state">Fichier illisible ou calcul en échec : {plural(sweep.failed, about.unit)}. Leurs résultats d’avant sont gardés.</p>
				{/if}
			</section>
		{/each}
	</div>

	<p class="form-hint asked">
		{#if asked}Demandé par les membres en ce moment : {asked}. Les relectures ne les font pas attendre.
		{:else}Aucune demande de membre en cours. Une relecture ne les fait pas attendre : elles passent entre deux prises.{/if}
	</p>
</main>

<ConfirmDialog
	open={question.pending !== null}
	level={question.pending?.level}
	title={question.pending?.title ?? ''}
	message={question.pending?.message ?? ''}
	confirmLabel={question.pending?.confirmLabel}
	onConfirm={() => question.confirm()}
	onCancel={() => question.dismiss()}
/>

<style>
	h1 { font-size: var(--text-xl); margin: 0 0 var(--space-2); }
	.intro { margin: 0 0 1.25rem; }
	.list { display: grid; gap: var(--space-3); }

	section {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
	}
	.head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
	.head > div:first-child { min-width: 0; }
	h2 { margin: 0; font-size: var(--text-base); }
	.head p, .state { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.state strong { color: var(--color-text); }
	.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }
	progress { width: 100%; accent-color: var(--color-accent); }
	.asked { margin-top: 1.25rem; }
</style>
