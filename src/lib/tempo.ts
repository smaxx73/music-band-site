/**
 * Tempo d'un morceau (sa fiche) et tempo mesuré d'une prise (`scripts/music/tempo.py`).
 *
 * La fiche connaît quatre cas : rien de défini, un tempo, plusieurs (combien, et au besoin
 * celui du départ), ou un tempo volontairement variable.
 */

/** Ce qu'un métronome joue utilement. Au-delà, c'est une faute de frappe ; la base porte la même borne. */
export const TEMPO_MIN_BPM = 20
export const TEMPO_MAX_BPM = 300
export const TEMPO_MIN_COUNT = 2
export const TEMPO_MAX_COUNT = 9

/** Courts : le sélecteur de la fiche tient sur une demi-largeur de téléphone. */
export const TEMPO_KIND_LABELS = {
	fixed: 'Un seul',
	multiple: 'Plusieurs',
	variable: 'Variable'
} as const
export type TempoKind = keyof typeof TEMPO_KIND_LABELS

export type SongTempo = {
	tempo_kind: TempoKind | null
	/** Le tempo, ou celui du départ quand il y en a plusieurs. */
	tempo_bpm: number | null
	tempo_count: number | null
}

export type TakeTempo =
	| { kind: 'unknown' }
	| {
			kind: 'steady' | 'variable'
			bpm: number
			low: number
			high: number
			/** La même pulsation comptée autrement (par deux, par trois). */
			also: number[]
	  }
	| {
			kind: 'multiple'
			bpm: number
			low: number
			high: number
			also: number[]
			/** Les tempi distincts, dans l'ordre où on les joue. */
			tempi: number[]
			sections: { start_s: number; end_s: number; tempo: number }[]
	  }

function whole(raw: unknown): number | null {
	if (raw === null || raw === undefined || raw === '') return null
	const text = String(raw).trim()
	return text === '' ? null : /^\d+$/.test(text) ? Number(text) : NaN
}

/** Tempo d'une fiche, relu depuis un formulaire ou l'API. Ce qui ne concerne pas le cas choisi est écarté. */
export function parseSongTempo(
	rawKind: unknown,
	rawBpm: unknown,
	rawCount: unknown
): { ok: true; tempo: SongTempo } | { ok: false; error: string } {
	const bpm = whole(rawBpm)
	const count = whole(rawCount)
	// Un tempo envoyé seul, par une page ouverte avant cette version, reste un tempo.
	const kind = rawKind === undefined && bpm !== null ? 'fixed' : rawKind || null
	if (kind === null) return { ok: true, tempo: { tempo_kind: null, tempo_bpm: null, tempo_count: null } }
	if (kind === 'variable') return { ok: true, tempo: { tempo_kind: kind, tempo_bpm: null, tempo_count: null } }
	if (kind !== 'fixed' && kind !== 'multiple') return { ok: false, error: 'Type de tempo invalide.' }
	if (kind === 'fixed' && bpm === null) return { ok: false, error: 'Indique le tempo du morceau, en BPM.' }
	if (bpm !== null && !(bpm >= TEMPO_MIN_BPM && bpm <= TEMPO_MAX_BPM))
		return { ok: false, error: `Tempo invalide (BPM, de ${TEMPO_MIN_BPM} à ${TEMPO_MAX_BPM}).` }
	if (kind === 'fixed') return { ok: true, tempo: { tempo_kind: kind, tempo_bpm: bpm, tempo_count: null } }
	if (count === null || !(count >= TEMPO_MIN_COUNT && count <= TEMPO_MAX_COUNT))
		return { ok: false, error: `Indique le nombre de tempi différents (de ${TEMPO_MIN_COUNT} à ${TEMPO_MAX_COUNT}).` }
	return { ok: true, tempo: { tempo_kind: kind, tempo_bpm: bpm, tempo_count: count } }
}

/** « 96 BPM », « 3 tempi », « Tempo variable » ; `null` quand rien n'est défini. */
export function songTempoLabel(song: SongTempo): string | null {
	if (song.tempo_kind === 'variable') return 'Tempo variable'
	if (song.tempo_kind === 'multiple') return `${song.tempo_count} tempi`
	return song.tempo_bpm ? `${song.tempo_bpm} BPM` : null
}

/** Ce qu'une prise montre de son tempo, en peu de place ; `null` quand il n'y a rien à dire. */
export function takeTempoLabel(tempo: TakeTempo | null | undefined): string | null {
	if (!tempo || tempo.kind === 'unknown') return null
	if (tempo.kind === 'variable') return 'Tempo variable'
	if (tempo.kind === 'multiple') return `${tempo.tempi.length} tempi`
	return `${Math.round(tempo.bpm)} BPM`
}

/** Écart d'une prise à la fiche, quand les deux ont un seul tempo : « 3 BPM plus vite ». */
export function tempoGap(tempo: TakeTempo, song: SongTempo): string | null {
	if (tempo.kind !== 'steady' || song.tempo_kind !== 'fixed' || !song.tempo_bpm) return null
	const gap = Math.round(tempo.bpm) - song.tempo_bpm
	return gap === 0 ? 'au tempo de la fiche' : `${Math.abs(gap)} BPM plus ${gap > 0 ? 'vite' : 'lentement'}`
}

/**
 * Les tempos à proposer pour la fiche : celui qu'on a mesuré, puis la même pulsation comptée
 * autrement. Aucune mesure ne dit si l'on bat 84 ou 168 : c'est au membre de choisir.
 */
export function tempoChoices(tempo: TakeTempo): number[] {
	if (tempo.kind !== 'steady') return []
	const values = [tempo.bpm, ...tempo.also, tempo.bpm / 2, tempo.bpm * 2].map(Math.round)
	return values.filter((v, i) => v >= 40 && v <= 240 && values.findIndex((w) => Math.abs(w - v) <= 1) === i)
}

/** Ce que disent ensemble les prises à un seul tempo d'un morceau ; `null` sans aucune. */
export function measuredRange(takes: { tempo_analysis?: TakeTempo | null }[]) {
	const values = takes.flatMap((t) => (t.tempo_analysis?.kind === 'steady' ? [Math.round(t.tempo_analysis.bpm)] : []))
	return values.length ? { count: values.length, low: Math.min(...values), high: Math.max(...values) } : null
}
