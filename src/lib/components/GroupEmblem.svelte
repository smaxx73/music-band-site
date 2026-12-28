<script lang="ts">
	import { fitText } from '$lib/display-title'
	import { groupInitial, type GroupEmblem } from '$lib/group-emblem'

	// Le visuel d'un groupe sans photo, au choix de son admin : une caisse de tournée, un pass de
	// coulisses ou un t-shirt. Tous portent son logo, sinon son nom. Dessinés sur 200 × 200, à la
	// taille de leur conteneur.
	let { emblem, name, logo = null }: {
		emblem: GroupEmblem
		/** Le nom court s'il y en a un : la place est comptée. */
		name: string
		logo?: string | null
	} = $props()
	const uid = $props.id()

	// Cadre où tient le nom, par visuel : le panneau de la caisse, la poitrine du t-shirt.
	const onCase = $derived(fitText(name.toLocaleUpperCase('fr'), { width: 146, height: 78, max: 32 }))
	const onTee = $derived(fitText(name, { width: 88, height: 70, max: 27 }))
	const onPass = $derived(fitText(name, { width: 100, height: 17, max: 13 }))
</script>

{#snippet mark(x: number, y: number, r: number)}
	<!-- Fond blanc : un logo à fond transparent s'y lit comme dans l'aperçu d'un lien. -->
	<clipPath id="{uid}-logo"><circle cx={x} cy={y} {r} /></clipPath>
	<circle cx={x} cy={y} r={r + 2.5} fill="#fff" />
	<image href={logo} x={x - r} y={y - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" clip-path="url(#{uid}-logo)" />
{/snippet}

{#snippet label(text: ReturnType<typeof fitText>, y: number)}
	{#each text.lines as line}<text x="100" y={y + line.y} style:font-size="{text.size}px">{line.text}</text>{/each}
{/snippet}

<svg viewBox="0 0 200 200" class={emblem} aria-hidden="true">
	{#if emblem === 'case'}
		<defs>
			<linearGradient id="{uid}-metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3eee6" /><stop offset="1" stop-color="#a79f97" /></linearGradient>
			<linearGradient id="{uid}-panel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4532e" /><stop offset="1" stop-color="#8f3420" /></linearGradient>
		</defs>
		{#each [38, 162] as x}
			<rect x={x - 6} y="176" width="12" height="9" fill="#8d857d" />
			<circle cx={x} cy="188" r="10" fill="#1b1a19" /><circle cx={x} cy="188" r="4" fill="#a79f97" />
		{/each}
		<rect x="10" y="20" width="180" height="158" rx="8" fill="url(#{uid}-metal)" />
		<rect x="19" y="29" width="162" height="140" rx="3" fill="url(#{uid}-panel)" />
		<rect x="10" y="66" width="180" height="9" fill="url(#{uid}-metal)" /><path d="M10 70.5H190" stroke="#6d665f" stroke-width="1.4" />
		{#each [[17, 27], [183, 27], [17, 171], [183, 171]] as [cx, cy]}<circle {cx} {cy} r="14" fill="url(#{uid}-metal)" stroke="#8d857d" />{/each}
		{#each [52, 148] as x}
			<rect x={x - 14} y="56" width="28" height="30" rx="4" fill="#d6cfc6" stroke="#8d857d" /><circle cx={x} cy="71" r="6" fill="#8d857d" />
		{/each}
		{#if logo}{@render mark(100, 122, 33)}{:else}{@render label(onCase, 124)}{/if}
	{:else if emblem === 'pass'}
		<defs><linearGradient id="{uid}-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0" /><stop offset="1" stop-color="#f1e2c8" /></linearGradient></defs>
		<!-- Le tour de cou dépasse du cadre : dans un bandeau, il descend du bord. -->
		<path d="M34.6 -80 L96 32 M165.4 -80 L104 32" stroke="#e35e36" stroke-width="11" />
		<path d="M34.6 -80 L96 32 M165.4 -80 L104 32" stroke="#ffcc87" stroke-width="2" stroke-dasharray="5 6" />
		<rect x="93" y="26" width="14" height="19" rx="4" fill="#cfc7bd" />
		<rect x="42" y="40" width="116" height="154" rx="11" fill="url(#{uid}-card)" /><rect x="86" y="46" width="28" height="6" rx="3" fill="#452039" />
		<g class="name">{@render label(onPass, 64)}</g>
		{#if logo}{@render mark(100, 113, 34)}{:else}
			<circle cx="100" cy="113" r="36" fill="#e35e36" /><text x="100" y="129" class="initial">{groupInitial(name)}</text>
		{/if}
		<path d="M42 160 H158 V183 a11 11 0 0 1 -11 11 H53 a11 11 0 0 1 -11 -11 Z" fill="#452039" /><text x="100" y="182" class="band">COULISSES</text>
	{:else}
		<defs><linearGradient id="{uid}-cloth" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b5156" /><stop offset="1" stop-color="#231d20" /></linearGradient></defs>
		<path d="M70 14 C80 32 120 32 130 14 L158 24 L196 66 L168 92 L153 78 V190 H47 V78 L32 92 L4 66 L42 24 Z" fill="url(#{uid}-cloth)" stroke="#8a7d82" stroke-width="2" stroke-linejoin="round" />
		<path d="M66 15 C78 42 122 42 134 15" fill="none" stroke="#8a7d82" stroke-width="2.4" /><path d="M153 78 L150 60 M47 78 L50 60" stroke="#8a7d82" stroke-width="2" />
		{#if logo}{@render mark(100, 100, 34)}{:else}
			{@render label(onTee, 92)}
			<path d="M70 137 h60" stroke="#e35e36" stroke-width="5" stroke-linecap="round" />
		{/if}
	{/if}
</svg>

<style>
	svg { display: block; width: 100%; height: 100%; overflow: visible; }
	text { text-anchor: middle; font-family: var(--font-sans); font-weight: 800; }
	.case text { fill: #fff6ea; }
	.tee text { fill: #ffcc87; }
	.pass .name text { fill: #452039; }
	.pass .initial { font-size: 44px; fill: #fff6ea; }
	.pass .band { font-size: 14px; letter-spacing: 1.6px; fill: #ffcc87; }
</style>
