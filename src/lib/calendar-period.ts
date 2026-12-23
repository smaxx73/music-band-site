// Vues du calendrier (/agenda) : période affichée, navigation, et placement des dates sur la
// grille horaire. Jours civils en « AAAA-MM-JJ », calculés à midi UTC : ni fuseau ni heure d'été.

export const CALENDAR_VIEWS = [
	{ value: 'mois', label: 'Mois' },
	{ value: 'semaine', label: 'Semaine' },
	{ value: 'jour', label: 'Jour' }
] as const
export type CalendarView = (typeof CALENDAR_VIEWS)[number]['value']

const atNoon = (day: string) => new Date(`${day}T12:00:00Z`)
const toDay = (date: Date) => date.toISOString().slice(0, 10)

export function parseCalendarView(value: string | null): CalendarView {
	return CALENDAR_VIEWS.find((view) => view.value === value)?.value ?? 'mois'
}

/** Un jour qui existe : « 2026-02-31 » n'en est pas un. */
export function isDay(value: string | null): value is string {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const date = atNoon(value)
	return !Number.isNaN(date.getTime()) && toDay(date) === value
}

export function addDays(day: string, count: number): string {
	const date = atNoon(day)
	date.setUTCDate(date.getUTCDate() + count)
	return toDay(date)
}

/** Premier jour de la période, et jour qui la suit (exclu). Une semaine commence le lundi. */
export function periodRange(view: CalendarView, day: string): { from: string; to: string } {
	if (view === 'jour') return { from: day, to: addDays(day, 1) }
	if (view === 'semaine') {
		const from = addDays(day, -((atNoon(day).getUTCDay() + 6) % 7))
		return { from, to: addDays(from, 7) }
	}
	const from = `${day.slice(0, 7)}-01`
	return { from, to: `${addDays(from, 31).slice(0, 7)}-01` }
}

export function daysBetween(from: string, to: string): string[] {
	const days: string[] = []
	for (let day = from; day < to; day = addDays(day, 1)) days.push(day)
	return days
}

/** Ce que la grille montre : le mois en semaines entières, sinon la période elle-même. */
export function gridRange(view: CalendarView, day: string): { from: string; to: string } {
	const { from, to } = periodRange(view, day)
	if (view !== 'mois') return { from, to }
	return { from: periodRange('semaine', from).from, to: periodRange('semaine', addDays(to, -1)).to }
}

/** Le jour où mène une touche dans la grille du mois, `null` pour une touche sans effet. */
export function dayForKey(key: string, day: string): string | null {
	if (key === 'ArrowLeft') return addDays(day, -1)
	if (key === 'ArrowRight') return addDays(day, 1)
	if (key === 'ArrowUp') return addDays(day, -7)
	if (key === 'ArrowDown') return addDays(day, 7)
	if (key === 'Home') return periodRange('semaine', day).from
	if (key === 'End') return addDays(periodRange('semaine', day).to, -1)
	if (key === 'PageUp' || key === 'PageDown') {
		// Le même quantième, ou le dernier jour d'un mois plus court.
		const month = shiftPeriod('mois', day, key === 'PageUp' ? -1 : 1)
		const last = addDays(periodRange('mois', month).to, -1)
		const same = month.slice(0, 8) + day.slice(8)
		return same < last ? same : last
	}
	return null
}

/** Période précédente ou suivante, par un jour qui lui appartient. */
export function shiftPeriod(view: CalendarView, day: string, direction: -1 | 1): string {
	if (view === 'jour') return addDays(day, direction)
	if (view === 'semaine') return addDays(day, 7 * direction)
	const { from, to } = periodRange('mois', day)
	return direction === 1 ? to : `${addDays(from, -1).slice(0, 7)}-01`
}

