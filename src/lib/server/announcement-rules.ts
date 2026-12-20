// Types et règles des annonces, sans la base : ce module se teste seul (tests/announcements.test.mjs).

/** Ce qu'une condition d'annonce peut lire : le compte connecté, tel que le hook le charge. */
export type AnnouncementUser = NonNullable<App.Locals['user']>

export type Announcement = {
	/** Mémorisé à la fermeture : ne jamais le réutiliser pour une autre annonce. */
	id: string
	/** Premier jour d'affichage (`AAAA-MM-JJ`). */
	since: string
	/** Dernier jour d'affichage, inclus. Sans lui, l'annonce dure tant que sa condition vaut. */
	until?: string
	/**
	 * Une nouveauté ne s'adresse qu'aux comptes qui existaient à `since` : un membre arrivé
	 * après découvre l'application telle qu'elle est, il n'a rien à rattraper.
	 */
	news?: boolean
	/** Qui la reçoit. Absent : tout compte connecté. Lu à chaque page, sans requête. */
	appliesTo?: (user: AnnouncementUser) => boolean
	/** Le texte du bandeau, une phrase ou deux. */
	message: string
	/**
	 * L'action proposée. La suivre vaut fermeture, et le bandeau ne s'affiche pas sur la
	 * page qu'elle ouvre : il y répéterait ce qu'on a sous les yeux.
	 */
	link?: { href: string; label: string }
}

/** Ce que reçoit l'écran : l'annonce sans sa condition, qui ne se sérialise pas. */
export type PendingAnnouncement = Pick<Announcement, 'id' | 'message' | 'link'>

export function eligibleAnnouncements(list: Announcement[], user: AnnouncementUser, pathname: string, today: string) {
	return list.filter(
		(a) =>
			a.since <= today &&
			(!a.until || today <= a.until) &&
			(!a.appliesTo || a.appliesTo(user)) &&
			(!a.link || new URL(a.link.href, 'http://x').pathname !== pathname)
	)
}

export function nextAnnouncement(candidates: Announcement[], row: { created_on: string; dismissed: string[] }): PendingAnnouncement | null {
	const dismissed = new Set(row.dismissed)

	const next = candidates.find((a) => !dismissed.has(a.id) && (!a.news || row.created_on < a.since))
	return next ? { id: next.id, message: next.message, link: next.link } : null
}
