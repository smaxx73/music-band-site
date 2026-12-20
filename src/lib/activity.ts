import { formatEventTime } from './event-time'
import { sessionTypeLabel } from './types'

export type AudioActivity = {
	id: number | null
	event_id: number
	date: string
	type: string
	title: string | null
	location: string | null
	start_time: string | null
	duration_min: number | null
}

export function activityKey(activity: AudioActivity) {
	return activity.id === null ? `event:${activity.event_id}` : String(activity.id)
}

export function activityLabel(activity: AudioActivity) {
	return [formatEventTime(activity.start_time, activity.duration_min), sessionTypeLabel(activity.type),
		activity.title, activity.location, activity.id === null ? 'Agenda' : null].filter(Boolean).join(' · ')
}
