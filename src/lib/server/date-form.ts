import type { AudioActivity } from '$lib/activity'
import type { DateFormOptions } from '$lib/date-draft'
import { toDateOnly } from '$lib/date'
import { programmableSongs, programSetlists } from './event-program'
import { groupParticipants } from './participants'

/** Ce que propose le formulaire « Nouvelle date », le même dans la liste et le calendrier. */
export async function dateFormOptions(groupId: number, activities: AudioActivity[]): Promise<DateFormOptions> {
	const [songs, setlists, members] = await Promise.all([
		programmableSongs(groupId), programSetlists(groupId), groupParticipants(groupId)
	])
	const planned = activities.filter((a) => a.id === null).map((a) => ({ ...a, date: toDateOnly(a.date) }))
	return { songs, setlists, members, planned }
}
