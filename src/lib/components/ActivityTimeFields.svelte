<script lang="ts">
	import { END_SHORTCUTS_MIN, eventEndTime, formatDurationMin, type TimeSlot } from '$lib/event-time'

	let { start = $bindable(''), end = $bindable(''), usual = null, disabled = false }: {
		start: string
		end: string
		/** Horaires habituels du groupe pour ce type de date. */
		usual?: TimeSlot | null
		disabled?: boolean
	} = $props()

	// Au téléphone, chaque heure demande d'ouvrir et de régler un sélecteur : ces pastilles
	// l'évitent dans les cas courants. Rien n'est rempli sans qu'on y touche.
	const isUsual = $derived(usual !== null && start === usual.start && end === usual.end)

	function toggleUsual(slot: TimeSlot) {
		const next = isUsual ? { start: '', end: '' } : slot
		start = next.start
		end = next.end
	}
</script>

<div class="times">
	<label class="form-label">Début
		<input class="form-input" type="time" bind:value={start} {disabled} onchange={(e) => { if (!e.currentTarget.value) end = '' }} />
	</label>
	<label class="form-label">Fin
		<input class="form-input" type="time" bind:value={end} disabled={disabled || !start} />
	</label>
	{#if usual || start}
		<div class="shortcuts" role="group" aria-label="Raccourcis d’horaire">
			{#if usual}
				<button type="button" class="filter-pill" class:active={isUsual} aria-pressed={isUsual} title="Horaires habituels pour ce type de date" {disabled} onclick={() => toggleUsual(usual)}>
					Habituel · {usual.start} – {usual.end}
				</button>
			{/if}
			{#if start}
				<div class="durations">
					{#each END_SHORTCUTS_MIN as minutes (minutes)}
						{@const target = eventEndTime(start, minutes) ?? ''}
						<button type="button" class="filter-pill" class:active={end === target} aria-pressed={end === target} title="Fin à {target}" aria-label="Durée : {formatDurationMin(minutes)}" {disabled} onclick={() => (end = end === target ? '' : target)}>
							{formatDurationMin(minutes)}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.times { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem 0.75rem; }
	.form-label, input { min-width: 0; width: 100%; }
	.shortcuts { grid-column: 1 / -1; }
	/* Les durées passent à la ligne ensemble. */
	.shortcuts, .durations { display: flex; flex-wrap: wrap; gap: 0.4rem; }
	.filter-pill { white-space: nowrap; }
	@media (max-width: 640px) { .filter-pill { min-height: 38px; } }
</style>
