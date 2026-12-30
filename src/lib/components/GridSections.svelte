<!-- Les sections à valider : écouter, nommer, déplacer le début, confirmer seule ou avec ses reprises. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import {
		confirmParts, dropPart, movePart, partSpans, partTint, PART_LABEL_MAX, PART_NAMES, partTitles, twins, type GridV1
	} from '$lib/recording-grid'
	import { formatTimecode } from '$lib/youtube'

	let { grid, time, addable = true, onchange, onlisten }: {
		grid: GridV1
		time: number
		/** Là où la grille se corrige aussi mesure par mesure. */
		addable?: boolean
		onchange: (next: GridV1) => void
		onlisten: (seconds: number) => void
	} = $props()

	const OTHER = '…'
	const spans = $derived(partSpans(grid))
	const titles = $derived(partTitles(grid))
	const left = $derived(grid.parts.filter((part) => part.review === 'suggested'))
	const now = $derived(Math.round(time * 1000))
	/** Section dont on écrit un nom hors de la liste. */
	let writing = $state<string | null>(null)

	function rename(id: string, label: string) {
		if (label === OTHER) { writing = id; return }
		writing = null
		if (label.trim()) onchange(confirmParts(grid, [id], label))
	}
	function withTwins(id: string) {
		const part = grid.parts.find((p) => p.id === id)
		if (part) onchange(confirmParts(grid, [id, ...twins(grid, id).map((p) => p.id)], part.label))
	}
</script>

<div class="sections">
	<div class="head">
		{#if left.length}
			<strong>{left.length} section{left.length > 1 ? 's' : ''} à valider</strong>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(confirmParts(grid, left.map((part) => part.id)))}><Icon name="check" size="0.8rem" /> Tout est juste</button>
		{:else}
			<strong>{spans.length ? 'Toutes les sections sont validées' : 'Aucune section'}</strong>
		{/if}
		<p>Écoute le début de chacune, corrige son nom ou sa place, puis valide.{addable ? ' Pour en ajouter une, passe par « Mesures ».' : ''}</p>
	</div>
	<ul>
		{#each spans as part (part.id)}
			{@const suggested = part.review === 'suggested'}
			{@const others = twins(grid, part.id)}
			<li class={partTint(part.label)} class:suggested aria-current={now >= part.start_ms && now < part.end_ms ? 'true' : undefined}>
				<button type="button" class="btn btn-ghost btn-sm" aria-label={`Écouter ${titles.get(part.id)}`} onclick={() => onlisten(part.start_ms / 1000)}>
					<Icon name="play" size="0.8rem" /> {formatTimecode(part.start_ms / 1000)}
				</button>
				{#if writing === part.id}
					<!-- svelte-ignore a11y_autofocus -->
					<input class="form-input name" autofocus maxlength={PART_LABEL_MAX} aria-label="Nom de la section" placeholder={part.label}
						onchange={(e) => rename(part.id, e.currentTarget.value)} onblur={() => (writing = null)} />
				{:else}
					<select class="form-input name" aria-label={`Nom de la section à ${formatTimecode(part.start_ms / 1000)}`} value={part.label}
						onchange={(e) => rename(part.id, e.currentTarget.value)}>
						{#if !PART_NAMES.includes(part.label)}<option value={part.label}>{part.label}</option>{/if}
						{#each PART_NAMES as option (option)}<option value={option}>{option}</option>{/each}
						<option value={OTHER}>Autre nom…</option>
					</select>
				{/if}
				<span class="move" role="group" aria-label="Début de la section">
					<button type="button" class="btn btn-ghost btn-icon btn-sm" aria-label="Commencer une mesure plus tôt" title="Commencer une mesure plus tôt" onclick={() => onchange(movePart(grid, part.id, -1))}><Icon name="chevron-left" size="0.9rem" /></button>
					<span>{part.last - part.first + 1} mes.</span>
					<button type="button" class="btn btn-ghost btn-icon btn-sm" aria-label="Commencer une mesure plus tard" title="Commencer une mesure plus tard" onclick={() => onchange(movePart(grid, part.id, 1))}><Icon name="chevron-right" size="0.9rem" /></button>
				</span>
				<span class="end">
					{#if suggested}
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => onchange(confirmParts(grid, [part.id]))}>Valider</button>
					{:else}
						<span class="done"><Icon name="check" size="0.8rem" /> Validée</span>
					{/if}
					<button type="button" class="btn btn-ghost btn-icon btn-sm" aria-label={`Retirer ${titles.get(part.id)}`} title="Retirer : ses mesures rejoignent la section d’avant" onclick={() => onchange(dropPart(grid, part.id))}><Icon name="close" size="0.8rem" /></button>
				</span>
				{#if others.length}
					<button type="button" class="btn-link twins" onclick={() => withTwins(part.id)}>
						Valider « {part.label} » ici et à {others.map((other) => formatTimecode((spans.find((span) => span.id === other.id)?.start_ms ?? 0) / 1000)).join(', ')} : {others.length > 1 ? 'passages semblables' : 'passage semblable'}
					</button>
				{/if}
			</li>
		{/each}
	</ul>
</div>

<style>
	.sections { border-top: 1px solid var(--color-border-light); font-size: var(--text-sm); }
	.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); padding: var(--space-2) var(--space-3); }
	.head p { flex: 1 1 100%; margin: 0; font-size: var(--text-xs); color: var(--color-text-secondary); }
	ul { max-height: min(24rem, 50vh); margin: 0; padding: 0; overflow-y: auto; list-style: none; scrollbar-width: thin; }
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem var(--space-2);
		padding: 0.35rem var(--space-3) 0.35rem var(--space-2);
		border-top: 1px solid var(--color-border-light);
		border-left: 4px solid var(--tint);
	}
	li.suggested { border-left-style: dashed; }
	li[aria-current] { background: var(--color-accent-light); }
	.name { width: 9.5rem; }
	.move { display: inline-flex; align-items: center; font-size: var(--text-xs); color: var(--color-text-secondary); font-variant-numeric: tabular-nums; }
	.end { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
	.done { display: inline-flex; align-items: center; gap: 0.25rem; font-size: var(--text-xs); color: var(--color-success-text); }
	.twins { flex: 1 1 100%; padding-left: 0.5rem; font-size: var(--text-xs); text-align: left; }
</style>
