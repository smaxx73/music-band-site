<script lang="ts">
	import { fitText } from '$lib/display-title'

	// Un morceau seulement suggéré : un mot scotché au mur du local. Le disque vient avec le
	// référentiel. Carré, à la taille de son conteneur ; en petit, il ne garde que le titre.
	let { title, artist = null }: { title: string; artist?: string | null } = $props()

	const cut = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text)
	const written = $derived(fitText(cut(title, 48), { width: 128, height: 62, max: 32 }))
</script>

<div class="note">
	<svg viewBox="0 0 200 200" aria-hidden="true">
		<g transform="rotate(-4 100 100)">
			<path d="M20 22 H180 V152 L152 182 H20 Z" fill="#ffe08a" /><path d="M180 152 L152 182 V158 a6 6 0 0 1 6 -6 Z" fill="#dcb64f" />
			<rect x="68" y="8" width="64" height="25" fill="#fff6ea" opacity=".72" transform="rotate(3 100 20)" />
			<text x="34" y="58" class="detail">Et si on jouait…</text>
			{#each written.lines as line}<text x="34" y={98 + line.y} class="title" style:font-size="{written.size}px">{line.text}</text>{/each}
			<path d="M34 140 q24 -7 48 0 t48 -2" stroke="#c43d2c" stroke-width="4" fill="none" stroke-linecap="round" />
			{#if artist}<text x="34" y="164" class="detail">{cut(artist, 14)}</text>{/if}
		</g>
	</svg>
</div>

<style>
	.note { width: 100%; height: 100%; container-type: inline-size; }
	svg { display: block; width: 100%; height: 100%; }
	text { font-family: var(--font-sans); fill: #452039; }
	.title { font-weight: 800; }
	.detail { font-size: 15px; font-weight: 600; }
	@container (max-width: 6rem) { .detail { display: none; } }
</style>
