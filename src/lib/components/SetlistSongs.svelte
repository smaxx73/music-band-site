<script lang="ts">
	import { formatTimecode } from '$lib/youtube'
	import type { SetlistItemView } from '$lib/types'
	import Icon from '$lib/components/Icon.svelte'
	import SongCover from '$lib/components/SongCover.svelte'

	// Un programme en cours d'écriture : l'ordre et les retraits, au glisser-déposer ou aux
	// flèches. Sert à une setlist et au programme de travail d'une date ; en lecture, une
	// setlist passe par SetlistProgram.
	let {
		items,
		error = null,
		busy = false,
		removeLabel = 'de la setlist',
		showDuration = true,
		onReorder = () => {},
		onRemove = () => {}
	}: {
		items: Omit<SetlistItemView, 'setlist_id' | 'position'>[]
		/** Complète « Retirer … ». */
		removeLabel?: string
		showDuration?: boolean
		error?: string | null
		busy?: boolean
		onReorder?: (fromIndex: number, toIndex: number) => void
		onRemove?: (itemId: number, index: number) => void
	} = $props()

	let draggedIdx = $state<number | null>(null)
	let dropTargetIdx = $state<number | null>(null)

	function onDragStart(event: DragEvent, idx: number) {
		draggedIdx = idx
		event.dataTransfer?.setData('text/plain', String(idx))
	}

	function onDragOver(event: DragEvent, idx: number) {
		event.preventDefault()
		dropTargetIdx = idx
	}

	function onDragEnd() {
		draggedIdx = null
		dropTargetIdx = null
	}

	function onDrop(event: DragEvent, toIdx: number) {
		event.preventDefault()
		if (draggedIdx === null || draggedIdx === toIdx) {
			onDragEnd()
			return
		}
		onReorder(draggedIdx, toIdx)
		onDragEnd()
	}
</script>

{#if error}
	<p class="message-error" style="margin-bottom: 0.75rem;">{error}</p>
{/if}

<ol class="setlist">
	{#each items as item, i (item.id)}
		<li
			class="item"
			class:drag-over={dropTargetIdx === i && draggedIdx !== i}
			draggable={!busy}
			ondragstart={(event) => onDragStart(event, i)}
			ondragover={(event) => onDragOver(event, i)}
			ondragleave={() => (dropTargetIdx = null)}
			ondragend={onDragEnd}
			ondrop={(event) => onDrop(event, i)}
		>
			<span class="drag-handle" aria-hidden="true"><Icon name="grip" size="1rem" /></span>
			<span class="pos">{i + 1}</span>
			<SongCover songId={item.song_id ?? item.id} title={item.song_title} size={36} coverVersion={item.cover_version ?? null} />
			<span class="info">
				<span class="title">{item.song_title}</span>
				{#if item.song_composer || item.song_key}
					<span class="meta">{[item.song_composer, item.song_key].filter(Boolean).join(' · ')}</span>
				{/if}
			</span>
			{#if showDuration && item.reference_duration_s !== null}
				<span class="duration">{formatTimecode(item.reference_duration_s)}</span>
			{/if}
			<!-- Les flèches ne doublent pas le glisser-déposer, elles le remplacent au doigt :
			     le drag HTML5 ne fonctionne pas sur écran tactile, et une setlist se réordonne
			     surtout depuis un téléphone, en répétition. -->
			<button
				type="button" class="tool" disabled={busy || i === 0}
				title="Monter" aria-label="Monter {item.song_title}" onclick={() => onReorder(i, i - 1)}
			><Icon name="arrow-up" size="0.95rem" /></button>
			<button
				type="button" class="tool" disabled={busy || i === items.length - 1}
				title="Descendre" aria-label="Descendre {item.song_title}" onclick={() => onReorder(i, i + 1)}
			><Icon name="arrow-down" size="0.95rem" /></button>
			<button
				type="button" class="tool remove" disabled={busy}
				title="Retirer {removeLabel}" aria-label="Retirer {item.song_title} {removeLabel}" onclick={() => onRemove(item.id, i)}
			><Icon name="close" size="0.95rem" /></button>
		</li>
	{/each}
</ol>

<style>
	.setlist { list-style: none; padding: 0; margin: 0; }
	.item {
		display: flex; align-items: center; gap: .25rem; min-height: 52px; padding: .3rem 0;
		border-bottom: 1px solid var(--color-border-light); border-top: 2px solid transparent;
	}
	/* Le morceau se posera au-dessus de cette ligne. */
	.item.drag-over { border-top-color: var(--color-accent); }
	.drag-handle { display: grid; color: var(--color-text-muted); cursor: grab; }
	.drag-handle:active { cursor: grabbing; }
	.pos { width: 1.6rem; flex-shrink: 0; text-align: center; font-weight: 600; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
	.info { flex: 1; min-width: 0; display: flex; flex-direction: column; margin-left: .45rem; overflow-wrap: anywhere; }
	.title { font-weight: 600; }
	.meta { font-size: var(--text-xs); color: var(--color-text-muted); }
	.duration { flex-shrink: 0; font-size: var(--text-sm); color: var(--color-text-secondary); font-variant-numeric: tabular-nums; }
	.tool {
		display: grid; place-items: center; width: 40px; height: 44px; flex-shrink: 0; padding: 0; border: 0;
		border-radius: var(--radius-lg); background: none; color: var(--color-text-secondary); cursor: pointer;
	}
	.tool:hover:not(:disabled) { background: var(--color-bg-muted); color: var(--color-text); }
	.tool:disabled { opacity: .3; cursor: default; }
	.tool.remove:hover:not(:disabled) { color: var(--color-error); background: var(--color-danger-bg); }
	@media (max-width: 640px) {
		/* La place va au titre : la durée se lit une fois le programme enregistré. */
		.drag-handle, .duration { display: none; }
		.tool { width: 36px; }
	}
</style>
