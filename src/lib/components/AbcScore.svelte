<!-- Une mini-partition ABC, gravée pour être lue. Le moteur ne se charge que s'il y en a une. -->
<script lang="ts">
	let { source, semitones = 0 }: { source: string; semitones?: number } = $props()
	let failed = $state(false)

	const draw = (node: HTMLElement) => {
		const [abc, visualTranspose] = [source, semitones]
		let gone = false
		import('abcjs').then(({ renderAbc }) => {
			// La gravure prend la couleur du texte : elle suit le thème sombre.
			if (!gone) renderAbc(node, abc, { responsive: 'resize', oneSvgPerLine: true, add_classes: true, staffwidth: 650, paddingtop: 8, paddingbottom: 8, visualTranspose, foregroundColor: 'currentColor' })
		}).catch(() => { failed = true })
		return () => { gone = true; node.replaceChildren() }
	}
</script>

{#if failed}<p>Cette mini-partition ne peut pas être lue ici.</p>{/if}
<div {@attach draw}></div>

<style>
	div { overflow-x: auto; break-inside: avoid; }
	div :global(svg) { max-width: 100%; height: auto; }
</style>
