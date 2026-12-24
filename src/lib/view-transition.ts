// Transition entre deux états de l'écran, par les View Transitions du navigateur : il
// photographie l'avant et l'après, et anime l'écart. Ce qui porte un `view-transition-name` glisse
// d'une place à l'autre, le reste se fond. Les mouvements sont dans src/app.css (`data-motion`).

import { tick } from 'svelte'

/** `fold-*` : le calendrier du téléphone. Les autres : changer de page, de rubrique, de vue. */
export type Motion = 'fold-open' | 'fold-close' | 'fade' | 'forward' | 'back'

let current = 0
// L'élément qui porte le nom du visuel partagé : un seul à la fois.
let named: HTMLElement | null = null

/** Vrai si le navigateur sait animer, et que l'utilisateur n'a pas demandé moins de mouvement. */
export function canTransition(): boolean {
	return 'startViewTransition' in document && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Le visuel de l'objet qu'on ouvre ou qu'on quitte (`data-visual`), s'il est à l'écran. Un nom ne
 * doit désigner qu'un élément : le premier visible, hors des barres, l'emporte.
 */
function visibleVisual(key: string): HTMLElement | null {
	for (const el of document.querySelectorAll<HTMLElement>(`.app-content [data-visual="${CSS.escape(key)}"]`)) {
		const box = el.getBoundingClientRect()
		if (box.width > 0 && box.bottom > 0 && box.top < window.innerHeight) return el
	}
	return null
}

function nameVisual(key: string | null) {
	if (named) named.style.viewTransitionName = ''
	named = key ? visibleVisual(key) : null
	if (named) named.style.viewTransitionName = 'visual'
}

/**
 * Applique `change` en l'animant. `visual` désigne un visuel présent avant et après, qui glisse
 * d'une place à l'autre. Se termine quand le changement est fait, pas quand l'animation finit.
 */
export async function runTransition(motion: Motion, change: () => void | Promise<void>, visual: string | null = null): Promise<void> {
	const id = ++current
	const root = document.documentElement
	root.dataset.motion = motion

	nameVisual(visual)

	const transition = document.startViewTransition(async () => {
		await change()
		// La seconde attente laisse passer les effets qui recalent le défilement.
		await tick()
		await tick()
		// Une transition plus récente a déjà nommé le sien.
		if (id === current) nameVisual(visual)
	})
	// Rejetée quand une autre transition la remplace, ou onglet masqué : l'état, lui, est appliqué.
	transition.ready.catch(() => {})
	const done = () => {
		// Une transition remplacée ne retire pas les repères de la suivante.
		if (id !== current) return
		nameVisual(null)
		delete root.dataset.motion
	}
	transition.finished.then(done, done)
	await transition.updateCallbackDone
}

/** Un changement dans la page (rubrique, vue) : en fondu si on peut, d'un coup sinon. */
export function fadeChange(change: () => void): void {
	if (canTransition()) void runTransition('fade', change)
	else change()
}
