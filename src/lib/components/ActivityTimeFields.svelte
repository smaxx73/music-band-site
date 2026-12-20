<script lang="ts">
	let { start = $bindable(''), end = $bindable(''), disabled = false }:
		{ start: string; end: string; disabled?: boolean } = $props()
</script>

<div class="times">
	<label class="form-label">Début
		<input class="form-input" type="time" bind:value={start} {disabled} onchange={(e) => { if (!e.currentTarget.value) end = '' }} />
	</label>
	<label class="form-label">Fin
		<input class="form-input" type="time" bind:value={end} disabled={disabled || !start} />
	</label>
</div>

<style>
	.times { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
	.form-label, input { min-width: 0; width: 100%; }
</style>
