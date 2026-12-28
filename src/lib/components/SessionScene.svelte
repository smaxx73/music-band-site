<script lang="ts">
	import type { SessionType } from '$lib/types'

	// Le fond d'une session sans photo : là où elle se tient. Des amplis pour une répétition, une
	// enseigne pour un concert, une console pour le studio : la forme dit le type autant que la
	// couleur. Dessiné à droite, l'appelant pose son voile sous le texte.
	let { type }: { type: SessionType } = $props()
	const uid = $props.id()
	const GRADIENTS: Record<SessionType, [string, string]> = {
		repetition: ['#3a1f35', '#8a3a30'], concert: ['#33203a', '#6b4a24'], studio: ['#2a1a3a', '#6a3a78'], autre: ['#33283a', '#5b5158']
	}
	const AMPS = [[400, 128, 128, 142], [540, 74, 150, 196], [706, 112, 136, 158]]
	const BULBS = Array.from({ length: 13 }, (_, i) => 350 + i * 46)
	const FADERS = Array.from({ length: 19 }, (_, i) => ({ x: 382 + i * 27, y: 128 + ((i * 47) % 78), level: 4 + ((i * 5) % 7) }))
</script>

<svg class="scene" viewBox="0 0 900 300" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
	<defs>
		<linearGradient id="{uid}b"><stop offset=".3" stop-color={GRADIENTS[type][0]} /><stop offset="1" stop-color={GRADIENTS[type][1]} /></linearGradient>
		<pattern id="{uid}g" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#c98f5a" /><path d="M0 0H7M0 0V7" stroke="#8a5530" stroke-width="2.4" /></pattern>
		<radialGradient id="{uid}l"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".75" /><stop offset="1" stop-color="#ffc864" stop-opacity="0" /></radialGradient>
	</defs>
	<rect width="900" height="300" fill="url(#{uid}b)" />
	{#if type === 'repetition'}
		<rect y="262" width="900" height="38" fill="#26132a" opacity=".75" />
		<path d="M330 282 C380 240 300 230 372 214 S388 250 410 244" fill="none" stroke="#1c0e1d" stroke-width="5" />
		{#each AMPS as [x, y, w, h]}
			<rect {x} {y} width={w} height={h} rx="9" fill="#1d1118" /><rect x={x + 5} y={y + 5} width={w - 10} height={h - 10} rx="6" fill="#4a2130" />
			<rect x={x + 13} y={y + 13} width={w - 26} height="22" rx="3" fill="#e9c79a" />
			{#each [0, 1, 2, 3, 4] as i}<circle cx={x + 25 + i * ((w - 50) / 4)} cy={y + 24} r="6" fill="#2a1520" />{/each}
			<rect x={x + 13} y={y + 43} width={w - 26} height={h - 58} rx="3" fill="url(#{uid}g)" />
			<path d="M{x + w / 2 - 20} {y - 1} q20 -15 40 0" fill="none" stroke="#1d1118" stroke-width="7" />
		{/each}
	{:else if type === 'concert'}
		{#each [62, 238] as y}{#each BULBS as x}<circle cx={x} cy={y} r="25" fill="url(#{uid}l)" /><circle cx={x} cy={y} r="7.5" fill="#fff1c4" />{/each}{/each}
		<rect x="322" y="86" width="640" height="128" rx="8" fill="#1f1224" stroke="#dfa63f" stroke-width="5" />
		{#each [[372, 34], [446, 46], [532, 28], [600, 40], [686, 52], [782, 30], [846, 38]] as [x, w]}<path d="M{x} 118h{w}M{x} 150h{w + 14}M{x} 182h{w - 8}" stroke="#f0c364" stroke-width="9" opacity=".85" />{/each}
	{:else if type === 'studio'}
		<path d="M340 72 H900 V300 H310 Z" fill="#1a1026" />
		{#each FADERS as f}
			{#each Array(10) as _, k}<rect x={f.x - 6} y={108 - k * 6 - 6} width="12" height="4" fill={k > 8 ? '#ff895c' : k > f.level ? '#3a2a4c' : '#c98cc6'} />{/each}
			<rect x={f.x - 1.5} y="124" width="3" height="120" fill="#4b3560" /><rect x={f.x - 9} y={f.y} width="18" height="30" rx="3" fill="#f3e2f0" /><rect x={f.x - 9} y={f.y + 13} width="18" height="3" fill="#6a3a78" />
		{/each}
	{:else}
		{#each [0, 1, 2, 3] as i}<circle cx="600" cy="150" r={50 + i * 42} fill="none" stroke="#ddcfb6" opacity={.3 - i * .06} stroke-width="3" />{/each}
	{/if}
</svg>

<style>
	.scene { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
