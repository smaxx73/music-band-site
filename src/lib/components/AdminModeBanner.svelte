<!-- Mode admin en cours, dit sur toutes les pages : des droits étendus qu'on oublie font les
     fausses manipulations. Il ne se ferme pas, il se quitte. -->
<script lang="ts">
	import { onMount } from 'svelte'
	import { enhance } from '$app/forms'
	import { invalidateAll } from '$app/navigation'
	import { page } from '$app/state'
	import Icon from './Icon.svelte'

	let { until }: { until: number } = $props()

	let now = $state(Date.now())
	const minutesLeft = $derived(Math.max(1, Math.ceil((until - now) / 60_000)))

	onMount(() => {
		// Au terme, le serveur a déjà repris les droits : la page doit cesser de les montrer.
		function tick() {
			now = Date.now()
			if (now >= until && document.visibilityState === 'visible') invalidateAll()
		}
		const timer = setInterval(tick, 15_000)
		document.addEventListener('visibilitychange', tick)
		return () => {
			clearInterval(timer)
			document.removeEventListener('visibilitychange', tick)
		}
	})
</script>

<div class="app-banner admin-mode">
	<Icon name="settings" size="1rem" />
	<span><strong>Mode admin</strong> · encore {minutesLeft} min</span>
	<form method="POST" action="/mode-admin?/quit" use:enhance>
		<input type="hidden" name="from" value={page.url.pathname + page.url.search} />
		<button type="submit" class="btn btn-secondary btn-sm">Quitter</button>
	</form>
</div>

<style>
	.admin-mode {
		background: var(--color-warning-bg);
		border-bottom-color: var(--color-warning-border);
		color: var(--color-warning-text);
	}
	.admin-mode strong { color: inherit; }
	.admin-mode > :global(svg) { flex-shrink: 0; }
</style>
