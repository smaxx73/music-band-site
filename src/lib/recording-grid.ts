/**
 * Grille d'une prise : ses mesures, ses accords et ses sections, calés sur le son.
 *
 * Millisecondes entières depuis le début du son écouté, intervalles [début, fin[. Les trous sont
 * permis : un silence n'a pas de mesure. Rien ici ne touche au réseau ni à la base ; chaque
 * retouche rend une nouvelle grille.
 */

export type Review = 'suggested' | 'edited' | 'approved'
export type Meter = { numerator: number; denominator: number }
export type GridChord = {
	offset_ms: number
	/** `null` = on ne sait pas, `N` = rien ne joue. */
	symbol: string | null
	review: Review
	/** Le second avis (Librosa) y entend une autre fondamentale. */
	alt?: string
}
export type Bar = {
	id: string
	start_ms: number
	end_ms: number
	/** `null` : passage sans pulsation nette. */
	meter: Meter | null
	/** `confirmed` : une borne posée à la main, qu'aucun recalage ne déplace. */
	timing: 'estimated' | 'uncertain' | 'free' | 'confirmed'
	chords: GridChord[]
}
export type Part = {
	id: string
	first_bar_id: string
	label: string
	/** `suggested` : proposée par l'analyse, personne ne l'a confirmée. */
	review: Review
	note?: string
	/** Passages que l'analyse trouve semblables : ils se nomment ensemble. */
	group?: string
}
export type GridV1 = {
	schema_version: 1
	duration_ms: number
	key: { symbol: string | null; review: Review }
	bars: Bar[]
	/** La fin d'une section est le début de la suivante, ou de la dernière mesure. */
	parts: Part[]
}

/** Ce que rend scripts/music/harmony.py. */
export type GridProposal = {
	duration_ms: number
	key: string | null
	/** `beats` : combien de temps, quand la mesure n'a pas la longueur des autres. */
	bars: { start_ms: number; end_ms: number; timing: Bar['timing']; beats?: number; chords: { offset_ms: number; symbol: string; alt?: string }[] }[]
	parts?: { start_ms: number; label: string; group: string }[]
}

/** `pulses` : ce qu'on bat. En 6/8, deux temps de trois croches. */
export const METERS = [
	{ label: '4/4', numerator: 4, denominator: 4, pulses: 4 },
	{ label: '3/4', numerator: 3, denominator: 4, pulses: 3 },
	{ label: '2/4', numerator: 2, denominator: 4, pulses: 2 },
	{ label: '5/4', numerator: 5, denominator: 4, pulses: 5 },
	{ label: '7/4', numerator: 7, denominator: 4, pulses: 7 },
	{ label: '6/8', numerator: 6, denominator: 8, pulses: 2 },
	{ label: '9/8', numerator: 9, denominator: 8, pulses: 3 },
	{ label: '12/8', numerator: 12, denominator: 8, pulses: 4 }
] as const
export const meterLabel = (meter: Meter) => `${meter.numerator}/${meter.denominator}`
export function meterFrom(label: unknown): Meter | null {
	const found = METERS.find((m) => m.label === label)
	return found ? { numerator: found.numerator, denominator: found.denominator } : null
}
export function pulsesOf(meter: Meter): number {
	return meter.denominator === 8 && meter.numerator % 3 === 0 && meter.numerator > 3 ? meter.numerator / 3 : meter.numerator
}

export const GRID_MAX_BARS = 3000
export const GRID_MAX_PARTS = 200
export const GRID_MAX_CHORDS = 16
export const PART_LABEL_MAX = 40
export const PART_NOTE_MAX = 200

