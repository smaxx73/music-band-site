// Grille ou liste, pour les pages qui rassemblent des objets (playlists, setlists, morceaux).
// Un choix par page, gardé dans le navigateur : on parcourt des playlists à leur pochette et
// une centaine de morceaux en liste.

export type LibraryView = 'grid' | 'list'

export class LibraryViewChoice {
	#key: string
	view = $state<LibraryView>('grid')

	constructor(page: string, initial: LibraryView) {
		this.#key = `band_view_${page}`
		this.view = initial
	}

	/** À appeler dans `onMount` : le serveur ne connaît pas le choix gardé. */
	restore() {
		try {
			const saved = localStorage.getItem(this.#key)
			if (saved === 'grid' || saved === 'list') this.view = saved
		} catch { /* Stockage refusé : la vue par défaut suffit. */ }
	}

	set(view: LibraryView) {
		this.view = view
		try { localStorage.setItem(this.#key, view) } catch { /* Le choix vaut pour cette visite. */ }
	}
}
