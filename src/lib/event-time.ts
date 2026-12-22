// Heure et durée d'un événement d'agenda (`calendar_events.start_time`, `duration_min`).
// Partagé entre l'écran (saisie, affichage) et le serveur (validation).
//
// On saisit une heure de fin, parce que c'est ainsi qu'on parle d'une répétition
// (« 19:30 – 22:00 ») ; on stocke une durée, pour qu'une fin après minuit ne soit pas
// un cas particulier.

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

function toMinutes(time: string): number {
	const [h, m] = time.split(':').map(Number)
	return h * 60 + m
}

function fromMinutes(total: number): string {
	const day = ((total % 1440) + 1440) % 1440
	return `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`
}

function readTime(value: unknown): string | null | undefined {
	if (value === undefined || value === null || value === '') return null
	if (typeof value !== 'string') return undefined
	// Une heure peut arriver avec ses secondes, comme Postgres les rend.
	const time = value.slice(0, 5)
	return TIME_RE.test(time) ? time : undefined
}

/**
 * Heure de début et de fin saisies (« HH:MM », vide = aucune) → colonnes en base.
 * `null` si la saisie est invalide : heure mal formée, ou fin sans début.
 * Une fin égale ou antérieure au début passe minuit.
 */
export function parseEventTime(
	start: unknown,
	end: unknown
): { start_time: string | null; duration_min: number | null } | null {
	const startTime = readTime(start)
	const endTime = readTime(end)
	if (startTime === undefined || endTime === undefined) return null
	if (!startTime) return endTime ? null : { start_time: null, duration_min: null }
	if (!endTime) return { start_time: startTime, duration_min: null }
	const diff = toMinutes(endTime) - toMinutes(startTime)
	return { start_time: startTime, duration_min: diff > 0 ? diff : diff + 1440 }
}

/** Heure de fin (« HH:MM ») d'un événement qui a un début et une durée. */
export function eventEndTime(startTime: string | null, durationMin: number | null): string | null {
	if (!startTime || !durationMin) return null
	return fromMinutes(toMinutes(startTime.slice(0, 5)) + durationMin)
}

/** « 19:30 – 22:00 », « 19:30 », ou null sans heure. */
export function formatEventTime(startTime: string | null, durationMin: number | null): string | null {
	if (!startTime) return null
	const end = eventEndTime(startTime, durationMin)
	return end ? `${startTime.slice(0, 5)} – ${end}` : startTime.slice(0, 5)
}

export type TimeSlot = { start: string; end: string }

/** Durées proposées pour poser la fin d'un geste, une fois le début saisi. */
export const END_SHORTCUTS_MIN = [90, 120, 150, 180]

/** « 2 h », « 1 h 30 ». */
export function formatDurationMin(minutes: number): string {
	const rest = minutes % 60
	return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`
}

/**
 * Horaires habituels de chaque type de date : les plus fréquents parmi les dates reçues, de la
 * plus récente à la plus ancienne. À égalité, les plus récents. Sans heure de fin, une date
 * ne compte pas : elle ne remplirait qu'un des deux champs.
 */
export function usualTimes<T extends string>(
	dates: { type: T; start_time: string | null; duration_min: number | null }[]
): Partial<Record<T, TimeSlot>> {
	const counts = new Map<T, Map<string, { slot: TimeSlot; count: number }>>()
	for (const { type, start_time, duration_min } of dates) {
		const end = eventEndTime(start_time, duration_min)
		if (!start_time || !end) continue
		const slot = { start: start_time.slice(0, 5), end }
		const slots = counts.get(type) ?? new Map<string, { slot: TimeSlot; count: number }>()
		counts.set(type, slots)
		const key = `${slot.start}-${slot.end}`
		slots.set(key, { slot, count: (slots.get(key)?.count ?? 0) + 1 })
	}
	const usual: Partial<Record<T, TimeSlot>> = {}
	for (const [type, slots] of counts) {
		usual[type] = [...slots.values()].reduce((best, item) => (item.count > best.count ? item : best)).slot
	}
	return usual
}

/** Une heure au clavier : heures et minutes séparées par « : », « h », un point ou une espace. */
const SEPARATED_RE = /^(\d{1,2})\s*[:hH.\s]\s*(\d{0,2})/

/** Où s'arrêtent les heures d'une suite de chiffres : « 930 » se lit 9:30, « 1930 » 19:30. */
const hourLength = (digits: string) => (Number(digits.slice(0, 2)) > 23 || Number(digits[0]) > 2 ? 1 : 2)

/** Texte en cours de frappe : le « : » se pose seul (« 193 » → « 19:3 »). */
export function formatTimeTyping(text: string): string {
	const trimmed = text.trimStart()
	const separated = trimmed.match(SEPARATED_RE)
	if (separated) return `${separated[1]}:${separated[2]}`
	const digits = trimmed.replace(/\D/g, '')
	const hours = hourLength(digits)
	return digits.length > hours ? `${digits.slice(0, hours)}:${digits.slice(hours, hours + 2)}` : digits
}

/**
 * Heure tapée → « HH:MM », vide si rien n'est écrit, `null` si elle ne se lit pas. Incomplète,
 * elle se complète : « 19 » vaut 19:00, « 19:3 » 19:30, « 19:7 » 19:07.
 */
export function parseTypedTime(text: string): string | null {
	if (!text.trim()) return ''
	const match = formatTimeTyping(text).match(/^(\d{1,2})(?::(\d{0,2}))?$/)
	if (!match) return null
	const [, hours, minutes = ''] = match
	const filled = minutes.length === 1 && Number(minutes) > 5 ? minutes.padStart(2, '0') : minutes.padEnd(2, '0')
	const time = `${hours.padStart(2, '0')}:${filled}`
	return TIME_RE.test(time) ? time : null
}
