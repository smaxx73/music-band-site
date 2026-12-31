// Analyses des prises, vues et lancées depuis /admin/analyses : ce qui existe, ce qui est fait, ce qu'on demande.

export const ANALYSIS_KINDS = ['chords', 'tempo', 'completeness', 'grid', 'stems'] as const
export type AnalysisKind = (typeof ANALYSIS_KINDS)[number]
export const isAnalysisKind = (value: unknown): value is AnalysisKind => ANALYSIS_KINDS.includes(value as AnalysisKind)

export const ANALYSIS_LABELS: Record<AnalysisKind, string> = {
	chords: 'Accords entendus', tempo: 'Tempo', completeness: 'Complétude', grid: 'Analyse de la prise', stems: 'Pistes séparées'
}
/** Celles qui se font sur chaque nouvelle prise, et celles qui attendent qu'on les demande. */
export const ANALYSIS_MODES: { label: string; kinds: readonly AnalysisKind[] }[] = [
	{ label: 'D’office', kinds: ['chords', 'tempo', 'completeness'] },
	{ label: 'À la demande', kinds: ['grid', 'stems'] }
]
export const ANALYSIS_HINTS: Record<AnalysisKind, string> = {
	chords: 'D’office sur chaque nouvelle prise.',
	tempo: 'D’office sur chaque nouvelle prise.',
	completeness: 'D’office sur chaque nouvelle prise.',
	grid: 'À la demande. Mesures, accords et sections, à relire par le groupe.',
	stems: 'À la demande. Le plus long, et environ 5 Mo par minute de musique.'
}

/** `old` : faite par un calcul remplacé depuis. `none` : cette prise ne s'y prête pas (vidéo seule, trop longue). */
export type AnalysisStatus = 'done' | 'old' | 'todo' | 'failed' | 'busy' | 'none'
export type Statuses = Record<AnalysisKind, AnalysisStatus>
export const isMissing = (status: AnalysisStatus) => status !== 'done' && status !== 'none'

/** `old`, parmi `missing` : une analyse existe, d'un calcul remplacé depuis. */
export type Tally = { done: number; missing: number; old: number }
export type Tallies = Record<AnalysisKind, Tally>
export function tally(takes: Statuses[]): Tallies {
	const count = (kind: AnalysisKind): Tally => ({
		done: takes.filter((take) => take[kind] === 'done').length,
		missing: takes.filter((take) => isMissing(take[kind])).length,
		old: takes.filter((take) => take[kind] === 'old').length
	})
	return Object.fromEntries(ANALYSIS_KINDS.map((kind) => [kind, count(kind)])) as Tallies
}
export function addTallies(rows: Tallies[], kind: AnalysisKind): Tally {
	return rows.reduce((sum, { [kind]: { done, missing, old } }) => ({ done: sum.done + done, missing: sum.missing + missing, old: sum.old + old }),
		{ done: 0, missing: 0, old: 0 })
}

export type Level = 'groups' | 'songs' | 'takes'
/** `limit` : pas plus de prises que cela, les plus récentes. */
export type Scope = { level: Level; ids: number[]; limit?: number }

/** Ce que l'admin d'un groupe lance lui-même : le reste se fait d'office. */
export const GROUP_KINDS = ['grid', 'stems'] as const satisfies readonly AnalysisKind[]
/** Le serveur est commun : séparer un groupe entier prendrait des heures. */
export const GROUP_STEMS_LIMIT = 20

export const PRIORITIES = [
	{ value: 0, label: 'Basse', hint: 'Avec ce que le serveur a de libre.' },
	{ value: 1, label: 'Normale', hint: 'Avant les lancements en priorité basse.' },
	{ value: 2, label: 'Haute', hint: 'Avant tous les autres, sans ménager le serveur.' }
] as const
export type Priority = 0 | 1 | 2
export const parsePriority = (value: unknown): Priority | null => {
	const priority = typeof value === 'string' && /^[0-2]$/.test(value) ? Number(value) : value
	return priority === 0 || priority === 1 || priority === 2 ? priority : null
}

