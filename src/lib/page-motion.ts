// Le mouvement d'un changement de page : entrer dans un objet et en revenir ne se ressemblent pas,
// passer d'une section à l'autre n'a pas de sens. Voir « Transitions » dans docs/features.md.

export type PageMotion = 'fade' | 'forward' | 'back'

type Place = { path: string; route: string | null }

/** 0 : une section ; 1 : un objet, ou une page de passage ; 2 : ce qu'on ouvre depuis un objet. */
export function pageDepth(path: string): number {
	const segments = path.split('/').filter(Boolean)
	if (segments[0] === 'recording') return 2
	if (path === '/upload' || path === '/record') return 1
	return Math.max(0, segments.length - 1)
}

/** `delta` : le nombre de pas dans l'historique, pour « précédent » et « suivant » du navigateur. */
export function pageMotion(from: Place, to: Place, delta: number | null = null): PageMotion {
	const before = pageDepth(from.path)
	const after = pageDepth(to.path)
	// D'une prise à la suivante, ou d'une période à l'autre : la même page, un autre contenu.
	if ((before === 0 && after === 0) || from.route === to.route) return 'fade'
	if (delta) return delta < 0 ? 'back' : 'forward'
	return after < before ? 'back' : 'forward'
}

const VISUALS: Record<string, string> = { playlists: 'playlist', songs: 'song', perso: 'perso' }

function visualOf(path: string): string | null {
	const [, section, id] = path.match(/^\/([a-z]+)\/(\d+)$/) ?? []
	return section && VISUALS[section] ? `${VISUALS[section]}-${id}` : null
}

/** La clé `data-visual` de l'objet qu'on ouvre, sinon de celui qu'on quitte. */
export function sharedVisual(from: string, to: string): string | null {
	return visualOf(to) ?? visualOf(from)
}
