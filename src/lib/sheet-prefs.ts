import type { Instrument } from './chord-shapes'
import type { SheetView } from './chordpro'

/**
 * Comment chacun lit les feuilles : réglages du lecteur, pas de la feuille, gardés dans ce navigateur.
 * L'onglet « Feuille » et l'écran « Jouer » partagent les mêmes.
 */
export type SheetPrefs = {
	view: SheetView
	columns: number
	/** Rang dans SHEET_SCALES. */
	scale: number
	/** Rang dans SCROLL_SPEEDS (sheet-scroll.svelte.ts). */
	speed: number
	dark: boolean
	instrument: Instrument | ''
	/** « Jouer » s'ouvre sans prise : la tablette de répétition, à la différence de l'ordinateur de la maison. */
	alone: boolean
}

export const SHEET_SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3]
export const MAX_COLUMNS = 4
const KEY = 'sheet-stage'

const stored = (): Record<string, unknown> => {
	try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} }
}

/** Ce qui a été choisi, et se lit encore. */
export function readSheetPrefs(): Partial<SheetPrefs> {
	const { view, columns, scale, speed, dark, instrument, alone } = stored()
	const within = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined
	const prefs: Partial<SheetPrefs> = {
		view: view === 'all' || view === 'lyrics' || view === 'chords' || view === 'grid' ? view : undefined,
		columns: within(columns, 1, MAX_COLUMNS),
		scale: within(scale, 0, SHEET_SCALES.length - 1),
		speed: within(speed, 0, 7),
		dark: typeof dark === 'boolean' ? dark : undefined,
		instrument: instrument === '' || instrument === 'guitar' || instrument === 'keyboard' ? instrument : undefined,
		alone: typeof alone === 'boolean' ? alone : undefined
	}
	return Object.fromEntries(Object.entries(prefs).filter(([, value]) => value !== undefined))
}

export function saveSheetPrefs(change: Partial<SheetPrefs>) {
	try { localStorage.setItem(KEY, JSON.stringify({ ...stored(), ...change })) } catch { /* navigation privée : rien à garder */ }
}
