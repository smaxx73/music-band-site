<script lang="ts" module>
	export type CreatedDate = { date: string; personal: boolean; label: string }
</script>

<script lang="ts">
	import { goto } from '$app/navigation'
	import { untrack } from 'svelte'
	import DateFields from './DateFields.svelte'
	import MembersInput from './MembersInput.svelte'
	import { activityLabel } from '$lib/activity'
	import { localDateOnly } from '$lib/date'
	import { emptyDraft, newDateBody, type DateFormOptions, type DateType } from '$lib/date-draft'
	import { sessionTypeLabel } from '$lib/types'
	import { createSession } from '$lib/upload-client'

	// Le seul formulaire qui crée une date : en fenêtre depuis la liste, dans le panneau du
	// jour depuis le calendrier.
	let { date, start = '', type, options, modal = false, oncreated, oncancel }: {
		/** Date et type de départ. */
		date: string
		/** Heure de début, quand on est parti d'un créneau. */
		start?: string
		type: DateType
		options: DateFormOptions
		/** Dans une `Modal`, dont le corps défile et le pied reste. */
		modal?: boolean
		oncreated: (created: CreatedDate) => void | Promise<void>
		oncancel: () => void
	} = $props()

	const today = localDateOnly()
	let draft = $state(untrack(() => ({ ...emptyDraft(date, type), start })))
	let saving = $state(false)
	let error = $state('')

	const personal = $derived(draft.type === 'indisponibilite')
	const sameDay = $derived(personal ? [] : options.planned.filter((a) => a.date === draft.date))

	/** La date est déjà posée : on ouvre sa session plutôt que d'en créer une seconde. */
	async function usePlanned(eventId: number) {
		saving = true
		error = ''
		try {
			await goto(`/sessions/${await createSession({ link_event_id: eventId })}`)
		} catch (err) {
			error = err instanceof Error ? err.message : 'Activité indisponible.'
		} finally {
			saving = false
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault()
		if (saving) return
		saving = true
		error = ''
		try {
			const res = await fetch('/api/agenda', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(newDateBody(draft, today))
			})
			if (!res.ok) {
				const body = await res.json().catch(() => ({}))
				error = body.error ?? body.message ?? 'La date n’a pas été ajoutée.'
				return
			}
			await oncreated({ date: draft.date, personal, label: (!personal && draft.title.trim()) || sessionTypeLabel(draft.type) })
		} catch {
			error = 'Erreur réseau.'
		} finally {
			saving = false
		}
	}
</script>

<form onsubmit={submit}>
	<div class="body" class:modal-body={modal}>
		{#if error}<p class="message-error" role="alert">{error}</p>{/if}
		{#each sameDay as item (item.event_id)}
			<button class="btn btn-secondary planned" type="button" disabled={saving} onclick={() => usePlanned(item.event_id)}>
				Utiliser l’activité prévue · {activityLabel(item)}
			</button>
		{/each}
		<DateFields bind:draft {options} showProgram={draft.date >= today} disabled={saving} />
		{#if !personal && draft.date && draft.date <= today}
			<MembersInput bind:participants={draft.participants} suggestions={options.members} disabled={saving} />
		{/if}
	</div>
	<div class="actions" class:modal-footer={modal}>
		<button type="button" class="btn btn-ghost" onclick={oncancel} disabled={saving}>Annuler</button>
		<button type="submit" class="btn btn-primary" disabled={saving}>{saving ? 'Ajout…' : 'Ajouter'}</button>
	</div>
</form>

<style>
	.body { display: flex; flex-direction: column; gap: 0.65rem; }
	.planned { white-space: normal; }
	.actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
	.actions:not(.modal-footer) { margin-top: 0.75rem; }
</style>