/** Un lancement, tel que la page le montre. */
export type Batch = {
	id: number
	kind: AnalysisKind
	label: string
	redo: boolean
	priority: Priority
	state: 'scheduled' | 'running' | 'paused' | 'done'
	run_at: string | null
	total: number
	done: number
	failed: number
	spent_s: number
	error: string | null
	requested_by: string | null
	/** Lancé par qui regarde. */
	mine: boolean
	finished_at: string | null
	/** La prise, ou le morceau, en train d'être calculé ; `null` s'il attend son tour. */
	current: string | null
}

export type Launch = { kinds: AnalysisKind[]; scope: Scope; redo: boolean; priority: Priority; runAt: Date | null }
const MAX_IDS = 2000
const YEAR_MS = 366 * 24 * 60 * 60 * 1000

/** Le formulaire « Analyser », vérifié. */
export function parseLaunch(form: FormData, now = new Date()): { launch: Launch } | { error: string } {
	const kinds = ANALYSIS_KINDS.filter((kind) => form.getAll('kind').includes(kind))
	if (!kinds.length) return { error: 'Choisis au moins une analyse.' }
	const level = form.get('level')
	if (level !== 'groups' && level !== 'songs' && level !== 'takes') return { error: 'Sélection inconnue.' }
	const ids = [...new Set(String(form.get('ids') ?? '').split(',').map(Number))]
	if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => Number.isSafeInteger(id) && id > 0)) return { error: 'Sélection vide ou illisible.' }
	const priority = parsePriority(form.get('priority'))
	if (priority === null) return { error: 'Priorité inconnue.' }
	const when = String(form.get('run_at') ?? '')
	const runAt = when ? new Date(when) : null
	if (runAt && !(runAt.getTime() > now.getTime())) return { error: 'Choisis une heure à venir.' }
	if (runAt && runAt.getTime() - now.getTime() > YEAR_MS) return { error: 'Choisis une date dans l’année.' }
	return { launch: { kinds, scope: { level, ids }, redo: form.get('redo') === '1', priority, runAt } }
}

const DAY_MS = 24 * 60 * 60 * 1000
/** Le même, tel que l'admin d'un groupe y a droit : ce qui manque, en priorité basse, maintenant ou cette nuit. */
export function parseGroupLaunch(form: FormData, now = new Date()): { launch: Launch } | { error: string } {
	const read = parseLaunch(form, now)
	if ('error' in read) return read
	const { launch } = read
	if (!launch.kinds.every((kind) => (GROUP_KINDS as readonly AnalysisKind[]).includes(kind))) return { error: 'Cette analyse se fait d’office.' }
	if (launch.scope.level === 'groups') return { error: 'Sélection inconnue.' }
	if (launch.runAt && launch.runAt.getTime() - now.getTime() > DAY_MS) return { error: 'Choisis maintenant ou cette nuit.' }
	return { launch: { ...launch, redo: false, priority: 0 } }
}

/** La prochaine fois qu'il sera 2 h du matin, à l'heure de l'appareil. */
export function nextNight(now = new Date()): Date {
	const night = new Date(now)
	night.setHours(2, 0, 0, 0)
	if (night <= now) night.setDate(night.getDate() + 1)
	return night
}

/** Secondes par prise relevées sur le serveur, tant qu'aucun lancement n'en dit plus. */
export const USUAL_PACE: Record<AnalysisKind, number> = { chords: 11, tempo: 3, completeness: 3, grid: 9, stems: 110 }

/** Temps restant d'après le rythme tenu jusqu'ici, `null` tant qu'il est trop tôt pour le dire. */
export function remainingSeconds({ total, done, spent_s }: Pick<Batch, 'total' | 'done' | 'spent_s'>): number | null {
	return done >= 3 && done < total && spent_s > 0 ? (spent_s / done) * (total - done) : null
}

/** « environ 35 min », « environ 2 h 10 » : à cinq minutes près dès dix minutes, le rythme varie d'une prise à l'autre. */
export function roughDuration(seconds: number): string {
	const minutes = Math.ceil(seconds / 60)
	if (minutes <= 1) return 'environ une minute'
	const rounded = minutes < 10 ? minutes : Math.round(minutes / 5) * 5
	const rest = rounded % 60
	return rounded < 60 ? `environ ${rounded} min` : `environ ${Math.floor(rounded / 60)} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`
}
