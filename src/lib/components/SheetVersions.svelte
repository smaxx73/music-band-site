<!-- Les versions qu'une feuille de répétition a remplacées : la plus récente d'abord, à relire. -->
<script lang="ts">
	import { onMount } from 'svelte'
	import Modal from '$lib/components/Modal.svelte'
	import { formatModifiedAt } from '$lib/date'

	type Version = { revision: number; updated_at: string; updated_by: string | null }

	let { documentId, onRead, onClose }: {
		documentId: number
		onRead: (revision: number) => void
		onClose: () => void
	} = $props()

	let versions = $state.raw<Version[] | null>(null)
	let error = $state<string | null>(null)
	onMount(async () => {
		try {
			const response = await fetch(`/api/score-documents/${documentId}/revisions`)
			const body = await response.json()
			if (!response.ok) throw new Error(body.error)
			versions = body.versions
		} catch { error = 'Les versions n’ont pas pu se charger.' }
	})
</script>

<Modal title="Versions précédentes" size="sm" {onClose}>
	<div class="modal-body">
		{#if error}<p class="message-error" role="alert">{error}</p>
		{:else if !versions}<p class="loading" role="status"><span class="spinner" aria-hidden="true"></span> Chargement…</p>
		{:else if !versions.length}<p>Cette feuille n’a pas encore été modifiée.</p>
		{:else}
			<ul>
				{#each versions as version (version.revision)}
					<li>
						<!-- La version 0 vient de la migration 079. -->
						<span>{#if version.revision === 0}Paroles et accords de l’ancienne fiche{:else}{formatModifiedAt(version.updated_at)}{version.updated_by ? ` par ${version.updated_by}` : ''}{/if}</span>
						<button type="button" class="btn btn-secondary btn-sm" onclick={() => onRead(version.revision)}>Relire</button>
					</li>
				{/each}
			</ul>
			<p>Relire ne change rien pour le groupe. Tu choisis ensuite de rétablir la version, ou non.</p>
		{/if}
	</div>
</Modal>

<style>
	ul { display: grid; gap: .5rem; margin: 0 0 1rem; padding: 0; list-style: none; }
	li { display: flex; align-items: center; justify-content: space-between; gap: .75rem; font-size: var(--text-sm); }
	p { margin: 0; color: var(--color-text-secondary); font-size: var(--text-sm); }
</style>