/** Une notation que tout le monde relit : `F#m`, `Bb7`, `C/E`. */
const CHORD_SYMBOL = /^(?=.{1,16}$)[A-G][#b]?(?:maj|min|dim|aug|sus|add|alt|[mM0-9#b+°ø()-])*(?:\/[A-G][#b]?)?$/
// Les fiches du groupe s'écrivent souvent « La Fa#m Ré » : c'est la même chose.
const FRENCH: Record<string, string> = { do: 'C', ré: 'D', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' }

/** Ce qui est tapé, remis en forme : « f#m », « F♯m », « Fa#m » → `F#m`. `undefined` = illisible. */
export function parseChordSymbol(raw: string): string | null | undefined {
	const text = raw.trim().replace(/♯/g, '#').replace(/♭/g, 'b')
	if (!text || text === '?') return null
	if (/^(n|n\.?c\.?|–|-)$/i.test(text)) return 'N'
	const symbol = text.normalize('NFC').split('/').map((side) => {
		const letters = side.replace(/^(do|r[ée]|mi|fa|sol|la|si)/i, (name) => FRENCH[name.toLowerCase()])
		return letters.charAt(0).toUpperCase() + letters.slice(1)
	}).join('/')
	return CHORD_SYMBOL.test(symbol) ? symbol : undefined
}

export function showChord(symbol: string | null): string {
	if (symbol === null) return '?'
	if (symbol === 'N') return '–'
	return symbol.replace(/#/g, '♯').replace(/^([A-G])b/, '$1♭').replace(/\/([A-G])b/, '/$1♭')
}

/** Rang de la mesure en cours, -1 hors de la grille. */
export function activeBar(bars: readonly Bar[], position_ms: number): number {
	let low = 0
	let high = bars.length
	while (low < high) {
		const middle = (low + high) >> 1
		if (bars[middle].start_ms <= position_ms) low = middle + 1
		else high = middle
	}
	return low > 0 && position_ms < bars[low - 1].end_ms ? low - 1 : -1
}

export type PartSpan = Part & { first: number; last: number; start_ms: number; end_ms: number }

export function partSpans(grid: GridV1): PartSpan[] {
	const rank = new Map(grid.bars.map((bar, i) => [bar.id, i]))
	return grid.parts.map((part, i) => {
		const first = rank.get(part.first_bar_id) ?? 0
		const next = grid.parts[i + 1]
		const last = next ? (rank.get(next.first_bar_id) ?? grid.bars.length) - 1 : grid.bars.length - 1
		return { ...part, first, last, start_ms: grid.bars[first].start_ms, end_ms: grid.bars[last].end_ms }
	})
}

// --- Contrôle ---

const REVIEWS: readonly unknown[] = ['suggested', 'edited', 'approved']
const TIMINGS: readonly unknown[] = ['estimated', 'uncertain', 'free', 'confirmed']
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const isId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value)
const isSymbol = (value: unknown): value is string | null => value === null || value === 'N' || (typeof value === 'string' && CHORD_SYMBOL.test(value))
const isMs = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

/**
 * Relit une grille venue du navigateur : forme, tailles, symboles, puis cohérence dans le temps.
 * Ne garde que les champs connus. Rend un message quand quelque chose cloche.
 */
export function parseGrid(raw: unknown): { grid: GridV1 } | { error: string } {
	const bad = (error: string) => ({ error })
	if (!isObject(raw) || raw.schema_version !== 1) return bad('Version de grille inconnue.')
	if (!isMs(raw.duration_ms) || !raw.duration_ms) return bad('Durée incorrecte.')
	if (!isObject(raw.key) || !isSymbol(raw.key.symbol) || !REVIEWS.includes(raw.key.review)) return bad('Tonalité incorrecte.')
	if (!Array.isArray(raw.bars) || raw.bars.length > GRID_MAX_BARS) return bad('Mesures incorrectes.')
	if (!Array.isArray(raw.parts) || raw.parts.length > GRID_MAX_PARTS) return bad('Sections incorrectes.')

	const bars: Bar[] = []
	const rank = new Map<string, number>()
	let end = 0
	for (const [i, bar] of raw.bars.entries()) {
		const where = `mesure ${i + 1}`
		if (!isObject(bar) || !isId(bar.id) || rank.has(bar.id)) return bad(`Identifiant incorrect, ${where}.`)
		if (!isMs(bar.start_ms) || !isMs(bar.end_ms) || bar.start_ms < end || bar.end_ms <= bar.start_ms || bar.end_ms > raw.duration_ms)
			return bad(`Bornes incorrectes, ${where}.`)
		if (!TIMINGS.includes(bar.timing)) return bad(`Calage incorrect, ${where}.`)
		let meter: Meter | null = null
		if (bar.meter !== null) {
			if (!isObject(bar.meter)) return bad(`Signature incorrecte, ${where}.`)
			const { numerator, denominator } = bar.meter
			if (!isMs(numerator) || numerator < 1 || numerator > 32 || ![1, 2, 4, 8, 16].includes(denominator as number))
				return bad(`Signature incorrecte, ${where}.`)
			meter = { numerator, denominator: denominator as number }
		}
		if (!Array.isArray(bar.chords) || bar.chords.length > GRID_MAX_CHORDS) return bad(`Accords incorrects, ${where}.`)
		const chords: GridChord[] = []
		for (const chord of bar.chords) {
			if (!isObject(chord) || !isMs(chord.offset_ms) || chord.offset_ms >= bar.end_ms - bar.start_ms
				|| (chords.length && chord.offset_ms <= chords[chords.length - 1].offset_ms)
				|| !isSymbol(chord.symbol) || !REVIEWS.includes(chord.review)
				|| (chord.alt !== undefined && (chord.alt === null || !isSymbol(chord.alt)))) return bad(`Accord incorrect, ${where}.`)
			chords.push({
				offset_ms: chord.offset_ms, symbol: chord.symbol, review: chord.review as Review,
				...(chord.alt !== undefined ? { alt: chord.alt } : {})
			})
		}
		rank.set(bar.id, i)
		end = bar.end_ms
		bars.push({ id: bar.id, start_ms: bar.start_ms, end_ms: bar.end_ms, meter, timing: bar.timing as Bar['timing'], chords })
	}

	const parts: Part[] = []
	const ids = new Set<string>()
	let last = -1
	for (const part of raw.parts) {
		if (!isObject(part) || !isId(part.id) || ids.has(part.id)) return bad('Section incorrecte.')
		const at = typeof part.first_bar_id === 'string' ? rank.get(part.first_bar_id) : undefined
		const label = typeof part.label === 'string' ? part.label.trim() : ''
		const note = typeof part.note === 'string' ? part.note.trim() : ''
		if (part.group !== undefined && !isId(part.group)) return bad('Section incorrecte.')
		if (at === undefined || at <= last || !label || label.length > PART_LABEL_MAX || note.length > PART_NOTE_MAX || !REVIEWS.includes(part.review))
			return bad(label ? `Section « ${label.slice(0, PART_LABEL_MAX)} » incorrecte.` : 'Une section n’a pas de nom.')
		ids.add(part.id)
		last = at
		parts.push({ id: part.id, first_bar_id: part.first_bar_id as string, label, review: part.review as Review, ...(note ? { note } : {}), ...(part.group ? { group: part.group as string } : {}) })
	}
	return {
		grid: {
			schema_version: 1, duration_ms: raw.duration_ms,
			key: { symbol: raw.key.symbol, review: raw.key.review as Review }, bars, parts
		}
	}
}

// --- Départ ---

/** La même signature, sur moins ou plus de temps : 4/4 sur deux temps, c'est 2/4 ; 12/8, 6/8. */
const ofBeats = (meter: Meter, beats: number): Meter =>
	({ numerator: Math.min(32, Math.max(1, Math.round((meter.numerator * beats) / pulsesOf(meter)))), denominator: meter.denominator })

/** La signature de la plupart des mesures : les autres se signalent. */
export function usualMeter(grid: GridV1): string | null {
	const count = new Map<string, number>()
	for (const { meter } of grid.bars) if (meter) count.set(meterLabel(meter), (count.get(meterLabel(meter)) ?? 0) + 1)
	return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export function gridFromProposal(proposal: GridProposal, meter: Meter): GridV1 {
	const grid: GridV1 = {
		schema_version: 1,
		duration_ms: proposal.duration_ms,
		key: { symbol: proposal.key, review: 'suggested' },
		bars: proposal.bars.map((bar, i) => ({
			id: `b${i + 1}`, start_ms: bar.start_ms, end_ms: bar.end_ms, timing: bar.timing,
			meter: bar.timing === 'free' ? null : bar.beats ? ofBeats(meter, bar.beats) : { ...meter },
			chords: bar.chords.map((chord) => ({ ...chord, review: 'suggested' as const }))
		})),
		parts: []
	}
	return suggestParts(grid, proposal.parts ?? [])
}

/** Une grille sans accords, au tempo donné : quand aucune pulsation nette ne s'entend. */
export function blankGrid(durationMs: number, startMs: number, bpm: number, meter: Meter): GridV1 {
	const length = (pulsesOf(meter) * 60_000) / bpm
	const bars: Bar[] = []
	for (let i = 0; bars.length < GRID_MAX_BARS; i++) {
		const start = Math.round(startMs + i * length)
		const end = Math.round(startMs + (i + 1) * length)
		if (end > durationMs) break
		bars.push({ id: `b${i + 1}`, start_ms: start, end_ms: end, meter: { ...meter }, timing: 'uncertain', chords: [{ offset_ms: 0, symbol: null, review: 'suggested' }] })
	}
	return { schema_version: 1, duration_ms: durationMs, key: { symbol: null, review: 'suggested' }, bars, parts: [] }
}

// --- Retouches ---

function freshId(prefix: 'b' | 'p', taken: { id: string }[]): string {
	const top = taken.reduce((max, { id }) => Math.max(max, Number(id.match(/\d+$/)?.[0] ?? 0)), 0)
	return `${prefix}${top + 1}`
}

type Held = { at: number } & Omit<GridChord, 'offset_ms'>

/** Les accords d'une suite de mesures, dans le temps de la prise. */
function heldIn(bars: Bar[]): Held[] {
	return bars.flatMap((bar) => bar.chords.map(({ offset_ms, ...chord }) => ({ at: bar.start_ms + offset_ms, ...chord })))
}

/** Un accord posé si près de la barre lui appartient : le jeu humain n'est pas à la milliseconde. */
const SNAP_MS = 80

/** Range des accords dans de nouvelles bornes : chaque mesure s'ouvre sur l'accord qui y tient. */
function chordsBetween(held: Held[], start: number, end: number): GridChord[] {
	const near = Math.min(SNAP_MS, (end - start) / 4)
	const before = held.filter((chord) => chord.at <= start + near).at(-1)
	const result: GridChord[] = []
	if (before) {
		const { at: _, ...chord } = before
		result.push({ offset_ms: 0, ...chord })
	}
	for (const { at, ...chord } of held) {
		if (at <= start + near || at >= end - near) continue
		if (result.length && result[result.length - 1].symbol === chord.symbol) continue
		result.push({ offset_ms: at - start, ...chord })
	}
	return result
}

function replaceBars(grid: GridV1, from: number, count: number, next: Bar[]): GridV1 {
	const bars = [...grid.bars.slice(0, from), ...next, ...grid.bars.slice(from + count)]
	const rank = new Map(bars.map((bar, i) => [bar.id, i]))
	const old = new Map(grid.bars.map((bar, i) => [bar.id, i]))
	// Une section dont la première mesure a disparu commence à la suivante qui reste.
	const taken = new Set<string>()
	const parts = grid.parts.flatMap((part) => {
		let id: string | undefined = part.first_bar_id
		if (!rank.has(id)) id = grid.bars.slice(old.get(id)!).find((bar) => rank.has(bar.id))?.id
		if (!id || taken.has(id)) return []
		taken.add(id)
		return [{ ...part, first_bar_id: id, review: id === part.first_bar_id ? part.review : ('edited' as const) }]
	})
	return { ...grid, bars, parts }
}

const indexOf = (grid: GridV1, id: string) => grid.bars.findIndex((bar) => bar.id === id)

export function setBar(grid: GridV1, id: string, change: Partial<Pick<Bar, 'chords' | 'meter' | 'timing'>>): GridV1 {
	return { ...grid, bars: grid.bars.map((bar) => (bar.id === id ? { ...bar, ...change } : bar)) }
}

/** Les accords d'une mesure sont justes, tels qu'ils sont. */
export function approveChords(grid: GridV1, id: string): GridV1 {
	const bar = grid.bars[indexOf(grid, id)]
	return bar ? setBar(grid, id, { chords: bar.chords.map(({ alt: _, ...chord }) => ({ ...chord, review: 'approved' })) }) : grid
}

/** La plus courte mesure qu'on sache encore lire et toucher. */
export const MIN_BAR_MS = 200

/** Déplace le début d'une mesure ; la précédente, si elle la touche, s'arrête là. */
export function moveBarStart(grid: GridV1, id: string, to: number): GridV1 {
	const i = indexOf(grid, id)
	if (i < 0) return grid
	const bar = grid.bars[i]
	const before = grid.bars[i - 1]
	const touches = before?.end_ms === bar.start_ms
	const floor = !before ? 0 : touches ? before.start_ms + MIN_BAR_MS : before.end_ms
	const start = Math.min(Math.max(Math.round(to), floor), bar.end_ms - MIN_BAR_MS)
	if (start < floor || start === bar.start_ms) return grid
	// L'accord d'ouverture suit la barre : c'est elle qu'on déplace, pas lui.
	const [head, ...rest] = bar.chords
	const moved: Bar = {
		...bar, start_ms: start, timing: 'confirmed',
		chords: chordsBetween([...(head ? [{ ...head, at: start }] : []), ...heldIn([{ ...bar, chords: rest }])], start, bar.end_ms)
	}
	if (!touches) return replaceBars(grid, i, 1, [moved])
	return replaceBars(grid, i - 1, 2, [{ ...before, end_ms: start, chords: chordsBetween(heldIn([before]), before.start_ms, start) }, moved])
}

/** Les mesures qui se suivent sans trou à partir de celle-ci, jusqu'à une borne posée à la main. */
function runFrom(grid: GridV1, i: number): number {
	let last = i
	while (last + 1 < grid.bars.length) {
		const next = grid.bars[last + 1]
		if (!next.meter || next.timing === 'confirmed' || next.start_ms !== grid.bars[last].end_ms) break
		last++
	}
	return last
}

/**
 * « Le premier temps est `beats` temps plus loin » : décale les barres depuis cette mesure
 * jusqu'à la prochaine borne posée à la main, ou au prochain trou. Les temps, eux, ne bougent pas.
 */
export function shiftDownbeat(grid: GridV1, id: string, beats: number): GridV1 {
	const i = indexOf(grid, id)
	const meter = grid.bars[i]?.meter
	if (!meter) return grid
	const count = pulsesOf(meter)
	const by = ((beats % count) + count) % count
	if (!by) return grid
	const run = grid.bars.slice(i, runFrom(grid, i) + 1)
	const at = (bar: Bar) => Math.round(bar.start_ms + ((bar.end_ms - bar.start_ms) * by) / count)
	const held = heldIn(run)
	const lead: Bar = {
		...run[0], id: freshId('b', grid.bars), end_ms: at(run[0]), timing: 'uncertain',
		meter: { numerator: Math.max(1, Math.round((meter.numerator * by) / count)), denominator: meter.denominator },
		chords: chordsBetween(held, run[0].start_ms, at(run[0]))
	}
	const moved = run.map((bar, j): Bar => {
		const start = at(bar)
		const end = j + 1 < run.length ? at(run[j + 1]) : bar.end_ms
		const short = j + 1 === run.length
		return {
			...bar, start_ms: start, end_ms: end, timing: short ? 'uncertain' : j === 0 ? 'confirmed' : bar.timing,
			meter: short ? { numerator: Math.max(1, Math.round((meter.numerator * (count - by)) / count)), denominator: meter.denominator } : bar.meter,
			chords: chordsBetween(held, start, end)
		}
	})
	// Ce qui précède le premier temps devient une levée.
	return replaceBars(grid, i, run.length, [lead, ...moved])
}

/** Le premier temps est bien là : vaut pour toute la suite de mesures, jusqu'au prochain trou. */
export function trustDownbeat(grid: GridV1, id: string): GridV1 {
	const i = indexOf(grid, id)
	if (!grid.bars[i]?.meter) return grid
	const last = runFrom(grid, i)
	return {
		...grid,
		bars: grid.bars.map((bar, j) => j === i ? { ...bar, timing: 'confirmed' as const }
			: j > i && j <= last && bar.timing === 'uncertain' ? { ...bar, timing: 'estimated' as const } : bar)
	}
}

/** Ce qui demande une oreille : un premier temps douteux, ou deux lectures qui ne s'accordent pas. */
export const needsReview = (bar: Bar) => bar.timing === 'uncertain' || bar.chords.some((chord) => chord.alt && chord.review === 'suggested')

/** Écrit l'accord d'un temps ; `undefined` : celui d'avant continue. */
export function setPulseChord(grid: GridV1, id: string, pulse: number, symbol: string | null | undefined): GridV1 {
	const bar = grid.bars[indexOf(grid, id)]
	if (!bar) return grid
	const kept = bar.chords.filter((chord) => pulseOf(bar, chord) !== pulse)
	const offset = Math.round(((bar.end_ms - bar.start_ms) * pulse) / barPulses(bar))
	const added: GridChord[] = symbol !== undefined ? [{ offset_ms: offset, symbol, review: 'edited' }]
		: pulse === 0 ? [{ offset_ms: 0, symbol: null, review: 'edited' }] : []
	return setBar(grid, id, { chords: [...kept, ...added].sort((a, b) => a.offset_ms - b.offset_ms) })
}
export const barPulses = (bar: Bar) => (bar.meter ? pulsesOf(bar.meter) : 1)
/** Le temps, compté de 0, où tombe un accord. */
export function pulseOf(bar: Bar, chord: GridChord): number {
	const count = barPulses(bar)
	return Math.min(count - 1, Math.round((chord.offset_ms * count) / (bar.end_ms - bar.start_ms)))
}

/** Coupe une mesure en deux, au milieu ou à l'instant donné. */
export function splitBar(grid: GridV1, id: string, at?: number): GridV1 {
	const i = indexOf(grid, id)
	const bar = grid.bars[i]
	if (!bar) return grid
	const middle = Math.round((bar.start_ms + bar.end_ms) / 2)
	const cut = at !== undefined && at >= bar.start_ms + MIN_BAR_MS && at <= bar.end_ms - MIN_BAR_MS ? Math.round(at) : middle
	if (cut - bar.start_ms < MIN_BAR_MS || bar.end_ms - cut < MIN_BAR_MS) return grid
	const held = heldIn([bar])
	return replaceBars(grid, i, 1, [
		{ ...bar, end_ms: cut, chords: chordsBetween(held, bar.start_ms, cut) },
		{ ...bar, id: freshId('b', grid.bars), start_ms: cut, chords: chordsBetween(held, cut, bar.end_ms) }
	])
}

/** Réunit une mesure et la suivante. */
export function mergeBar(grid: GridV1, id: string): GridV1 {
	const i = indexOf(grid, id)
	const [bar, next] = grid.bars.slice(i, i + 2)
	if (i < 0 || !next) return grid
	return replaceBars(grid, i, 2, [{ ...bar, end_ms: next.end_ms, chords: chordsBetween(heldIn([bar, next]), bar.start_ms, next.end_ms).slice(0, GRID_MAX_CHORDS) }])
}

export function removeBar(grid: GridV1, id: string): GridV1 {
	const i = indexOf(grid, id)
	return i < 0 ? grid : replaceBars(grid, i, 1, [])
}

/** Nomme la section qui commence à cette mesure, ou l'en retire (`null`). */
export function setPart(grid: GridV1, barId: string, label: string | null, review: Review = 'edited'): GridV1 {
	const others = grid.parts.filter((part) => part.first_bar_id !== barId)
	const current = grid.parts.find((part) => part.first_bar_id === barId)
	const name = label?.trim().slice(0, PART_LABEL_MAX)
	if (!name) return { ...grid, parts: others }
	const rank = new Map(grid.bars.map((bar, i) => [bar.id, i]))
	const part: Part = { id: current?.id ?? freshId('p', grid.parts), first_bar_id: barId, label: name, review, ...(current?.note ? { note: current.note } : {}), ...(current?.group ? { group: current.group } : {}) }
	return { ...grid, parts: [...others, part].sort((a, b) => rank.get(a.first_bar_id)! - rank.get(b.first_bar_id)!) }
}

/**
 * Pose des sections proposées sur une grille, chacune à la barre la plus proche. Ce qu'un membre a
 * nommé ou confirmé reste ; ce qui n'était que proposé est remplacé.
 */
export function suggestParts(grid: GridV1, proposed: { start_ms: number; label: string; group?: string }[]): GridV1 {
	const kept = grid.parts.filter((part) => part.review !== 'suggested')
	const taken = new Set(kept.map((part) => part.first_bar_id))
	const parts = [...kept]
	for (const { start_ms, label, group } of proposed) {
		const bar = grid.bars.reduce<Bar | null>((best, b) => !best || Math.abs(b.start_ms - start_ms) < Math.abs(best.start_ms - start_ms) ? b : best, null)
		if (!bar || taken.has(bar.id)) continue
		taken.add(bar.id)
		parts.push({ id: freshId('p', parts), first_bar_id: bar.id, label: label.slice(0, PART_LABEL_MAX), review: 'suggested', ...(group ? { group } : {}) })
	}
	const rank = new Map(grid.bars.map((bar, i) => [bar.id, i]))
	return { ...grid, parts: parts.sort((a, b) => rank.get(a.first_bar_id)! - rank.get(b.first_bar_id)!) }
}

/** Confirme des sections, en les renommant au besoin. */
export function confirmParts(grid: GridV1, ids: readonly string[], label?: string): GridV1 {
	const name = label?.trim().slice(0, PART_LABEL_MAX)
	return {
		...grid,
		parts: grid.parts.map((part) => !ids.includes(part.id) ? part
			: { ...part, label: name || part.label, review: name && name !== part.label ? 'edited' as const : 'approved' as const })
	}
}

/** Avance ou recule le début d'une section, sans passer par-dessus ses voisines. */
export function movePart(grid: GridV1, id: string, by: number): GridV1 {
	const i = grid.parts.findIndex((part) => part.id === id)
	if (i < 0) return grid
	const at = (part?: Part) => (part ? indexOf(grid, part.first_bar_id) : undefined)
	const to = at(grid.parts[i])! + by
	if (to <= (at(grid.parts[i - 1]) ?? -1) || to >= (at(grid.parts[i + 1]) ?? grid.bars.length)) return grid
	return { ...grid, parts: grid.parts.map((part, j) => (j === i ? { ...part, first_bar_id: grid.bars[to].id, review: 'edited' as const } : part)) }
}

/** Retire une section : ses mesures rejoignent celle d'avant. */
export const dropPart = (grid: GridV1, id: string): GridV1 => ({ ...grid, parts: grid.parts.filter((part) => part.id !== id) })

// Une intro et une fin tiennent à leur place, pas à ce qu'elles jouent : l'interlude joue souvent pareil.
const PLACED = ['Intro', 'Fin']
/** Les passages semblables à celui-ci que personne n'a confirmés : ils prennent son nom avec lui. */
export function twins(grid: GridV1, id: string): Part[] {
	const part = grid.parts.find((p) => p.id === id)
	if (!part?.group || PLACED.includes(part.label)) return []
	return grid.parts.filter((p) => p.id !== id && p.group === part.group && p.review === 'suggested' && !PLACED.includes(p.label))
}

export const PART_NAMES = ['Intro', 'Couplet', 'Pré-refrain', 'Refrain', 'Pont', 'Solo', 'Instrumental', 'Interlude', 'Fin']

/** « Couplet 2 » : le numéro se déduit de l'ordre, il ne s'écrit pas. */
export function partTitles(grid: GridV1): Map<string, string> {
	const total = new Map<string, number>()
	for (const { label } of grid.parts) total.set(label, (total.get(label) ?? 0) + 1)
	const seen = new Map<string, number>()
	return new Map(grid.parts.map(({ id, label }) => {
		const count = (seen.get(label) ?? 0) + 1
		seen.set(label, count)
		// « Partie A », « Couplet 1 » portent déjà de quoi se distinguer.
		return [id, total.get(label)! > 1 && !/[\s\d]/.test(label) ? `${label} ${count}` : label]
	}))
}

/** La couleur d'une section : la même pour tous les refrains, d'un morceau à l'autre. */
export function partTint(label: string): string {
	const tints: Record<string, number> = { intro: 9, fin: 9, outro: 9, couplet: 0, 'pré': 5, refrain: 1, pont: 3, solo: 4, instrumental: 2, interlude: 2 }
	const word = label.toLowerCase().match(/^\p{L}+/u)?.[0] ?? ''
	if (word in tints) return `tint-${tints[word]}`
	return `tint-${[...label].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % 10}`
}

/** Même son, dont le début a changé : tout glisse d'autant, ce qui sort est coupé. */
export function translateGrid(grid: GridV1, byMs: number, durationMs: number): GridV1 {
	const kept = grid.bars.flatMap((bar) => {
		const start = Math.max(0, bar.start_ms + byMs)
		const end = Math.min(durationMs, bar.end_ms + byMs)
		if (end - start < MIN_BAR_MS) return []
		if (start === bar.start_ms + byMs && end === bar.end_ms + byMs) return [{ ...bar, start_ms: start, end_ms: end }]
		return [{ ...bar, start_ms: start, end_ms: end, chords: chordsBetween(heldIn([bar]).map((chord) => ({ ...chord, at: chord.at + byMs })), start, end) }]
	})
	return { ...replaceBars(grid, 0, grid.bars.length, kept), duration_ms: durationMs }
}

// --- Reprises d'un passage ---

const PITCHES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
function rootOf(symbol: string | null): number | null {
	const match = symbol?.match(/^([A-G])([#b]?)/)
	return match && symbol !== 'N' ? (PITCHES[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? 11 : 0)) % 12 : null
}

/** La fondamentale qui tient le plus longtemps dans la mesure. */
function mainRoot(bar: Bar): number | null {
	const held = new Map<number | null, number>()
	bar.chords.forEach((chord, i) => {
		const root = rootOf(chord.symbol)
		held.set(root, (held.get(root) ?? 0) + (bar.chords[i + 1]?.offset_ms ?? bar.end_ms - bar.start_ms) - chord.offset_ms)
	})
	return [...held].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export type Similar = { first: number; last: number; score: number }

/**
 * Où ce passage revient-il ? Compare les fondamentales mesure à mesure. Un accord inconnu compte
 * à moitié. On propose, on ne nomme rien : une même suite d'accords n'est pas toujours un refrain.
 */
export function similarPassages(grid: GridV1, first: number, last: number): Similar[] {
	const roots = grid.bars.map(mainRoot)
	const model = roots.slice(first, last + 1)
	// Un accord tenu d'un bout à l'autre ressemblerait à la moitié du morceau.
	if (model.length < 2 || new Set(model).size < 2) return []
	const found: Similar[] = []
	for (let i = 0; i + model.length <= roots.length; i++) {
		if (i <= last && i + model.length > first) continue
		const score = model.reduce<number>((sum, root, k) => sum + (root === null || roots[i + k] === null ? .5 : root === roots[i + k] ? 1 : 0), 0) / model.length
		if (score >= .75) found.push({ first: i, last: i + model.length - 1, score })
	}
	// Les plus ressemblants d'abord, puis ceux qui ne se recouvrent pas.
	const kept: Similar[] = []
	for (const candidate of found.sort((a, b) => b.score - a.score || a.first - b.first))
		if (kept.every((other) => candidate.last < other.first || candidate.first > other.last)) kept.push(candidate)
	return kept.sort((a, b) => a.first - b.first)
}

// --- Sorties ---

/** Les accords par section, quatre mesures par ligne, à coller dans une feuille de répétition. */
export function gridToChordPro(grid: GridV1): string {
	const titles = partTitles(grid)
	const parts = partSpans(grid).map((part) => ({ ...part, label: titles.get(part.id)! }))
	const spans = parts.length && parts[0].first > 0 ? [{ label: '', first: 0, last: parts[0].first - 1 }, ...parts]
		: parts.length ? parts : [{ label: '', first: 0, last: grid.bars.length - 1 }]
	return spans.map(({ label, first, last }) => {
		const rows: string[] = label ? [`{comment: ${label.replace(/[{}]/g, '')}}`] : []
		for (let i = first; i <= last; i += 4) {
			rows.push(grid.bars.slice(i, Math.min(i + 4, last + 1))
				.map((bar) => bar.chords.map((chord) => (!chord.symbol || chord.symbol === 'N' ? '–' : `[${chord.symbol}]`)).join(' ') || '–')
				.join(' | '))
		}
		return rows.join('\n')
	}).join('\n\n')
}

const barKey = (bar: Bar) => JSON.stringify([bar.start_ms, bar.end_ms, bar.meter, bar.chords.map((chord) => [chord.offset_ms, chord.symbol])])

/** Ce qui sépare deux versions, pour choisir en cas de conflit. */
export function gridDifference(mine: GridV1, theirs: GridV1): { bars: number; parts: number } {
	const count = (a: string[], b: string[]) => {
		const other = new Set(b)
		return a.filter((key) => !other.has(key)).length
	}
	const parts = (grid: GridV1) => partSpans(grid).map((part) => `${part.start_ms}:${part.label}`)
	return {
		bars: Math.max(count(mine.bars.map(barKey), theirs.bars.map(barKey)), count(theirs.bars.map(barKey), mine.bars.map(barKey))),
		parts: Math.max(count(parts(mine), parts(theirs)), count(parts(theirs), parts(mine)))
	}
}
