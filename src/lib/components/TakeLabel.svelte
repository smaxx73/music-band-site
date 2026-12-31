<script lang="ts">
	import { labels, labelOf, type TakeInfo } from '$lib/completeness'
	let { take }: { take: TakeInfo } = $props()
	const kind = $derived(labelOf(take))
	const source = $derived(take.completeness_manual ? 'Choix manuel' : take.completeness_auto ? 'Estimation automatique' : 'Complétude en attente')
</script>

<span class="take-label" data-kind={kind}
	title={source + (take.coverage_pct == null ? '' : ' · Couverture musicale : ' + take.coverage_pct + ' %')}>
	{take.completeness_manual || take.completeness_auto ? labels[kind] : 'Complétude en attente'}
</span>

<style>
	.take-label { display:inline-flex; align-items:center; gap:.3em; font-size:var(--text-xs); font-weight:600;
		white-space:nowrap; padding:.15rem .48rem; border-radius:1rem; background:var(--color-bg-muted); color:var(--color-text); }
	.take-label::before { content:''; width:.5em; height:.5em; border-radius:50%; background:var(--color-mid); }
	[data-kind="complete"]::before { background:var(--color-green); }
	[data-kind="partial"]::before { background:var(--color-amber); }
	[data-kind="passage"]::before { background:var(--color-blue); }
</style>
