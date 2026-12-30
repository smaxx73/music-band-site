import type { GridV1 } from './recording-grid'
import type { SongGridV1 } from './song-grid'
import type { TakesGrid } from './takes-grid'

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

/** La grille de référence du morceau, et d'où elle vient. */
export type SongReference = {
	grid: SongGridV1
	/** La prise d'origine, tant qu'elle existe et qu'elle est encore de ce morceau. */
	recording: { id: number; take: number; session_date: string } | null
	/** Version de la grille de cette prise au moment où elle a été validée. */
	revision: number
	validated_by_user_id: number | null
	validated_by: string | null
	validated_at: string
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
	song_id: number
	/** Grille de référence du morceau de cette prise. */
	reference: SongReference | null
	/** Les pistes de la prise ont été séparées depuis la dernière analyse, qui n'a pas pu s'en servir. */
	stems_unused: boolean
	/** Dernière proposition, si la grille enregistrée n'en vient pas déjà. */
	proposal: GridV1 | null
}

/** Ce que rend `GET /api/songs/[id]/takes-grid` : les prises d'un morceau, et ce qu'elles ont en commun. */
export type SongTakesState = {
	takes: { id: number; take: number; session_date: string; state: 'ready' | 'missing' | 'failed' }[]
	/** Analyse des prises en route. */
	job: { done: number; total: number; stopping: boolean } | null
	/** `null` : pas encore deux prises lues, ou une analyse est en route. */
	common: TakesGrid | null
}
