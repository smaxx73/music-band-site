import { access, mkdir, readdir, rm, stat, unlink, writeFile, readFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import sql from './db'
import { detectSilences, extractPeaks, getExactDuration, LEVEL_WINDOW_S, measureLevels, roundPeaks, type Silence } from './ffmpeg'
import { splitAtTrim } from './trim-segments'
import {
	MIN_SEGMENT_LENGTH_S,
	SPLIT_BOUNDS,
	SPLIT_DEFAULTS,
	type AudioImport,
	type AudioSegment,
	type AudioTrim,
	type SplitParams
} from '$lib/types'

/**
 * Zone de transit des outils audio d'après upload.
 *
 * Un import est un fichier déjà déposé mais pas encore devenu des prises. Ses octets
 * n'habitent volontairement PAS `AUDIO_DIR` : ce dossier est celui des prises validées,
 * exposé sous `/audio/`, où l'accès s'autorise par l'id de la prise. Un fichier que
 * personne n'a encore validé n'a pas cet id et n'a rien à y faire. Le répertoire temporaire
 * du conteneur convient : un import ne vit que le temps de sa rétention (`RETENTION_MS`),
 * et une recréation du conteneur qui l'emporterait ne perd rien de validé.
 *
 * Chaque import tient en deux fichiers :
 * - **la source**, conservée intacte, recadrée ou non avant l'envoi, dans laquelle les
 *   prises seront taillées ;
 * - **un proxy** léger (mono 22 kHz), sur lequel tout le travail se fait — détection des
 *   blancs, forme d'onde, préécoute. Décoder une heure d'audio à chaque relance
 *   d'analyse, ou la transférer au navigateur pour une écoute de cinq secondes, n'a
 *   aucune raison de se payer au tarif de l'original.
 *
 * Les deux partagent la même échelle de temps : une borne trouvée sur le proxy vaut
 * pour l'original (voir `createProxy`).
 *
 * Un import vise un groupe (les passages deviennent des prises d'une session) ou l'espace
 * perso de son déposant (`group_id` NULL : les passages deviennent des enregistrements
 * perso). La zone de transit et l'écran de découpe sont les mêmes ; seule la validation
 * diffère (`api/imports/[id]/split`).
 */
const IMPORTS_DIR = join(tmpdir(), 'band-imports')

/**
 * Durée de vie d'un import, découpe validée ou non.
 *
 * Une découpe validée ne détruit pas l'original : il reste une semaine, ce qui laisse le
 * temps de s'apercevoir à la répétition suivante qu'un segment en contenait deux et de
 * refaire la découpe sans renvoyer le fichier. Une seule règle pour tous les imports —
 * un abandon explicite, lui, supprime tout de suite.
 */
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Les fichiers sans ligne en base sont des restes (conteneur redémarré en plein dépôt).
 * Fenêtre volontairement plus longue que la rétention : une ligne vivante garde toujours
 * ses fichiers, c'est la suppression de la ligne qui emporte les octets.
 */
const ORPHAN_AFTER_MS = RETENTION_MS + 24 * 60 * 60 * 1000

/** Nombre de points de la forme d'onde de survol affichée sur l'écran de découpe. */
const OVERVIEW_POINTS = 600

/**
 * L'original, tel que déposé. Sans extension à dessein : ffmpeg reconnaît le format au
 * contenu, et un nom construit à partir de celui du navigateur n'aurait rien à faire ici.
 */
export function sourcePath(id: string): string {
	return join(IMPORTS_DIR, `${id}.src`)
}

/** Le proxy de travail — analyse, forme d'onde, préécoute. */
export function proxyPath(id: string): string {
	return join(IMPORTS_DIR, `${id}.proxy.mp3`)
}

function peaksPath(id: string): string {
	return join(IMPORTS_DIR, `${id}.peaks.json`)
}

export async function ensureImportsDir(): Promise<void> {
	await mkdir(IMPORTS_DIR, { recursive: true })
}

/**
 * Lit les réglages depuis une query string. Parcourt les clés connues plutôt que de les
 * énumérer à la main : ajouter un réglage ne peut pas se faire à moitié, et un curseur
 * branché à l'écran mais oublié ici resterait silencieusement sans effet.
 */
export function paramsFromQuery(search: URLSearchParams): SplitParams {
	const raw: Partial<Record<keyof SplitParams, unknown>> = {}
	for (const key of Object.keys(SPLIT_DEFAULTS) as (keyof SplitParams)[]) {
		raw[key] = search.get(key)
	}
	return normalizeParams(raw)
}

/** Ramène chaque paramètre dans ses bornes — un réglage arrive du client. */
export function normalizeParams(raw: Partial<Record<keyof SplitParams, unknown>>): SplitParams {
	const clamp = (key: keyof SplitParams): number => {
		// `Number(null)` vaut 0 : un paramètre absent serait sinon pris pour un réglage
		// extrême au lieu de retomber sur la valeur par défaut.
		const given = raw[key]
		if (given === null || given === undefined || given === '') return SPLIT_DEFAULTS[key]
		const value = Number(given)
		if (!Number.isFinite(value)) return SPLIT_DEFAULTS[key]
		const { min, max } = SPLIT_BOUNDS[key]
		return Math.min(Math.max(value, min), max)
	}
	return {
		threshold_db: Math.round(clamp('threshold_db')),
		min_silence_s: Math.round(clamp('min_silence_s') * 10) / 10,
		min_segment_s: Math.round(clamp('min_segment_s')),
		pad_s: Math.round(clamp('pad_s') * 100) / 100,
		talk_drop_db: Math.round(clamp('talk_drop_db'))
	}
}

/**
 * Complémentaire des silences dans `[0, duration]` : ce qui reste, c'est du son.
 * Fonction pure, séparée de ffmpeg pour rester lisible et vérifiable à la main.
 */
export function segmentsFromSilences(
	silences: Silence[],
	duration: number,
	minSegmentS: number,
	padS: number
): AudioSegment[] {
	const segments: AudioSegment[] = []
	let cursor = 0
	let padBefore = 0

	const push = (start: number, end: number, padAfter: number) => {
		const from = Math.max(0, start - padBefore)
		const to = Math.min(duration, end + padAfter)
		if (to - from >= minSegmentS && to > from) {
			segments.push({ start_s: round(from), end_s: round(to) })
		}
	}

	for (const silence of silences) {
		const gap = (silence.end ?? duration) - silence.start
		// Jamais plus de la moitié du blanc de chaque côté : deux segments voisins ne
		// peuvent pas se recouvrir, sans quoi un même passage finirait dans deux prises.
		// Passé cette limite, la marge revient exactement à couper au centre du blanc.
		const pad = Math.min(padS, gap / 2)

		if (silence.start > cursor) push(cursor, silence.start, pad)
		// Un silence non refermé court jusqu'à la fin du fichier : plus rien après lui.
		if (silence.end === null) return segments
		cursor = Math.max(cursor, silence.end)
		padBefore = pad
	}

	// Fin de fichier : aucun blanc à emprunter au-delà.
	if (cursor < duration) push(cursor, duration, 0)
	return segments
}

/** Médiane glissante sur `width` fenêtres (impair) : un éclat de rire ne coupe pas une discussion. */
function medianSmooth(values: number[], width: number): number[] {
	const half = Math.floor(width / 2)
	return values.map((_, i) => {
		const slice = values.slice(Math.max(0, i - half), i + half + 1).sort((a, b) => a - b)
		return slice[Math.floor(slice.length / 2)]
	})
}

/**
 * Passages nettement plus faibles que le jeu du groupe : de la discussion entre deux
 * morceaux, que `silencedetect` prend pour du son. Le niveau de jeu est déduit du fichier
 * (75ᵉ percentile des fenêtres au-dessus du seuil de silence) plutôt que fixé, car il
 * dépend de la place du micro. Même contrat que `silencedetect` : des blancs d'au moins
 * `minSilenceS`.
 */
export function quietSilences(
	levels: number[],
	thresholdDb: number,
	dropDb: number,
	minSilenceS: number
): Silence[] {
	if (dropDb <= 0) return []
	const sounding = levels.filter((l) => l > thresholdDb).sort((a, b) => a - b)
	if (sounding.length === 0) return []
	const playLevel = sounding[Math.floor(sounding.length * 0.75)]
	const limit = playLevel - dropDb

	const smooth = medianSmooth(levels, 5)
	const silences: Silence[] = []
	let runStart: number | null = null
	const close = (endIndex: number) => {
		if (runStart === null) return
		const start = runStart * LEVEL_WINDOW_S
		const end = endIndex * LEVEL_WINDOW_S
		if (end - start >= minSilenceS) silences.push({ start, end })
		runStart = null
	}
	smooth.forEach((level, i) => {
		if (level < limit) runStart ??= i
		else close(i)
	})
	close(smooth.length)
	return silences
}

/** Réunit deux listes de blancs en une seule, sans chevauchement, dans l'ordre. */
export function mergeSilences(a: Silence[], b: Silence[], duration: number): Silence[] {
	const sorted = [...a, ...b]
		.map((s) => ({ start: s.start, end: s.end ?? duration }))
		.sort((x, y) => x.start - y.start)
	const merged: { start: number; end: number }[] = []
	for (const s of sorted) {
		const last = merged[merged.length - 1]
		if (last && s.start <= last.end) last.end = Math.max(last.end, s.end)
		else merged.push({ ...s })
	}
	// Un blanc qui court jusqu'à la fin reste « non refermé », comme le rend ffmpeg.
	return merged.map((s) => ({ start: s.start, end: s.end >= duration ? null : s.end }))
}

/**
 * Blancs entre deux morceaux enchaînés, pour la détection musicale : elle lisse sur
 * plusieurs secondes et enjambe une pause courte. Seuil purement relatif au niveau de jeu :
 * une vraie pause garde le bruit de la salle, que `silencedetect` à −40 dB ne voit pas, et
 * un enregistrement faible serait coupé partout par un seuil fixe. Plus strict que la
 * découpe par volume (26 dB au lieu de 18), qui prend une intro calme pour une discussion.
 * Calibré sur trois répétitions et 68 prises réelles.
 */
export async function musicBlanks(path: string): Promise<[number, number][]> {
	const levels = await measureLevels(path)
	return quietSilences(levels, -70, 26, 2).map((s) => [s.start, s.end ?? levels.length * LEVEL_WINDOW_S])
}

function round(seconds: number): number {
	return Math.round(seconds * 100) / 100
}

// ─── Cycle de vie ─────────────────────────────────────────────────────────

export type CreateImportInput = {
	/** NULL = découpe vers l'espace perso : les passages n'entrent dans aucun groupe. */
	groupId: number | null
	userId: number
	sessionId: number | null
	fileName: string
	/** Type de l'original, tel que déposé — l'original est ce qui sera taillé. */
	sourceMime: string | null
	fileHash: string
	/** L'original et son proxy sont déjà écrits dans la zone de transit. */
	id: string
	durationS: number | null
	/** Recadrage fait avant l'envoi : voir `splitAtTrim`. */
	trim: AudioTrim | null
}

const IMPORT_COLUMNS = sql`id, group_id, session_id, file_name, source_mime, duration_s, trim_start_s, trim_end_s, consumed_at, created_at`

export async function createImport(input: CreateImportInput): Promise<AudioImport> {
	const [row] = await sql<AudioImport[]>`
		INSERT INTO audio_imports (id, group_id, user_id, session_id, file_name, source_mime, file_hash, duration_s, trim_start_s, trim_end_s)
		VALUES (${input.id}, ${input.groupId}, ${input.userId}, ${input.sessionId},
		        ${input.fileName}, ${input.sourceMime}, ${input.fileHash}, ${input.durationS},
		        ${input.trim?.startS ?? null}, ${input.trim?.endS ?? null})
		RETURNING ${IMPORT_COLUMNS}
	`
	return row
}

/** Qui demande l'import : son déposant, avec le groupe actif que `hooks.server.ts` a validé. */
export type ImportRequester = { id: number; current_group_id: number | null }

/**
 * Charge un import en vérifiant qu'il appartient bien à celui qui le demande.
 * Un import est personnel : il n'est visible que de son déposant — et, s'il vise un
 * groupe, seulement dans ce groupe-là. Rien n'est encore publié, personne d'autre n'a à
 * le voir. Un import destiné à l'espace perso se voit quel que soit le groupe actif,
 * comme l'espace lui-même.
 */
export async function loadImport(
	requester: ImportRequester,
	id: string
): Promise<AudioImport | null> {
	const row = await loadAnyImport(requester, id)
	// Une découpe déjà validée n'est plus un chantier ouvert : elle ne se ré-analyse et
	// ne se redécoupe qu'après avoir été explicitement reprise (`releaseImport`).
	return row && row.consumed_at === null ? row : null
}

/** Comme `loadImport`, mais voit aussi les découpes déjà validées encore en rétention. */
export async function loadAnyImport(
	requester: ImportRequester,
	id: string
): Promise<AudioImport | null> {
	if (!isUuid(id)) return null
	const [row] = await sql<AudioImport[]>`
		SELECT ${IMPORT_COLUMNS}
		FROM audio_imports
		WHERE id = ${id} AND user_id = ${requester.id}
		  AND (group_id IS NULL OR group_id = ${requester.current_group_id})
	`
	return row ?? null
}

/**
 * Les fichiers encore repris de l'utilisateur, proposés sur `/upload` (`groupId` : ceux du
 * groupe actif) et sur `/perso` (`null` : ceux destinés à l'espace perso). C'est la porte
 * d'entrée du rattrapage : sans elle, garder l'original une semaine ne servirait à rien.
 */
export async function listRecentImports(
	userId: number,
	groupId: number | null
): Promise<AudioImport[]> {
	const rows = await sql<AudioImport[]>`
		SELECT ${IMPORT_COLUMNS}
		FROM audio_imports
		WHERE user_id = ${userId} AND group_id IS NOT DISTINCT FROM ${groupId}
		ORDER BY created_at DESC
	`

	// Une ligne peut survivre à ses octets : la zone de transit vit dans le répertoire
	// temporaire, que la recréation du conteneur emporte. Proposer de reprendre un
	// fichier absent n'offrirait qu'un bouton qui échoue — on ne liste que le réel.
	const alive = await Promise.all(
		rows.map((row) =>
			access(sourcePath(row.id))
				.then(() => true)
				.catch(() => false)
		)
	)
	return rows.filter((_, i) => alive[i])
}

export function isUuid(value: string): boolean {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

/**
 * Verrou d'unicité de la découpe : la ligne est réclamée avant tout travail, pour
 * qu'un double clic ne crée pas deux séries de prises. Libéré si la découpe échoue.
 */
export async function claimImport(userId: number, id: string): Promise<boolean> {
	if (!isUuid(id)) return false
	const [row] = await sql<{ id: string }[]>`
		UPDATE audio_imports SET consumed_at = now()
		WHERE id = ${id} AND user_id = ${userId} AND consumed_at IS NULL
		RETURNING id
	`
	return Boolean(row)
}

/**
 * Rouvre un import : découpe échouée à mi-chemin, ou reprise volontaire d'une découpe
 * validée dont le résultat ne convient pas. Les prises déjà créées ne sont pas touchées —
 * l'utilisateur supprime celles qu'il ne garde pas, on ne défait rien dans son dos.
 */
export async function releaseImport(id: string): Promise<void> {
	await sql`UPDATE audio_imports SET consumed_at = NULL WHERE id = ${id}`.catch(() => {})
}

/** Efface la ligne et les octets — après découpe réussie ou abandon explicite. */
export async function discardImport(id: string): Promise<void> {
	await sql`DELETE FROM audio_imports WHERE id = ${id}`
	await Promise.all([
		unlink(sourcePath(id)).catch(() => {}),
		unlink(proxyPath(id)).catch(() => {}),
		unlink(peaksPath(id)).catch(() => {})
	])
}

// ─── Analyse ──────────────────────────────────────────────────────────────

export type ImportAnalysis = {
	params: SplitParams
	segments: AudioSegment[]
	duration_s: number
}

export async function analyzeImport(
	audioImport: Pick<AudioImport, 'id' | 'trim_start_s' | 'trim_end_s'>,
	params: SplitParams
): Promise<ImportAnalysis> {
	// Sur le proxy : même échelle de temps que l'original, pour une fraction du décodage.
	const path = proxyPath(audioImport.id)
	const duration = (await getExactDuration(path)) ?? 0
	const [silent, levels] = await Promise.all([
		detectSilences(path, {
			thresholdDb: params.threshold_db,
			minSilenceS: params.min_silence_s
		}),
		params.talk_drop_db > 0 ? measureLevels(path) : Promise.resolve([])
	])
	const silences = mergeSilences(
		silent,
		quietSilences(levels, params.threshold_db, params.talk_drop_db, params.min_silence_s),
		duration
	)
	const { trim_start_s: startS, trim_end_s: endS } = audioImport
	const trim = startS !== null && endS !== null ? { startS, endS } : null
	const segments = trim
		? splitAtTrim(segmentsFromSilences(silences, duration, MIN_SEGMENT_LENGTH_S, params.pad_s), trim, params.min_segment_s)
		: segmentsFromSilences(silences, duration, params.min_segment_s, params.pad_s)
	return { params, duration_s: round(duration), segments }
}

/**
 * Forme d'onde de survol du fichier en transit. Coûteuse sur une heure d'audio : le
 * résultat est gardé à côté du mp3, comme pour les prises (`peaks.ts`).
 */
export async function importPeaks(id: string): Promise<number[]> {
	try {
		// Arrondi à la lecture pour un cache d'avant l'arrondi, comme peaks.ts.
		return roundPeaks(JSON.parse(await readFile(peaksPath(id), 'utf-8')) as number[])
	} catch {
		const peaks = await extractPeaks(proxyPath(id), OVERVIEW_POINTS)
		if (peaks.length > 0) writeFile(peaksPath(id), JSON.stringify(peaks)).catch(() => {})
		return peaks
	}
}

// ─── Ménage ───────────────────────────────────────────────────────────────

/**
 * Balaye les imports abandonnés. Appelé au dépôt d'un nouveau fichier : pas de tâche
 * planifiée à faire vivre pour un volume aussi faible.
 * N'échoue jamais — le ménage ne doit pas empêcher un upload.
 */
export async function sweepStaleImports(): Promise<void> {
	try {
		const cutoff = new Date(Date.now() - RETENTION_MS)
		const stale = await sql<{ id: string }[]>`
			DELETE FROM audio_imports WHERE created_at < ${cutoff} RETURNING id
		`
		for (const row of stale) {
			await unlink(sourcePath(row.id)).catch(() => {})
			await unlink(proxyPath(row.id)).catch(() => {})
			await unlink(peaksPath(row.id)).catch(() => {})
		}

		// Fichiers sans ligne : restes d'un conteneur redémarré en cours d'import.
		const entries = await readdir(IMPORTS_DIR).catch(() => [] as string[])
		for (const entry of entries) {
			const full = join(IMPORTS_DIR, entry)
			const info = await stat(full).catch(() => null)
			if (info && Date.now() - info.mtimeMs > ORPHAN_AFTER_MS) {
				await rm(full, { force: true }).catch(() => {})
			}
		}
	} catch (err) {
		console.error('[imports] ménage', err)
	}
}
