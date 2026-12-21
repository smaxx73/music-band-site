<script lang="ts">
	// Le décor d'une setlist : une scène, ses projecteurs, le public de dos. Sert de fond au
	// bandeau (`wide`) et aux affiches de la bibliothèque. Quatre éclairages, choisis par
	// l'id : deux affiches voisines se distinguent, et une setlist garde la sienne.
	let { seed, wide = false }: { seed: number; wide?: boolean } = $props()

	const LIGHTS = [
		{ sky: '#3a1a3d', glow: '#d8553f', beam: '#ffc27d' },
		{ sky: '#14283c', glow: '#2f7f92', beam: '#a5ecd8' },
		{ sky: '#3b1520', glow: '#b23a4e', beam: '#ffb0a0' },
		{ sky: '#2b2145', glow: '#7a58b8', beam: '#f2b8f0' }
	]
	const light = $derived(LIGHTS[seed % LIGHTS.length])
	const uid = $props.id()
	const w = $derived(wide ? 900 : 300)
	// Faisceaux : origine sur la perche, largeur au sol, inclinaison.
	const beams = $derived(
		(wide ? [[560, -190], [640, -60], [720, 40], [800, 150], [860, 30]] : [[60, 60], [120, -20], [180, 30], [240, -70]]).map(
			([x, lean]) => `M${x - 5} 34 L${x + 5} 34 L${x + lean + 46} 330 L${x + lean - 46} 330 Z`
		)
	)
	// Un public dessiné en têtes et bras levés, sans hasard : le serveur et le navigateur
	// doivent tracer la même chose.
	const crowd = $derived(
		Array.from({ length: wide ? 44 : 15 }, (_, i) => ({
			x: i * (w / (wide ? 43 : 14)),
			y: 372 - ((i * 37 + seed * 13) % 26),
			r: 12 + ((i * 7) % 5),
			arm: (i * 11 + seed) % 4 === 0
		}))
	)
</script>

<svg viewBox="0 0 {w} 400" preserveAspectRatio={wide ? 'xMaxYMax slice' : 'xMidYMax slice'} aria-hidden="true">
	<defs>
		<radialGradient id="{uid}-glow" cx={wide ? '80%' : '50%'} cy="86%" r={wide ? '48%' : '78%'}>
			<stop offset="0" stop-color={light.glow} />
			<stop offset="1" stop-color={light.sky} />
		</radialGradient>
		<linearGradient id="{uid}-beam" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color={light.beam} stop-opacity=".8" />
			<stop offset="1" stop-color={light.beam} stop-opacity="0" />
		</linearGradient>
	</defs>
	<rect width={w} height="400" fill="url(#{uid}-glow)" />
	{#each beams as d}<path {d} fill="url(#{uid}-beam)" opacity=".55" />{/each}
	<!-- La perche et ses projecteurs. -->
	<g fill="#150c18">
		<rect x={wide ? 500 : 0} y="20" width={w} height="5" />
		{#each beams as d}
			{@const x = Number(d.match(/^M(\d+)/)?.[1] ?? 0) + 5}
			<path d="M{x - 9} 24 h18 l-4 13 h-10 Z" />
		{/each}
		{#each crowd as p}
			<circle cx={p.x} cy={p.y} r={p.r} />
			<path d="M{p.x - 24} 400 q24 -46 48 0 Z" />
			{#if p.arm}<path d="M{p.x + 12} {p.y + 14} l13 -48 l7 2 l-9 50 Z" />{/if}
		{/each}
		<rect y="386" width={w} height="14" />
	</g>
</svg>

<style>
	svg { display: block; width: 100%; height: 100%; }
</style>
