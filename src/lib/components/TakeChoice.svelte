<script lang="ts">
	import { labels, type Completeness } from '$lib/completeness'
	let { value = $bindable(''), auto, coverage, disabled = false, label = 'Complétude' }: {
		value?: string; auto?: Completeness | null; coverage?: number | null; disabled?: boolean; label?: string
	} = $props()
</script>

<label>
	<span>{label}</span>
	<select class="form-input" bind:value {disabled}>
		<option value="">{auto ? 'Auto · ' + labels[auto] : 'Automatique'}</option>
		{#each Object.entries(labels) as [key, name]}<option value={key}>{name}</option>{/each}
	</select>
	{#if coverage != null}<span>Couverture musicale · {coverage} %</span>{/if}
</label>

<style>
	label { display:flex; flex-wrap:wrap; align-items:center; gap:.25rem .45rem; font-size:var(--text-xs); margin:.35rem 0; }
	select { width:auto; max-width:100%; min-width:0; font-size:var(--text-sm); padding:.3rem .5rem; }
</style>
