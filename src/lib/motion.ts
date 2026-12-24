// Ce qui apparaît par-dessus une page, ou défile vers sa place : une seule façon de bouger, et
// aucune quand l'utilisateur a demandé moins de mouvement. Les durées redisent les tokens
// `--motion-*` de src/app.css, qu'une transition Svelte ne lit pas.

import { navigating } from '$app/state'
import { cubicOut } from 'svelte/easing'

export const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Pour `scrollTo` et `scrollIntoView`. */
export const scrollBehavior = (): ScrollBehavior => (prefersStill() ? 'auto' : 'smooth')

export type RevealOptions = {
	/** D'où il vient : un décalage en px, ou `100%` de sa hauteur pour un panneau qui traverse l'écran. */
	y?: number | '100%'
	duration?: number
	/** Repart plus vite qu'il n'est venu. */
	leaving?: boolean
}

/**
 * Transition Svelte : un fondu glissé de `y`. Un panneau venu de `100%` reste opaque, sinon la
 * page se lirait au travers. Nulle pendant un changement de page, qui s'anime déjà : elle
 * retiendrait l'ancienne page à l'écran.
 */
export function reveal(_node: Element, { y = 0, duration = 200, leaving = false }: RevealOptions = {}) {
	const still = prefersStill()
	const full = y === '100%' && !still
	const offset = still ? '0px' : typeof y === 'number' ? `${y}px` : y
	return {
		duration: navigating.to ? 0 : duration * (leaving ? 0.7 : 1),
		easing: cubicOut,
		css: (t: number, u: number) => `${full ? '' : `opacity: ${t};`} transform: translateY(calc(${offset} * ${u}))`
	}
}
