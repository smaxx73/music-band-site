// Ce que propose la carte de la prochaine activité, selon le moment. Pur, pour se tester
// seul (tests/next-activity.test.mjs) ; la carte : src/lib/components/NextActivity.svelte.
import type { IconName } from './icons'
import type { SessionType } from './types'

export type ActivityMoment = {
	event_id: number
	/** `null` tant que rien n'a été classé dans cette activité : la session naît à ce moment-là. */
	session_id: number | null
	date: string
	type: SessionType
	/** C'est le jour même, et l'heure de fin (si on la connaît) n'est pas passée. */
	today: boolean
	/** Prises avec piste audio déjà déposées. */
	audio_count: number
	program_count: number
}

export type ActivityAction = { label: string; href: string; icon: IconName }

/** La page où se lit l'activité : sa session, ou son jour dans l'agenda si elle n'en a pas. */
export function activityHref(a: Pick<ActivityMoment, 'session_id' | 'date'>): string {
	return a.session_id ? `/sessions/${a.session_id}` : `/agenda?date=${a.date}`
}

/** L'action principale d'abord, puis au plus une autre. */
export function activityActions(a: ActivityMoment): ActivityAction[] {
	const concert = a.type === 'concert'
	const program: ActivityAction | null = a.program_count > 0
		? {
			label: concert ? 'Consulter la setlist' : 'Voir le programme',
			href: a.session_id ? `${activityHref(a)}#programme` : activityHref(a),
			icon: 'list'
		}
		: null

	if (a.today) {
		const record: ActivityAction = { label: 'Enregistrer', href: `/record?event_id=${a.event_id}`, icon: 'mic' }
		if (a.audio_count > 0) {
			return [{ label: 'Réécouter les prises', href: activityHref(a), icon: 'headphones' }, record]
		}
		return program ? [record, program] : [record]
	}

	// Un programme écrit, la préparation est faite : il n'y a plus qu'à le lire.
	return [program ?? {
		label: concert ? 'Préparer la setlist' : 'Préparer la session',
		href: a.session_id ? `${activityHref(a)}#preparer` : `${activityHref(a)}&modifier=${a.event_id}`,
		icon: 'pencil'
	}]
}
