<script lang="ts">
	import { addPresent, type GroupParticipant, type Participant } from '$lib/participants'
	import { ATTENDANCE_LABELS, type AttendanceMember } from '$lib/attendance'

	let { participants = $bindable([]), suggestions, responses = [], disabled = false }: {
		participants: Participant[]
		suggestions: GroupParticipant[]
		responses?: AttendanceMember[]
		disabled?: boolean
	} = $props()

	let draft = $state('')
	const expected = $derived(suggestions.filter(m => responses.some(r => r.user_id === m.user_id && r.response === 'present')))
	const extras = $derived(participants.filter(p => !suggestions.some(m => m.user_id === p.user_id)))
	const status = (id: number) => participants.find(p => p.user_id === id)?.attended

	function mark(member: GroupParticipant, value: string) {
		const rest = participants.filter(p => p.user_id !== member.user_id)
		participants = value === '' ? rest : [...rest, {
			user_id: member.user_id, name: member.name, attended: value === 'yes'
		}]
	}

	function addGuest() {
		const names = draft.split(',').map(s => s.trim()).filter(Boolean)
		for (const name of names) {
			if (!participants.some(p => p.user_id === null && p.name.toLowerCase() === name.toLowerCase())) {
				participants = [...participants, { user_id: null, name, attended: true }]
			}
		}
		draft = ''
	}
</script>

<fieldset {disabled}>
	<legend>Présences réelles</legend>
	<div class="actions">
		{#if expected.length}
			<button type="button" class="btn btn-ghost btn-sm" onclick={() => (participants = addPresent(participants, expected))}>
				Reprendre les réponses positives ({expected.length})
			</button>
		{/if}
		{#if suggestions.length > 1}
			<button type="button" class="btn btn-ghost btn-sm" onclick={() => (participants = addPresent(participants, suggestions))}>
				Compléter avec le groupe
			</button>
		{/if}
	</div>
	{#each suggestions as member (member.user_id)}
		{@const response = responses.find(r => r.user_id === member.user_id)?.response}
		{@const label = suggestions.some(m => m.user_id !== member.user_id && m.name === member.name)
			? member.name + ' (@' + member.nickname + ')' : member.name}
		<label class="row">
			<span>{label}
				{#if response}<small>Réponse · {ATTENDANCE_LABELS[response]}</small>{/if}
				{#if status(member.user_id) === null}<small>À confirmer</small>{/if}
			</span>
			<select class="form-input" value={status(member.user_id) == null ? '' : status(member.user_id) ? 'yes' : 'no'}
				onchange={(e) => mark(member, e.currentTarget.value)}>
				<option value="">Non renseigné</option>
				<option value="yes">Présent</option>
				<option value="no">Absent</option>
			</select>
		</label>
	{/each}
	{#each extras as person}
		<div class="row">
			<span>{person.name}<small>{person.user_id === null ? 'Invité' : 'Ancien membre'} · {person.attended === null ? 'À confirmer' : person.attended ? 'Présent' : 'Absent'}</small></span>
			<div class="actions">
				{#if person.attended === null}
					<button type="button" class="btn btn-ghost btn-sm" onclick={() => (participants = participants.map(p => p === person ? { ...p, attended: true } : p))}>Présent</button>
				{/if}
				<button type="button" class="btn btn-ghost btn-sm" aria-label="Retirer {person.name}" onclick={() => (participants = participants.filter(p => p !== person))}>Retirer</button>
			</div>
		</div>
	{/each}
	<div class="guest">
		<input class="form-input" type="text" placeholder="Nom d’un invité" aria-label="Nom d’un invité" maxlength="200"
			bind:value={draft} onblur={addGuest} onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addGuest() }
			}} />
		<button type="button" class="btn btn-secondary btn-sm" onclick={addGuest}>Ajouter</button>
	</div>
</fieldset>

<style>
	fieldset { min-width: 0; border: 0; padding: 0; margin: 0; }
	legend { font-size: var(--text-sm); font-weight: 600; padding: 0; }
	.actions, .guest, .row { display: flex; align-items: center; gap: 0.45rem; }
	.actions { flex-wrap: wrap; }
	.guest { margin-top: 0.6rem; }
	.guest input { min-width: 0; flex: 1; }
	.row { justify-content: space-between; padding: 0.35rem 0; border-bottom: 1px solid var(--color-border-light); font-size: var(--text-sm); }
	.row span { min-width: 0; overflow-wrap: anywhere; }
	.row select { width: auto; max-width: 60%; font-size: var(--text-sm); }
	small { display: block; color: var(--color-text-muted); }
</style>
