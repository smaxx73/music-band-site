// Pistes séparées d'une prise : ce que partagent l'écran et le serveur. Calcul seul, sans son.

export const STEMS = ['vocals', 'drums', 'bass', 'other'] as const
export type Stem = (typeof STEMS)[number]

export const STEM_LABELS: Record<Stem, string> = {
	vocals: 'Voix',
	drums: 'Batterie',
	bass: 'Basse',
	other: 'Autres instruments'
}

export function isStem(value: string): value is Stem {
	return (STEMS as readonly string[]).includes(value)
}

/** Ce que rend `GET /api/recordings/[id]/stems`. */
export type StemsState = {
	/** `none` : rien de demandé, ou un son qui a changé depuis. */
	state: 'none' | 'queued' | 'running' | 'done' | 'failed'
	/** Part faite du calcul, de 0 à 1. */
	progress: number
	error: string | null
	requested_by: string | null
	/** Taille de chaque piste, en octets : toutes la même. 0 tant qu'il n'y a rien à lire. */
	bytes: number
	/** À mettre dans l'URL des pistes, pour que le navigateur puisse les garder. */
	version: number
}

// --- Réglages d'écoute ---

export type StemSetting = { level: number; muted: boolean; solo: boolean }
export type StemMix = Record<Stem, StemSetting>

export function defaultMix(): StemMix {
	return Object.fromEntries(STEMS.map((stem) => [stem, { level: 1, muted: false, solo: false }])) as StemMix
}

/** Volume réel de chaque piste : une seule écoutée isolément fait taire celles qui ne le sont pas. */
export function gainsOf(mix: StemMix): Record<Stem, number> {
	const alone = STEMS.some((stem) => mix[stem].solo)
	return Object.fromEntries(
		STEMS.map((stem) => [stem, mix[stem].muted || (alone && !mix[stem].solo) ? 0 : mix[stem].level])
	) as Record<Stem, number>
}

/** Rien n'est changé : autant écouter la prise elle-même, que la séparation abîme un peu. */
export function isUntouched(mix: StemMix): boolean {
	const gains = gainsOf(mix)
	return STEMS.every((stem) => gains[stem] === 1)
}

// --- Découpe des fichiers ---
//
// Quatre mp3 entiers décodés prendraient 400 Mo : un téléphone n'y tient pas. On les demande par
// morceaux. `separate.py` les encode pour cela : trames de taille fixe, décodables seules.

export const STEM_RATE = 48000
export const FRAME_BYTES = 480
const FRAME_SAMPLES = 1152
const CHUNK_FRAMES = 420
/** Durée d'un morceau, en secondes. */
export const CHUNK_S = (CHUNK_FRAMES * FRAME_SAMPLES) / STEM_RATE
/** Fondu entre deux morceaux qui se suivent, en secondes. */
export const FADE_S = 0.01
// Trames en plus de chaque côté : le décodeur se met en route sur les premières, le fondu mord sur
// les dernières.
const LEAD_FRAMES = 4
const TAIL_FRAMES = 4
// Retard propre au mp3, encodage et décodage compris : mesuré, et le même pour les quatre pistes.
const CODEC_DELAY = 1105

export function stemsDuration(bytes: number): number {
	return (Math.floor(bytes / FRAME_BYTES) * FRAME_SAMPLES) / STEM_RATE
}

export function chunkCount(bytes: number): number {
	return Math.ceil(Math.floor(bytes / FRAME_BYTES) / CHUNK_FRAMES)
}

export function chunkAt(seconds: number, bytes: number): number {
	return Math.max(0, Math.min(chunkCount(bytes) - 1, Math.floor(seconds / CHUNK_S)))
}

export type Chunk = {
	/** Octets à demander, bornes comprises (`Range`). */
	from: number
	to: number
	/** Instant de la prise où tombe la première valeur décodée. */
	startsAt: number
}

export function chunkRange(index: number, bytes: number): Chunk {
	const frames = Math.floor(bytes / FRAME_BYTES)
	const first = Math.max(0, index * CHUNK_FRAMES - LEAD_FRAMES)
	const last = Math.min(frames, (index + 1) * CHUNK_FRAMES + TAIL_FRAMES)
	return {
		from: first * FRAME_BYTES,
		to: last * FRAME_BYTES - 1,
		startsAt: (first * FRAME_SAMPLES - CODEC_DELAY) / STEM_RATE
	}
}
