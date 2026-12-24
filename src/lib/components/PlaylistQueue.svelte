<script lang="ts">
	import { formatDateOnly } from '$lib/date'
	import Icon from '$lib/components/Icon.svelte'
	import SongCover from '$lib/components/SongCover.svelte'

	type PlaylistItem = {
		id: number
		position: number
		note: string | null
		recording_id: number
		take: number
		duration_s: number | null
		recording_status: string | null
		file_path: string
		song_id: number
		song_title: string
		song_composer: string | null
		cover_version: number | null
		session_id: number
		session_date: string
		session_location: string | null
	}

	let {
		items,
		currentIndex,
		error = null,
		onSelect = () => {},
		onReorder = () => {},
		onRemove = () => {}
	}: {
		items: PlaylistItem[]
		currentIndex: number
		error?: string | null
		onSelect?: (index: number) => void
		onReorder?: (fromIndex: number, toIndex: number) => void
		onRemove?: (itemId: number, index: number) => void
	} = $props()

	let draggedIdx = $state<number | null>(null)
	let dropTargetIdx = $state<number | null>(null)

	function formatTime(s: number) {
		if (!isFinite(s) || !s) return '0:00'
		const m = Math.floor(s / 60)
		return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
	}

	function formatDate(d: string | Date) {
		return formatDateOnly(d, {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		})
	}

	function onDragStart(event: DragEvent, idx: number) {
		draggedIdx = idx
		event.dataTransfer?.setData('text/plain', String(idx))
	}

	function onDragOver(event: DragEvent, idx: number) {
		event.preventDefault()
		dropTargetIdx = idx
	}

	function onDragLeave() {
		dropTargetIdx = null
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

<ul class="items-list">
	{#each items as item, i (item.id)}
		<li
			class="item"
			class:active={i === currentIndex}
			class:drag-over={dropTargetIdx === i && draggedIdx !== i}
			draggable={true}
			ondragstart={(event) => onDragStart(event, i)}
			ondragover={(event) => onDragOver(event, i)}
			ondragleave={onDragLeave}
			ondragend={onDragEnd}
			ondrop={(event) => onDrop(event, i)}
		>
			<span class="drag-handle" aria-hidden="true"><Icon name="grip" size="1rem" /></span>
			<button class="item-body" onclick={() => onSelect(i)} title="Écouter">
				<span class="item-pos">{i + 1}</span>
				<SongCover songId={item.song_id} title={item.song_title} size={40} coverVersion={item.cover_version} />
				<span class="item-info">
					<span class="item-title">{item.song_title}</span>
					<span class="item-meta">
						Prise {item.take} · {formatDate(item.session_date)}
						{#if item.session_location} · {item.session_location}{/if}
						{#if item.duration_s} · {formatTime(item.duration_s)}{/if}
					</span>
					{#if item.note}<span class="item-note">{item.note}</span>{/if}
				</span>
			</button>
			<!-- Au doigt, le glisser-déposer du navigateur n'existe pas : les flèches le remplacent. -->
			<button
				class="tool" disabled={i === 0} title="Monter" aria-label="Monter {item.song_title}, prise {item.take}"
				onclick={() => onReorder(i, i - 1)}
			><Icon name="arrow-up" size="0.95rem" /></button>
			<button
				class="tool" disabled={i === items.length - 1} title="Descendre" aria-label="Descendre {item.song_title}, prise {item.take}"
				onclick={() => onReorder(i, i + 1)}
			><Icon name="arrow-down" size="0.95rem" /></button>
			<button
				class="tool remove"
				onclick={() => onRemove(item.id, i)}
				title="Retirer de la playlist"
				aria-label="Retirer {item.song_title}, prise {item.take}, de la playlist"
			><Icon name="close" size="0.95rem" /></button>
		</li>
	{/each}
</ul>

<style>
	.items-list { list-style: none; padding: 0; margin: 0; }

	.item {
		display: flex; align-items: center; gap: .25rem; padding: .45rem .3rem;
		border-bottom: 1px solid var(--color-border-light); border-top: 2px solid transparent; transition: background var(--motion-fast);
	}
	/* Même « en cours » que les pistes en lecture (TrackRow). */
	.item.active { background: color-mix(in srgb, var(--color-accent-light) 55%, var(--color-bg)); }
	.item.active .item-title { color: var(--color-accent-dark); }
	/* La prise se posera au-dessus de cette ligne. */
	.item.drag-over { border-top-color: var(--color-accent); }

	.drag-handle { display: grid; color: var(--color-text-muted); cursor: grab; }
	.drag-handle:active { cursor: grabbing; }

	.item-body {
		flex: 1; min-width: 0; display: flex; align-items: center; gap: .7rem; padding: 0;
		border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
	}
	.item-pos { width: 1.6rem; flex-shrink: 0; text-align: right; font-weight: 600; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
	.item-info { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
	.item-title { font-weight: 600; }
	.item-meta, .item-note { font-size: var(--text-xs); color: var(--color-text-muted); }
	.item-note { font-style: italic; }

	.tool {
		display: grid; place-items: center; width: 40px; height: 44px; flex-shrink: 0; padding: 0; border: 0;
		border-radius: var(--radius-lg); background: none; color: var(--color-text-secondary); cursor: pointer;
	}
	.tool:hover:not(:disabled) { background: var(--color-bg-muted); color: var(--color-text); }
	.tool:disabled { opacity: .3; cursor: default; }
	.tool.remove:hover { color: var(--color-error); background: var(--color-danger-bg); }

	@media (max-width: 640px) {
		.drag-handle, .item-pos { display: none; }
		.tool { width: 36px; }
	}
</style>
