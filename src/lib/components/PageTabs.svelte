<script lang="ts" generics="T extends string">
	import { scrollBehavior } from '$lib/motion'
	import { fadeChange } from '$lib/view-transition'

	// Les rubriques d'une page, sous son bandeau. Une seule est montrée à la fois ; le nombre
	// dit ce qu'on y trouvera. Au téléphone, la rangée défile de côté plutôt que de passer
	// à la ligne.
	let { tabs, value = $bindable(), label }: {
		tabs: { name: T; count?: number; /** Un point : il s'y passe quelque chose. */ dot?: string | null }[]
		value: T
		label: string
	} = $props()

	// Un onglet ouvert par une ancre, ou à demi masqué au bord, se montre en entier.
	let nav: HTMLElement
	$effect(() => {
		void value
		const active = nav.querySelector<HTMLElement>('[aria-pressed=true]')
		if (!active || nav.scrollWidth <= nav.clientWidth) return
		nav.scrollTo({ left: active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2, behavior: scrollBehavior() })
	})
</script>

<nav class="page-tabs" aria-label={label} bind:this={nav}>
	{#each tabs as tab (tab.name)}
		<button type="button" aria-pressed={value === tab.name} onclick={() => { if (value !== tab.name) fadeChange(() => (value = tab.name)) }}>
			{tab.name}{#if tab.count}{' · '}{tab.count}{/if}{#if tab.dot}<span class="dot" title={tab.dot}></span>{/if}
		</button>
	{/each}
</nav>

<style>
	.dot { display: inline-block; width: 6px; height: 6px; margin-left: .35rem; border-radius: 50%; background: var(--color-accent); vertical-align: middle; }
</style>