/** « décembre 2026 », « 21 – 27 décembre 2026 », « 28 déc. 2026 – 3 janv. 2027 », « jeu. 24 déc. 2026 ». */
export function periodLabel(view: CalendarView, day: string): string {
	const format = (value: string, options: Intl.DateTimeFormatOptions) =>
		atNoon(value).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' })
	if (view === 'mois') return format(day, { month: 'long', year: 'numeric' })
	if (view === 'jour') return format(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
	const { from, to } = periodRange('semaine', day)
	const last = addDays(to, -1)
	if (from.slice(0, 7) === last.slice(0, 7)) {
		return `${Number(from.slice(8))} – ${format(last, { day: 'numeric', month: 'long', year: 'numeric' })}`
	}
	const start = format(from, { day: 'numeric', month: 'short', ...(from.slice(0, 4) !== last.slice(0, 4) && { year: 'numeric' }) })
	return `${start} – ${format(last, { day: 'numeric', month: 'short', year: 'numeric' })}`
}

/** Adresse d'une période, aucun jour ouvert (la vue jour, elle, montre toujours le sien). */
export function calendarUrl(view: CalendarView, day: string): string {
	return view === 'mois' ? `/agenda?month=${day.slice(0, 7)}` : `/agenda?vue=${view}&date=${day}`
}

/** Adresse d'un jour, panneau ouvert. En semaine, `date` seul ne désigne que la période. */
export function calendarDayUrl(view: CalendarView, day: string): string {
	if (view === 'mois') return `/agenda?date=${day}`
	return view === 'semaine' ? `${calendarUrl(view, day)}&ouvrir` : calendarUrl(view, day)
}

// Une session ouverte depuis le calendrier le dit dans son adresse, comme une prise ouverte
// depuis son morceau : l'origine survit au rechargement et au détour par une prise.
const ORIGIN_PARAM = 'depuis'

export function sessionUrl(id: number, from: CalendarView | null): string {
	return `/sessions/${id}${from ? `?${ORIGIN_PARAM}=${from}` : ''}`
}

/** La vue du calendrier d'où l'on a ouvert cette session, sinon `null`. */
export function calendarOrigin(url: URL): CalendarView | null {
	const from = url.searchParams.get(ORIGIN_PARAM)
	return CALENDAR_VIEWS.find((view) => view.value === from)?.value ?? null
}

export const DAY_MINUTES = 1440
/** Sans heure de fin, une date occupe une heure à l'écran ; jamais moins d'une demi-heure. */
const DEFAULT_MINUTES = 60
const MIN_MINUTES = 30

export type Placed<T> = { item: T; top: number; height: number; lane: number; lanes: number }

/**
 * Place les dates d'un jour sur la grille, en minutes. Celles qui se chevauchent se partagent
 * la largeur (`lane` sur `lanes`). Une fin après minuit s'arrête au bas du jour.
 */
export function placeOnDay<T extends { start_time: string | null; duration_min: number | null }>(items: T[]): Placed<T>[] {
	const timed = items
		.filter((item) => item.start_time !== null)
		.map((item) => {
			const [h, m] = item.start_time!.split(':').map(Number)
			const top = Math.min(h * 60 + m, DAY_MINUTES - MIN_MINUTES)
			const height = Math.min(Math.max(item.duration_min ?? DEFAULT_MINUTES, MIN_MINUTES), DAY_MINUTES - top)
			return { item, top, height, lane: 0, lanes: 1 }
		})
		.sort((a, b) => a.top - b.top || b.height - a.height)

	// Un groupe réunit les dates qui se chevauchent de proche en proche : même nombre de couloirs.
	let group: Placed<T>[] = []
	let laneEnds: number[] = []
	const close = () => {
		for (const placed of group) placed.lanes = laneEnds.length
		group = []
		laneEnds = []
	}
	for (const placed of timed) {
		if (laneEnds.every((end) => end <= placed.top)) close()
		const free = laneEnds.findIndex((end) => end <= placed.top)
		placed.lane = free === -1 ? laneEnds.length : free
		laneEnds[placed.lane] = placed.top + placed.height
		group.push(placed)
	}
	close()
	return timed
}

/** Heure visée sur la grille, à la demi-heure en dessous. */
export function slotTime(minutes: number): string {
	const slot = Math.min(Math.max(Math.floor(minutes / 30) * 30, 0), DAY_MINUTES - 30)
	return `${String(Math.floor(slot / 60)).padStart(2, '0')}:${String(slot % 60).padStart(2, '0')}`
}
