// Place de la barre réduite du lecteur d'une prise, choisie par chacun. Collée en haut, elle
// peut cacher ce qu'on lit juste dessous ; en bas ou repliée en pastille, elle s'efface.
// Par navigateur, comme le choix « Afficher » d'une feuille : un confort de lecture, pas une donnée.
const KEY = 'band_recording_minibar'

export type MiniBarPosition = 'top' | 'bottom'
export type MiniBarPrefs = { position: MiniBarPosition; collapsed: boolean }

export const DEFAULT_MINIBAR_PREFS: MiniBarPrefs = { position: 'top', collapsed: false }

export function loadMiniBarPrefs(): MiniBarPrefs {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<MiniBarPrefs> | null
		return {
			position: raw?.position === 'bottom' ? 'bottom' : 'top',
			collapsed: raw?.collapsed === true
		}
	} catch {
		return { ...DEFAULT_MINIBAR_PREFS }
	}
}

export function saveMiniBarPrefs(prefs: MiniBarPrefs) {
	try {
		localStorage.setItem(KEY, JSON.stringify(prefs))
	} catch {
		// Sans stockage (navigation privée), le choix vaut pour la page ouverte.
	}
}
