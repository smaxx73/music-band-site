// Accords entendus dans une prise, tels que les écrit scripts/music/chords.py.

/** Début en secondes, et l'accord (« B », « Bm », ou « B° » diminué, « B5 » sans tierce nette) ; `null` là où rien ne joue. */
export type HeardChord = [at: number, name: string | null]

export type ChordSpan = { at: number; end: number; name: string | null }

/** Chaque accord avec sa fin : celle du suivant, ou de la prise. */
export function chordSpans(chords: HeardChord[], duration: number): ChordSpan[] {
	return chords.map(([at, name], i) => ({ at, name, end: chords[i + 1]?.[0] ?? Math.max(duration, at) }))
}

/** Rang de l'accord en cours, -1 avant le premier. */
export function chordIndexAt(chords: HeardChord[], time: number): number {
	let low = 0
	let high = chords.length
	while (low < high) {
		const middle = (low + high) >> 1
		if (chords[middle][0] <= time) low = middle + 1
		else high = middle
	}
	return low - 1
}

/** Une prise sans rien de reconnu (parole, fichier illisible) n'a pas d'accords à montrer. */
export const hasHeardChords = (chords: HeardChord[] | null | undefined): chords is HeardChord[] =>
	!!chords?.some(([, name]) => name)
