// Relectures de tout le catalogue, lancées depuis /admin/analyses : types et temps restant.

export const SWEEP_KINDS = ['chords', 'tempo', 'completeness'] as const
export type SweepKind = (typeof SWEEP_KINDS)[number]
export const isSweepKind = (value: unknown): value is SweepKind => SWEEP_KINDS.includes(value as SweepKind)

export type Sweep = {
	state: 'running' | 'paused' | 'done'
	total: number
	done: number
	failed: number
	spent_s: number
	error: string | null
	requested_by: string | null
	started_at: string
	finished_at: string | null
}

/** Temps restant d'après le rythme tenu jusqu'ici, `null` tant qu'il est trop tôt pour le dire. */
export function remainingSeconds({ total, done, spent_s }: Pick<Sweep, 'total' | 'done' | 'spent_s'>): number | null {
	return done >= 3 && done < total ? (spent_s / done) * (total - done) : null
}

/** « environ 35 min », « environ 2 h 10 » : à cinq minutes près dès dix minutes, le rythme varie d'une prise à l'autre. */
export function roughDuration(seconds: number): string {
	const minutes = Math.ceil(seconds / 60)
	if (minutes <= 1) return 'environ une minute'
	const rounded = minutes < 10 ? minutes : Math.round(minutes / 5) * 5
	const rest = rounded % 60
	return rounded < 60 ? `environ ${rounded} min` : `environ ${Math.floor(rounded / 60)} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`
}
