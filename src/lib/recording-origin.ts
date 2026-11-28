// La page d'une prise s'ouvre depuis sa session ou depuis son morceau, et c'est vers
// cette page-là que le retour et « précédent / suivant » doivent mener. L'origine est
// dite dans l'URL plutôt que lue dans l'historique : elle survit au rechargement, et
// après « suivant » la page précédente n'est plus la session ni le morceau, mais une
// autre prise. Sans paramètre — notification, fil, playlist, lien partagé —, la session.

import { formatDateOnly, toDateOnly } from '$lib/date'
import { sessionTypeLabel, type SessionType } from '$lib/types'

export type RecordingOrigin = 'session' | 'song'

const ORIGIN_PARAM = 'depuis'
const SONG_VALUE = 'morceau'

export function recordingOrigin(url: URL): RecordingOrigin {
	return url.searchParams.get(ORIGIN_PARAM) === SONG_VALUE ? 'song' : 'session'
}

/** Lien vers la page d'une prise, qui garde le contexte d'arrivée ; `hash` sans « # ». */
export function recordingHref(id: number, origin: RecordingOrigin = 'session', hash = ''): string {
	const query = origin === 'song' ? `?${ORIGIN_PARAM}=${SONG_VALUE}` : ''
	return `/recording/${id}${query}${hash ? `#${hash}` : ''}`
}

/** Prise voisine dans le contexte d'arrivée. */
export type RecordingSibling = {
	id: number
	take: number
	song_id: number
	song_title: string
	song_cover_version: number | null
	session_date: string
	session_type: SessionType
}

/** Ce que la barre de contexte dit de la session et du morceau de la prise. */
export type RecordingContext = {
	origin: RecordingOrigin
	session: {
		id: number
		date: string
		type: SessionType
		title: string | null
		location: string | null
		song_count: number
		take_count: number
	}
	song: {
		id: number
		title: string
		cover_version: number | null
		take_count: number
		session_count: number
	}
	prev: RecordingSibling | null
	next: RecordingSibling | null
}

function withYear(date: string, options: Intl.DateTimeFormatOptions): string {
	// Comme le feuillet d'une session : l'année ne s'écrit qu'hors de l'année en cours.
	const sameYear = toDateOnly(date).slice(0, 4) === String(new Date().getFullYear())
	return formatDateOnly(date, sameYear ? options : { ...options, year: 'numeric' })
}

/** « Répétition du 12 mars », ou le titre de la session s'il en a un. */
export function sessionContextLabel(session: { date: string; type: string; title: string | null }): string {
	return session.title?.trim() || `${sessionTypeLabel(session.type)} du ${withYear(session.date, { day: 'numeric', month: 'long' })}`
}

/** « 5 mars », « 5 mars 2025 » hors de l'année en cours : la date courte d'une session. */
export function shortSessionDate(date: string): string {
	return withYear(date, { day: 'numeric', month: 'short' })
}

/** « 5 mars » : la date d'une prise voisine du morceau. */
export function siblingDateLabel(sibling: RecordingSibling): string {
	return shortSessionDate(sibling.session_date)
}

/** Ce que dit le bouton d'une prise voisine, et sa description complète. */
export function siblingLabels(context: RecordingContext, sibling: RecordingSibling, direction: 'prev' | 'next') {
	const where = context.origin === 'song' ? 'du morceau' : 'dans la session'
	const full = `${direction === 'prev' ? 'Prise précédente' : 'Prise suivante'} ${where} : ${sibling.song_title}, prise ${sibling.take}`
	if (context.origin === 'song') {
		return { short: `Prise ${sibling.take}`, detail: siblingDateLabel(sibling), full: `${full}, ${siblingDateLabel(sibling)}` }
	}
	// Dans la session, changer de morceau se dit par son titre : « Prise 1 » seul
	// laisserait croire qu'on reste sur le même.
	const sameSong = sibling.song_id === context.song.id
	return { short: sameSong ? `Prise ${sibling.take}` : sibling.song_title, detail: null, full }
}

export function sessionHref(context: RecordingContext): string {
	return `/sessions/${context.session.id}#song-${context.song.id}`
}

export function songHref(context: RecordingContext): string {
	return `/songs/${context.song.id}`
}

/** Le chemin de la page d'origine, pour reconnaître qu'on en vient dans l'historique. */
export function originPath(context: RecordingContext): string {
	return context.origin === 'song' ? `/songs/${context.song.id}` : `/sessions/${context.session.id}`
}
