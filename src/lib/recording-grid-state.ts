import type { GridV1 } from './recording-grid'

/** Une analyse demandée pour une prise. */
export type GridRun = {
	id: number
	state: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
	error: string | null
	meter: string
	bpm: number | null
	requested_by: string | null
	created_at: string
}

/** Ce que rend `GET /api/recordings/[id]/grid`. */
export type GridState = {
	source_version: string
	/** 0 : rien d'enregistré. À renvoyer telle quelle pour enregistrer. */
	revision: number
	grid: GridV1 | null
	/** Le son a changé depuis : les instants de la grille ne sont plus les bons. */
	stale: boolean
	updated_by: string | null
	updated_at: string | null
	run: GridRun | null
	/** Dernière proposition, si la grille enregistrée n'en vient pas déjà. */
	proposal: GridV1 | null
}
