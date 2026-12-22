<script lang="ts">
	import ActivityTimeFields from './ActivityTimeFields.svelte'
	import EventProgramField from './EventProgramField.svelte'
	import LocationInput from './LocationInput.svelte'
	import type { DateDraft, DateFormOptions } from '$lib/date-draft'
	import { SESSION_TYPES, sessionTypeLabel } from '$lib/types'

	// Les champs d'une date : les mêmes à la création (liste, calendrier) et à la modification.
	let { draft = $bindable(), options, editing = false, showProgram, disabled = false }: {
		draft: DateDraft
		options: DateFormOptions
		/** En modification, une indisponibilité et un événement ne s'échangent pas. */
		editing?: boolean
		showProgram: boolean
		disabled?: boolean
	} = $props()

	const personal = $derived(draft.type === 'indisponibilite')
</script>

<div class="fields">
	<div class="row">
		{#if !editing || !personal}
			<label class="form-label">
				Type
				<select class="form-input" bind:value={draft.type} {disabled}>
					{#if !editing}<option value="indisponibilite">Indisponible</option>{/if}
					{#each SESSION_TYPES as value}
						<option {value}>{sessionTypeLabel(value)}</option>
					{/each}
				</select>
			</label>
		{/if}
		<label class="form-label">
			Date
			<input class="form-input" type="date" bind:value={draft.date} required {disabled} />
		</label>
	</div>
	{#if draft.type !== 'indisponibilite'}
		<ActivityTimeFields bind:start={draft.start} bind:end={draft.end} usual={options.usualTimes[draft.type]} {disabled} />
		<label class="form-label">
			Titre
			<input class="form-input" type="text" placeholder="ex : Répète avant Ducasse" bind:value={draft.title} {disabled} />
		</label>
	{/if}
	<LocationInput bind:value={draft.location} bind:coords={draft.coords} {disabled} />
	{#if !personal && showProgram}
		<div class="form-label" role="group" aria-label="Programme de travail">
			Programme
			<EventProgramField songs={options.songs} setlists={options.setlists} bind:value={draft.program} />
		</div>
	{/if}
	<label class="form-label">
		Notes
		<textarea class="form-input" rows="2" bind:value={draft.notes} {disabled}></textarea>
	</label>
</div>

<style>
	.fields { display: flex; flex-direction: column; gap: 0.65rem; }
	.row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr)); gap: 0.65rem; }
	.row .form-input { width: 100%; min-width: 0; }
	/* Rendu par LocationInput : le style scopé ne l'atteint qu'avec `:global`. */
	.fields :global(.location .form-input) { width: 100%; }
	textarea { resize: vertical; }
</style>
