<script lang="ts">
	import Modal from '$lib/components/Modal.svelte'
	import type { ConfirmOption } from '$lib/confirm-submit.svelte'

	/**
	 * Niveaux d'action : voir « Confirmations d'action » dans docs/conventions.md.
	 * `warning` protège un brouillon, `danger` une suppression irréversible.
	 */
	export type ConfirmationLevel = 'info' | 'warning' | 'danger'

	let {
		open = false,
		level = 'warning',
		title,
		message,
		confirmLabel = 'Confirmer',
		cancelLabel = 'Annuler',
		busy = false,
		option,
		onConfirm,
		onCancel
	}: {
		open?: boolean
		level?: ConfirmationLevel
		title: string
		message: string
		confirmLabel?: string
		cancelLabel?: string
		busy?: boolean
		/** Un choix de plus, à cocher ; rendu à `onConfirm`. Décoché à chaque ouverture. */
		option?: ConfirmOption
		onConfirm: (optionChecked: boolean) => void | Promise<void>
		onCancel: () => void
	} = $props()

	let optionInput = $state<HTMLInputElement>()

	const confirmClass = $derived(level === 'danger' ? 'btn-danger' : level === 'warning' ? 'btn-primary' : 'btn-secondary')
</script>

{#if open}
	<Modal {title} size="sm" onClose={onCancel}>
		<div class="confirm-dialog" class:danger={level === 'danger'}>
			<p>{message}</p>
			{#if option}
				<label class="option">
					<input type="checkbox" bind:this={optionInput} disabled={busy} />
					<span>
						{option.label}
						{#if option.hint}<small>{option.hint}</small>{/if}
					</span>
				</label>
			{/if}
			<div class="confirm-actions">
				<button class="btn btn-secondary" disabled={busy} onclick={onCancel}>{cancelLabel}</button>
				<button class="btn {confirmClass}" disabled={busy} onclick={() => onConfirm(optionInput?.checked ?? false)}>
					{busy ? 'En cours…' : confirmLabel}
				</button>
			</div>
		</div>
	</Modal>
{/if}

<style>
	.confirm-dialog { padding: 0.9rem 1.25rem 1.25rem; }
	.confirm-dialog p { margin: 0; color: var(--color-text-secondary); line-height: 1.5; }
	.option { display: flex; align-items: flex-start; gap: 0.6rem; margin-top: 1rem; padding: 0.75rem; border: 1px solid var(--color-border-light); border-radius: var(--radius-card); line-height: 1.4; cursor: pointer; }
	.option input { flex: none; margin-top: 0.2rem; }
	.option small { display: block; margin-top: 0.25rem; font-size: var(--text-xs); color: var(--color-text-secondary); }
	.confirm-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1.25rem; }
	@media (max-width: 640px) { .confirm-actions > * { flex: 1; } }
</style>
