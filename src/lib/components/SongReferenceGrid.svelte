<!-- Grille de référence d'un morceau, en lecture : elle vient d'une prise et s'y corrige. -->
<script lang="ts">
	import { invalidateAll } from '$app/navigation'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import EmptyState from '$lib/components/EmptyState.svelte'
	import GridStructure from '$lib/components/GridStructure.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import RecordingGrid from '$lib/components/RecordingGrid.svelte'
	import { formatDateOnly, formatModifiedAt } from '$lib/date'
	import { recordingHref } from '$lib/recording-origin'
	import { gridToChordPro } from '$lib/measured-sheet'
	import { showChord } from '$lib/recording-grid'
	import type { SongReference } from '$lib/recording-grid-state'
	import { showSongGrid } from '$lib/song-grid'

	let { songId, reference, canRemove, take }: {
		songId: number
		reference: SongReference | null
		canRemove: boolean
		/** La prise d'où partir quand il n'y a pas de référence. */
		take: { id: number; take: number } | null
	} = $props()

	const grid = $derived(reference ? showSongGrid(reference.grid) : null)
	const measures = $derived(grid?.bars.filter((bar) => bar.meter).length ?? 0)
	/** Choisis dans la feuille, un endroit à la fois : le reste n'est que recopié d'elle. */
	const open = $derived(reference?.grid.bars.filter((bar) => bar.open).length ?? 0)

	let copied = $state<'done' | 'manual' | null>(null)
	const chordPro = $derived(copied === 'manual' && grid ? gridToChordPro(grid) : '')
	async function copy() {
		if (!grid) return
		try {
			await navigator.clipboard.writeText(gridToChordPro(grid))
			copied = 'done'
			setTimeout(() => { if (copied === 'done') copied = null }, 4000)
		} catch { copied = 'manual' }
	}

	let removing = $state(false)
	let busy = $state(false)
	let error = $state<string | null>(null)
	async function remove() {
		busy = true
		error = null
		const response = await fetch(`/api/songs/${songId}/grid`, { method: 'DELETE' }).catch(() => null)
		if (response?.ok) await invalidateAll()
		else error = (await response?.json().catch(() => null))?.error ?? 'Le serveur ne répond pas.'
		busy = false
		removing = false
	}
</script>

{#if error}<p class="message-error" role="alert">{error}</p>{/if}
{#if reference && grid}
	<div class="head">
		<p>
			{#if open}
				Choisis dans la feuille pour {measures - open} mesure{measures - open > 1 ? 's' : ''}, le dernier {formatModifiedAt(reference.validated_at).toLowerCase()}{reference.validated_by ? ` par ${reference.validated_by}` : ''}. Le reste est recopié de la feuille.
			{:else}
				Validés {formatModifiedAt(reference.validated_at).toLowerCase()}{reference.validated_by ? ` par ${reference.validated_by}` : ''}{#if reference.recording}, d’après la
					<a href={recordingHref(reference.recording.id, 'song')}>prise {reference.recording.take} du {formatDateOnly(reference.recording.session_date, { day: 'numeric', month: 'long', year: 'numeric' })}</a>{:else if reference.grid.takes}, d’après {reference.grid.takes} prises{/if}.
			{/if}
			{measures} mesures{grid.key.symbol ? `, tonalité ${showChord(grid.key.symbol)}` : ''}.
		</p>
		<div class="actions">
			<button type="button" class="btn btn-secondary btn-sm" onclick={copy}><Icon name="sheet" size="0.8rem" /> Copier pour la feuille de répétition</button>
			{#if canRemove}<button type="button" class="btn-link btn-link-muted" onclick={() => (removing = true)}>Retirer</button>{/if}
		</div>
	</div>
	{#if copied === 'done'}<p class="message-info" role="status">Copié : à coller dans un bloc « Paroles et accords » de la feuille de répétition.</p>{/if}
	{#if copied === 'manual'}
		<label class="manual">Copie ce texte
			<textarea class="form-input" rows="6" readonly value={chordPro} onfocus={(e) => e.currentTarget.select()}></textarea>
		</label>
	{/if}
	<div class="sheet">
		{#if grid.parts.length}<GridStructure {grid} />{/if}
		<RecordingGrid {grid} whole />
	</div>
{:else}
	<EmptyState
		icon="sheet"
		title="Accords pas encore décidés"
		text="Ouvre « Analyse de la prise » sous le lecteur d’une prise, corrige-la, puis retiens ses accords : les autres prises s’y compareront."
	>
		{#if take}<a class="btn btn-secondary" href={recordingHref(take.id, 'song')}>Ouvrir la prise {take.take}</a>{/if}
	</EmptyState>
{/if}

<ConfirmDialog
	open={removing}
	level="danger"
	title="Retirer les accords décidés ?"
	message="Les prises de ce morceau n’auront plus rien à quoi se comparer. Leurs analyses restent, et la feuille ne change pas."
	confirmLabel="Retirer ces accords"
	{busy}
	onConfirm={remove}
	onCancel={() => (removing = false)}
/>

<style>
	.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-3); font-size: var(--text-sm); }
	.head p { margin: 0; color: var(--color-text-secondary); }
	.actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
	.manual { display: grid; gap: 0.3rem; margin-bottom: var(--space-3); font-size: var(--text-sm); }
	.sheet { border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg-subtle); }
</style>
