// Transition entre deux états d'un même écran, par les View Transitions du navigateur : il
// photographie l'avant et l'après, et anime l'écart. Ce qui porte un `view-transition-name` glisse
// d'une place à l'autre, le reste se fond. Les mouvements sont dans src/app.css (`data-folding`).

import { tick } from 'svelte'

let current = 0

/** Vrai si le navigateur sait animer, et que l'utilisateur n'a pas demandé moins de mouvement. */
export function canFold(): boolean {
	return 'startViewTransition' in document && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Applique `change` en l'animant ; `direction` choisit la durée, le retour étant plus vif. */
export async function fold(direction: 'open' | 'close', change: () => void | Promise<void>): Promise<void> {
	const id = ++current
	const root = document.documentElement
	root.dataset.folding = direction
	const transition = document.startViewTransition(async () => {
		await change()
		// La seconde attente laisse passer les effets qui recalent le défilement.
		await tick()
		await tick()
	})
	// Rejetée quand une autre transition la remplace, ou onglet masqué : l'état, lui, est appliqué.
	transition.ready.catch(() => {})
	// Une transition remplacée ne retire pas les repères de la suivante.
	const done = () => { if (id === current) delete root.dataset.folding }
	transition.finished.then(done, done)
	await transition.updateCallbackDone
}
