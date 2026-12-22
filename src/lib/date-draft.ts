import type { AudioActivity } from './activity'
import type { GroupParticipant, Participant } from './participants'
import type { TimeSlot } from './event-time'
import type { Coords } from './places'
import type { EventProgramSong, ProgramSetlist, SessionType } from './types'

export type DateType = 'indisponibilite' | SessionType

export type UsualTimes = Partial<Record<SessionType, TimeSlot>>

export type DateFormOptions = {
	songs: EventProgramSong[]
	setlists: ProgramSetlist[]
	members: GroupParticipant[]
	/** Dates déjà posées, encore sans session. */
	planned: AudioActivity[]
	/** Horaires habituels du groupe, par type de date. */
	usualTimes: UsualTimes
}

/** Une date en cours de saisie, à la création comme à la modification. */
export type DateDraft = {
	type: DateType
	date: string
	title: string
	notes: string
	location: string
	coords: Coords | null
	start: string
	end: string
	program: EventProgramSong[]
	participants: Participant[]
}

export function emptyDraft(date: string, type: DateType): DateDraft {
	return { type, date, title: '', notes: '', location: '', coords: null, start: '', end: '', program: [], participants: [] }
}

/** Les champs communs à la création et à la modification. Ce qu'une indisponibilité n'a pas
 *  n'est pas envoyé, même saisi avant de changer de type. */
export function draftBody(draft: DateDraft): Record<string, unknown> {
	const location = draft.location.trim() || null
	const common = {
		date: draft.date,
		notes: draft.notes.trim() || null,
		location,
		location_coords: location ? draft.coords : null
	}
	if (draft.type === 'indisponibilite') return common
	return {
		...common,
		type: draft.type,
		title: draft.title.trim() || null,
		start_time: draft.start || null,
		end_time: draft.start ? draft.end || null : null,
		song_ids: draft.program.map((song) => song.id)
	}
}

/** À la création : on prépare une date à venir, on constate une date passée. */
export function newDateBody(draft: DateDraft, today: string): Record<string, unknown> {
	const body = { ...draftBody(draft), type: draft.type }
	if (draft.type === 'indisponibilite') return body
	return {
		...body,
		song_ids: draft.date >= today ? draft.program.map((song) => song.id) : [],
		participants: draft.date <= today ? draft.participants : []
	}
}
