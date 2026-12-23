// La dernière période regardée dans le calendrier, pour la retrouver en revenant de la liste.
// Gardée le temps de l'onglet, et du jour : celui d'un téléphone reste ouvert des semaines, et
// retomber sur un vieux mois dérouterait plus que de repartir d'aujourd'hui.

import { localDateOnly } from '$lib/date'

const KEY = 'band_calendar'

export function rememberCalendar(url: string) {
	try {
		sessionStorage.setItem(KEY, JSON.stringify({ url, on: localDateOnly() }))
	} catch {
		// Stockage refusé : le calendrier s'ouvre sur aujourd'hui.
	}
}

export function lastCalendarUrl(): string {
	try {
		const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
		if (saved?.on === localDateOnly() && typeof saved.url === 'string' && saved.url.startsWith('/agenda?')) return saved.url
	} catch {
		// Illisible : comme si rien n'était gardé.
	}
	return '/agenda'
}
