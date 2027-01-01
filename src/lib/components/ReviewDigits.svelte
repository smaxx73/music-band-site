<!-- L'album du bilan : les photos, en deux encres, composent les chiffres de l'année. Une photo de chaise n'y pèse pas plus
     qu'une autre, mais toutes y sont. -->
<script lang="ts">
	import { DIGITS, fillDigits, inkAt, type ReviewPhoto } from '$lib/year-review'

	let { year, photos, inked, delay }: {
		year: number
		photos: ReviewPhoto[]
		/** Photo → son image recolorée, dès qu'elle est prête. */
		inked: Record<number, string>
		/** Secondes avant la première bande. */
		delay: number
	} = $props()

	const id = $props.id()
	const { width: WIDTH, height: HEIGHT, gap: GAP, shapes: SHAPES } = DIGITS

	const digits = $derived([...String(year)])
	const filled = $derived(fillDigits(String(year), photos))
</script>

<svg viewBox="0 0 {2 * WIDTH + GAP} {2 * HEIGHT + GAP}" role="img" aria-label="Le nombre {year}, composé de tes photos">
	{#each digits as digit, k (k)}
		{@const height = HEIGHT / Math.max(filled[k].length, 1)}
		<clipPath id="{id}-{k}"><path d={SHAPES[digit]} clip-rule="evenodd" /></clipPath>
		<g transform="translate({(k % 2) * (WIDTH + GAP)} {Math.floor(k / 2) * (HEIGHT + GAP)})">
			<g clip-path="url(#{id}-{k})">
				{#each filled[k] as photo, row (photo.id)}
					{@const box = { x: 0, y: row * height, width: WIDTH, height: height + 0.5 }}
					<g class={(row + k) % 2 ? 'left' : 'right'} style:animation-delay="{delay + (row * 4 + k) * 0.11}s">
						<rect {...box} fill={inkAt(k, row)[1]} />
						{#if inked[photo.id]}<image {...box} href={inked[photo.id]} preserveAspectRatio="xMidYMid slice" />{/if}
					</g>
				{/each}
			</g>
		</g>
	{/each}
</svg>

<style>
	svg { display: block; width: 100%; height: 100%; }
	.left { animation: left .5s cubic-bezier(.2, 0, 0, 1) backwards; }
	.right { animation: right .5s cubic-bezier(.2, 0, 0, 1) backwards; }
	@keyframes left { from { transform: translateX(-200px); } }
	@keyframes right { from { transform: translateX(200px); } }
	@media (prefers-reduced-motion: reduce) { .left, .right { animation: none; } }
</style>
