<script lang="ts">
	// Un enregistrement perso se dessine en cassette : une bande à soi, pas un disque du
	// groupe. La couleur vient de son id, l'étiquette porte son titre quand la place le
	// permet, et les bobines tournent pendant qu'il joue.
	let { seed, title = '', playing = false }: { seed: number; title?: string; playing?: boolean } = $props()
	const hue = $derived((seed * 137) % 360)
	const label = $derived(title.length > 21 ? `${title.slice(0, 20).trimEnd()}…` : title)
</script>

<svg viewBox="0 0 200 128" class:playing style:--hue={hue} aria-hidden="true">
	<rect class="shell" x="1.5" y="1.5" width="197" height="125" rx="10" />
	<rect class="paper" x="13" y="11" width="174" height="82" rx="5" />
	<rect class="stripe" x="13" y="32" width="174" height="41" />
	{#if label}<text x="22" y="26">{label}</text>{/if}
	<path class="lines" d="M22 82h156M22 88h156" />
	<rect class="window" x="48" y="38" width="104" height="30" rx="15" />
	{#each [66, 134] as x, i}
		<g class="reel" style:transform-origin="{x}px 53px">
			<circle class="tape" cx={x} cy="53" r={i === 0 ? 13 : 10.5} />
			<circle class="hub" cx={x} cy="53" r="7.5" />
			{#each [0, 60, 120, 180, 240, 300] as angle}
				<rect class="tooth" x={x - 1} y="46" width="2" height="3.4" transform="rotate({angle} {x} 53)" />
			{/each}
		</g>
	{/each}
	<path class="foot" d="M44 126 l7 -23 h98 l7 23 Z" />
	{#each [70, 130] as x}<circle class="hole" cx={x} cy="115" r="3.6" />{/each}
	{#each [[9, 9], [191, 9], [9, 119], [191, 119]] as [x, y]}<circle class="hole" cx={x} cy={y} r="2" />{/each}
</svg>

<style>
	svg { display: block; width: 100%; height: auto; }
	.shell { fill: #2b2733; stroke: #4a4356; stroke-width: 3; }
	.paper { fill: #fbf1de; }
	.stripe { fill: hsl(var(--hue) 58% 52%); }
	.lines { stroke: #cdbfa6; stroke-width: 1.4; }
	.window { fill: #1c1922; }
	.tape { fill: #4b3a35; }
	.hub { fill: #f3ead9; }
	.tooth { fill: #1c1922; }
	.foot { fill: #38323f; }
	.hole { fill: #15121a; }
	text { font: 700 11.5px var(--font-sans); fill: #2c2b28; }
	.playing .reel { animation: turn 3s linear infinite; }
	@keyframes turn { to { transform: rotate(360deg); } }
	@media (prefers-reduced-motion: reduce) { .playing .reel { animation: none; } }
</style>
