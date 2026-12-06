<script lang="ts">
	import { invalidateAll } from '$app/navigation'
	import Icon from '$lib/components/Icon.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import { formatDateTime } from '$lib/date'
	import { canDeleteGroupContent, formatBytes, type RoleBearer } from '$lib/types'

	// Partitions et grilles en PDF jointes à un morceau (page du morceau). Tout membre en
	// dépose ; retirer revient à celui qui l'a déposé et aux admins du groupe.
	type Attachment = {
		id: number
		file_name: string
		size_bytes: number
		uploaded_by_user_id: number | null
		uploaded_by: string | null
		created_at: string | Date
	}

	let {
		songId,
		attachments,
		user,
		groupId
	}: {
		songId: number
		attachments: Attachment[]
		user: RoleBearer | null | undefined
		groupId: number | null | undefined
	} = $props()

	let fileInput = $state<HTMLInputElement | null>(null)
	let busy = $state(false)
	let error = $state<string | null>(null)
	let pendingDelete = $state<Attachment | null>(null)
	let deleting = $state(false)

	function fileUrl(a: Attachment, download = false) {
		return `/api/songs/${songId}/attachments/${a.id}${download ? '?download' : ''}`
	}

	async function upload(event: Event) {
		const input = event.currentTarget as HTMLInputElement
		const files = Array.from(input.files ?? [])
		input.value = ''
		if (files.length === 0) return

		busy = true
		error = null
		try {
			const body = new FormData()
			for (const file of files) body.append('file', file)
			const res = await fetch(`/api/songs/${songId}/attachments`, { method: 'POST', body })
			if (!res.ok) {
				error = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Erreur ${res.status}.`
				return
			}
			await invalidateAll()
		} catch {
			error = 'Erreur réseau.'
		} finally {
			busy = false
		}
	}

	async function confirmDelete() {
		if (!pendingDelete) return
		deleting = true
		error = null
		try {
			const res = await fetch(fileUrl(pendingDelete), { method: 'DELETE' })
			if (!res.ok) {
				error = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Erreur ${res.status}.`
				return
			}
			await invalidateAll()
		} catch {
			error = 'Erreur réseau.'
		} finally {
			deleting = false
			pendingDelete = null
		}
	}
</script>

<section class="attachments" aria-labelledby="attachments-title">
	<div class="attachments-head">
		<h2 id="attachments-title">Partitions <span class="count">{attachments.length || ''}</span></h2>
		<button type="button" class="btn btn-secondary btn-sm" onclick={() => fileInput?.click()} disabled={busy}>
			<Icon name="plus" /> {busy ? 'Envoi…' : 'Ajouter un PDF'}
		</button>
		<input
			bind:this={fileInput}
			class="file-input"
			type="file"
			accept="application/pdf,.pdf"
			multiple
			onchange={upload}
		/>
	</div>

	{#if error}
		<p class="message-error" role="alert">{error}</p>
	{/if}

	{#if attachments.length === 0}
		<p class="empty">Aucune partition. Dépose ici les PDF du morceau (partition, grille, tablature), 20 Mo au plus chacun.</p>
	{:else}
		<ul class="attachment-list">
			{#each attachments as a (a.id)}
				<li class="attachment">
					<a class="attachment-name" href={fileUrl(a)} target="_blank" rel="noopener" title={a.file_name}>
						<Icon name="sheet" />
						<span class="name">{a.file_name}</span>
					</a>
					<span class="attachment-meta">
						{formatBytes(a.size_bytes)}{a.uploaded_by ? ` · ${a.uploaded_by}` : ''} · {formatDateTime(a.created_at)}
					</span>
					<span class="attachment-actions">
						<a class="btn btn-ghost btn-icon btn-sm" href={fileUrl(a, true)} title="Télécharger" aria-label="Télécharger {a.file_name}">
							<Icon name="download" />
						</a>
						{#if canDeleteGroupContent(user, groupId, a.uploaded_by_user_id)}
							<button
								type="button"
								class="btn btn-ghost btn-icon btn-sm"
								title="Retirer"
								aria-label="Retirer {a.file_name}"
								onclick={() => (pendingDelete = a)}
							>
								<Icon name="trash" />
							</button>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<ConfirmDialog
	open={pendingDelete !== null}
	level="danger"
	title="Retirer ce fichier ?"
	message={pendingDelete ? `« ${pendingDelete.file_name} » sera retiré du morceau pour tout le groupe. Cette action est irréversible.` : ''}
	confirmLabel="Retirer le fichier"
	busy={deleting}
	onConfirm={confirmDelete}
	onCancel={() => (pendingDelete = null)}
/>

<style>
	.attachments { margin-bottom: 1.5rem; }

	.attachments-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 0.5rem;
	}

	h2 {
		margin: 0;
		font-size: var(--text-base);
		font-weight: 600;
	}
	.count { color: var(--color-text-muted); font-weight: 400; }

	.file-input { display: none; }

	.empty {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--color-text-muted);
	}

	.attachment-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-sm);
	}

	.attachment {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
		padding: 0.4rem 0.6rem;
	}
	.attachment + .attachment { border-top: 1px solid var(--color-border-light); }

	.attachment-name {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		flex: 1 1 12rem;
		font-weight: 600;
		color: var(--color-text);
		text-decoration: none;
	}
	.attachment-name:hover .name { text-decoration: underline; }
	.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	.attachment-meta {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	.attachment-actions { display: flex; gap: 0.25rem; margin-left: auto; }

	.message-error { margin: 0 0 0.5rem; }
</style>
