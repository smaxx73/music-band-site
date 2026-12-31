<!--
	La grille d'une prise face à celle de référence du morceau : la valider comme référence, ou voir
	ce qui s'en écarte. Ne change jamais la grille d'elle-même.
-->
<script lang="ts">
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { formatModifiedAt } from '$lib/date'
	import { needsReview, type GridV1 } from '$lib/recording-grid'
	import type { GridState, SongReference } from '$lib/recording-grid-state'
	import type { Comparison } from '$lib/song-grid'

	let { recordingId, server, grid, comparison, drafting, time, comparing = $bindable(false), asking = $bindable(false), onseek, onsections, onvalidated }: {
		recordingId: number
		server: GridState
		/** La grille à l'écran : enregistrée, proposée ou en cours de correction. */
		grid: GridV1
		comparison: Comparison | null
		drafting: boolean
		time: number
		comparing?: boolean
		/** La question « en faire la référence ? » est posée, d'ici ou du menu de la grille. */
		asking?: boolean
		onseek: (seconds: number) => void
		/** Reprendre les sections de la référence, à valider ensuite. */
		onsections: () => void
		onvalidated: (reference: SongReference) => void
	} = $props()

	const reference = $derived(server.reference)
	const own = $derived(reference?.recording?.id === recordingId)
	const isReference = $derived(own && !drafting && !!server.grid && reference?.revision === server.revision)
	const unnamed = $derived(server.grid?.parts.filter((part) => part.review === 'suggested').length ?? 0)
	const doubts = $derived(server.grid?.bars.filter(needsReview).length ?? 0)
	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`

	const counts = $derived.by(() => {
		if (!comparison) return null
		const kinds = [...comparison.bars.values()].map((diff) => diff.kind)
		return {
			changed: kinds.filter((kind) => kind === 'changed').length,
			extra: kinds.filter((kind) => kind === 'extra').length,
			missing: comparison.missing.reduce((sum, gap) => sum + gap.bars.length, 0)
		}
	})
	const summary = $derived(counts ? [
		counts.changed && plural(counts.changed, 'mesure différente', 'mesures différentes'),
		counts.extra && `${counts.extra} en plus`,
		counts.missing && plural(counts.missing, 'absente')
	].filter(Boolean).join(' · ') : '')
	// Sous la moitié, l'alignement lui-même ne veut plus dire grand-chose.
	const unlike = $derived(!!comparison && comparison.match < .5)

	/** Là où commence chaque écart, des mesures voisines n'en faisant qu'un. */
	const gaps = $derived.by(() => {
		if (!comparison) return []
		const holes = new Set(comparison.missing.map((gap) => gap.before))
		const differs = (id: string | undefined) => ['changed', 'extra'].includes(comparison.bars.get(id ?? '')?.kind ?? '')
		return grid.bars.filter((bar, i) => holes.has(bar.id) || (differs(bar.id) && !differs(grid.bars[i - 1]?.id))).map((bar) => bar.start_ms / 1000)
	})
	function go(step: 1 | -1) {
		const target = step > 0 ? gaps.find((at) => at > time + .05) ?? gaps[0] : gaps.findLast((at) => at < time - 1) ?? gaps.at(-1)
		if (target !== undefined) onseek(target)
	}
	const downbeatBar = $derived.by(() => {
		if (!comparison?.downbeat) return 0
		const at = grid.bars.findIndex((bar) => bar.id === comparison.downbeat!.id)
		return grid.bars.slice(0, at + 1).filter((bar) => bar.meter).length
	})

	let busy = $state(false)
	let error = $state<string | null>(null)
	async function validate() {
		busy = true
		error = null
		const response = await fetch(`/api/songs/${server.song_id}/grid`, {
			method: 'POST', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ recording_id: recordingId, revision: server.revision })
		}).catch(() => null)
		const data = await response?.json().catch(() => null)
		busy = false
		asking = false
		if (response?.ok) { comparing = false; onvalidated(data) }
		else error = data?.error ?? 'Le serveur ne répond pas.'
	}
</script>

{#if reference || (server.grid && !drafting)}
	<div class="reference">
		{#if isReference}
			<p><span class="star" aria-hidden="true">★</span> Ce sont les <strong>accords décidés</strong> du morceau, validés{reference?.validated_by ? ` par ${reference.validated_by}` : ''} {formatModifiedAt(reference!.validated_at).toLowerCase()}.
				<a href="/songs/{server.song_id}#grille">Les voir sur le morceau</a></p>
		{:else if reference}
			<p>
				<strong>Accords décidés{reference.recording ? (own ? ' (cette prise)' : ` (prise ${reference.recording.take})`) : ''}</strong> :
				{#if !comparison}pas de mesures à comparer.
				{:else if unlike}cette prise leur ressemble trop peu pour être comparée mesure à mesure.
				{:else}{Math.round(comparison.match * 100)} % de mesures semblables{summary ? ` · ${summary}` : ''}.{/if}
			</p>
			{#if comparison}
				<button type="button" class="btn btn-secondary btn-sm" aria-pressed={comparing} onclick={() => (comparing = !comparing)}>{comparing ? 'Fermer la comparaison' : 'Comparer'}</button>
			{/if}
			{#if own && server.grid && !drafting && !unnamed}
				<button type="button" class="btn-link" onclick={() => (asking = true)}>Mettre à jour les accords décidés</button>
			{/if}
		{:else if unnamed}
			<p>Une fois {unnamed > 1 ? `ses ${unnamed} sections validées` : 'sa dernière section validée'}, ses accords pourront devenir ceux du morceau.</p>
		{:else}
			<p>Le groupe n’a pas encore décidé des accords de ce morceau.</p>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => (asking = true)}><Icon name="check" size="0.8rem" /> Retenir ceux de cette prise</button>
		{/if}
		{#if error}<p class="message-error" role="alert">{error}</p>{/if}

		{#if comparing && comparison}
			<div class="details">
				{#if unlike}
					<p>La pulsation est peut-être comptée à moitié ou au double : refaire l’analyse avec un autre tempo peut suffire.</p>
				{/if}
				{#if comparison.shift}
					<p>Prise jouée {plural(Math.abs(comparison.shift), 'demi-ton')} plus {comparison.shift > 0 ? 'haut' : 'bas'} : les accords décidés sont transposés dans son ton.</p>
				{/if}
				{#if comparison.downbeat && !unlike}
					<p>À partir de la mesure {downbeatBar}, le premier temps ne tombe pas au même endroit : dans les accords décidés, il est sur le temps {comparison.downbeat.beats + 1}.</p>
				{/if}
				{#if comparison.unplayed.before || comparison.unplayed.after}
					<p>Non joué dans cette prise : {[
						comparison.unplayed.before && `${plural(comparison.unplayed.before, 'mesure')} au début`,
						comparison.unplayed.after && `${plural(comparison.unplayed.after, 'mesure')} à la fin`
					].filter(Boolean).join(', ')}.</p>
				{/if}
				<div class="tools">
					{#if gaps.length}
						<button type="button" class="btn btn-ghost btn-sm" onclick={() => go(-1)}><Icon name="chevron-left" size="0.8rem" /> Écart précédent</button>
						<button type="button" class="btn btn-ghost btn-sm" onclick={() => go(1)}>Écart suivant <Icon name="chevron-right" size="0.8rem" /></button>
					{/if}
					{#if comparison.parts.length && !unlike}
						<button type="button" class="btn-link" onclick={onsections}>Reprendre leurs sections</button>
					{/if}
				</div>
			</div>
		{/if}
	</div>
{/if}

<ConfirmDialog
	open={asking}
	level={reference ? 'warning' : 'info'}
	title={reference ? 'Remplacer les accords décidés ?' : 'Retenir les accords de cette prise ?'}
	message={[
		reference
			? `Les accords de cette prise prendront la place de ceux${reference.recording && !own ? ` tirés de la prise ${reference.recording.take}` : ' en place'}${reference.validated_by ? `, validés par ${reference.validated_by}` : ''}.`
			: 'Ils deviennent ceux du morceau, et les autres prises s’y compareront. C’est une copie : corriger l’analyse de la prise ensuite ne les changera pas.',
		doubts ? `${plural(doubts, 'mesure')} ${doubts > 1 ? 'sont encore marquées' : 'est encore marquée'} « à vérifier ».` : ''
	].filter(Boolean).join(' ')}
	confirmLabel={reference ? 'Remplacer' : 'Retenir ces accords'}
	{busy}
	onConfirm={validate}
	onCancel={() => (asking = false)}
/>

<style>
	.reference {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--color-border-light);
		font-size: var(--text-sm);
	}
	p { margin: 0; }
	.star { color: var(--color-accent-dark); }
	.details { flex: 1 1 100%; display: grid; gap: var(--space-2); color: var(--color-text-secondary); }
	.tools { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
</style>
