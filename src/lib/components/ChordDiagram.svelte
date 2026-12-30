<!-- Comment jouer un accord, dessiné : le manche d'une guitare, ou deux octaves de clavier. -->
<script lang="ts">
	import { keysOf, type GuitarShape, type KeyboardShape } from '$lib/chord-shapes'

	let { symbol, guitar = null, keyboard = null }: {
		symbol: string
		guitar?: GuitarShape | null
		keyboard?: KeyboardShape | null
	} = $props()

	const x = (string: number) => 16 + string * 13
	const y = (fret: number) => 18 + fret * 15
	const rows = $derived(guitar ? Math.max(4, ...guitar.frets.map((fret) => fret ?? 0)) : 4)
	/** L'index à plat sur plusieurs cordes. */
	const barre = $derived.by(() => {
		if (!guitar?.fingers) return null
		const strings = guitar.fingers.flatMap((finger, i) => (finger === 1 && guitar.frets[i] ? [i] : []))
		const fret = guitar.frets[strings[0]]
		return strings.length > 1 && strings.every((i) => guitar.frets[i] === fret) ? { from: strings[0], to: strings.at(-1)!, fret: fret! } : null
	})
	const say = (fret: number | null, base: number) => (fret === null ? 'muette' : fret === 0 ? 'à vide' : `case ${fret + base - 1}`)

	const NOTES = ['do', 'do dièse', 'ré', 'ré dièse', 'mi', 'fa', 'fa dièse', 'sol', 'sol dièse', 'la', 'la dièse', 'si']
	const WHITE = [0, 2, 4, 5, 7, 9, 11]
	const whites = Array.from({ length: 14 }, (_, i) => ({ at: 1 + i * 10, note: WHITE[i % 7] + 12 * Number(i > 6) }))
	const blacks = whites.filter((_, i) => i % 7 !== 2 && i % 7 !== 6).map(({ at, note }) => ({ at: at + 7, note: note + 1 }))
	const keys = $derived(keyboard ? keysOf(symbol, keyboard) : new Map<number, boolean>())
</script>

{#if guitar}
	<svg viewBox="-5 0 95 {y(rows) + 3}" role="img" aria-label="Guitare, de la grave à l’aiguë : {guitar.frets.map((fret) => say(fret, guitar.base)).join(', ')}" stroke="currentColor" fill="none">
		{#each guitar.frets as _, i}<path d="M{x(i)} {y(0)}V{y(rows)}" />{/each}
		{#each { length: rows + 1 } as _, fret}<path d="M{x(0)} {y(fret)}H{x(5)}" stroke-width={fret || guitar.base > 1 ? 1 : 3.5} />{/each}
		{#if barre}<path d="M{x(barre.from)} {y(barre.fret - .5)}H{x(barre.to)}" stroke-width="10.5" stroke-linecap="round" />{/if}
		{#each guitar.frets as fret, i}
			{#if fret === null}<path d="M{x(i) - 3} 6l6 6m0-6l-6 6" />
			{:else if fret === 0}<circle cx={x(i)} cy="9" r="3.4" />
			{:else}
				<circle cx={x(i)} cy={y(fret - .5)} r="5.6" fill="currentColor" />
				{#if guitar.fingers?.[i]}<text class="finger" x={x(i)} y={y(fret - .5) + 3.2}>{guitar.fingers[i]}</text>{/if}
			{/if}
		{/each}
		{#if guitar.base > 1}<text class="base" x="1" y={y(.5) + 4}>{guitar.base}</text>{/if}
	</svg>
{:else if keyboard}
	<svg class="keys" viewBox="0 0 142 48" role="img" aria-label="Clavier : {[...keys.keys()].sort((a, b) => a - b).map((key) => NOTES[key % 12]).join(', ')}">
		{#each whites as { at, note }}<rect x={at} y="1" width="10" height="46" rx="1" class={{ on: keys.has(note), root: keys.get(note) }} />{/each}
		{#each blacks as { at, note }}<rect x={at} y="1" width="6.4" height="28" rx="1" class={['black', { on: keys.has(note), root: keys.get(note) }]} />{/each}
	</svg>
{/if}

<style>
	svg { display: block; width: 100%; height: 100%; }
	text { stroke: none; text-anchor: middle; font-family: var(--font-sans); }
	.finger { fill: var(--color-bg); font-size: 9px; font-weight: 700; }
	.base { fill: currentColor; font-size: 11px; }
	.keys { stroke: var(--color-text-secondary); stroke-width: .8; }
	rect { fill: var(--color-paper); }
	.black { fill: var(--color-ink); }
	.on { fill: var(--color-accent); }
	.on.root { fill: var(--color-accent-dark); }
</style>
