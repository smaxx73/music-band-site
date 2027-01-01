<!-- Le vinyle du bilan de l'année : des sillons qui se gravent, et au centre une étiquette ou une pochette. -->
<script lang="ts">
	let { label, colors, rings, cover = null }: {
		label: string
		/** Étiquette, son quartier, et le texte. */
		colors: [string, string, string]
		rings: number
		cover?: string | null
	} = $props()

	const id = $props.id()
	// Au-delà, les sillons se touchent et ne se comptent plus.
	const shown = $derived(Math.min(rings, 40))
	const size = $derived(label.length > 2 ? 46 : 84)
</script>

<svg viewBox="0 0 400 400" aria-hidden="true">
	<circle cx="200" cy="200" r="200" fill="#1B1A19" />
	{#each { length: shown }, i (i)}
		<circle class="ring" cx="200" cy="200" r={82 + (i * 112) / shown} stroke={colors[0]} stroke-width={shown > 10 ? 1.8 : 1.2} style:animation-delay="{0.5 + i * 0.06}s" />
	{/each}
	<g class="label">
		<circle cx="200" cy="200" r="74" fill={colors[0]} />
		<path d="M262 159A74 74 0 0 1 200 274Z" fill={colors[1]} />
		<text x="200" y={200 + size * 0.36} font-size={size} fill={colors[2]}>{label}</text>
		{#if cover}
			<clipPath {id}><circle cx="200" cy="200" r="74" /></clipPath>
			<image href={cover} x="126" y="126" width="148" height="148" preserveAspectRatio="xMidYMid slice" clip-path="url(#{id})" />
		{/if}
	</g>
</svg>

<style>
	svg { display: block; width: 100%; height: 100%; }
	text { text-anchor: middle; font-family: var(--font-sans); font-weight: 900; }
	.ring { fill: none; opacity: .85; transform-origin: 200px 200px; animation: ring .45s cubic-bezier(.2, 1.4, .4, 1) backwards; }
	.label { transform-origin: 200px 200px; animation: turn 6s linear infinite; }
	@keyframes ring { from { opacity: 0; transform: scale(.4); } }
	@keyframes turn { to { transform: rotate(360deg); } }
	@media (prefers-reduced-motion: reduce) { .ring, .label { animation: none; } }
</style>
