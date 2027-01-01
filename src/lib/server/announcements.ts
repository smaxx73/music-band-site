import { eligibleAnnouncements, nextAnnouncement, type Announcement, type AnnouncementUser, type PendingAnnouncement } from './announcement-rules'
import sql from '$lib/server/db'
import { localDateOnly } from '$lib/date'
import { canSendMail } from './mailer'
import { REVIEW_YEAR } from '$lib/year-review'

// Annonces : un message adressé à certains membres, affiché en bandeau sous la barre du haut
// jusqu'à ce qu'ils le ferment. Là où `/nouveautes` dit « il y a du nouveau » à tout le
// monde, une annonce vise : une fonctionnalité qui concerne les admins de groupe, un profil
// incomplet, un geste à découvrir.
//
// Les annonces sont écrites ici, dans le code, et non en base : elles partent avec la
// fonctionnalité qu'elles annoncent, et une condition (« sans prénom ») est du code. Seul ce
// que le membre a fermé est en base (`announcement_dismissals`), par compte : on la ferme
// une fois, pas une fois par appareil.

// Dans l'ordre d'affichage : une seule à la fois, la suivante après fermeture.
export const ANNOUNCEMENTS: Announcement[] = [
	{
		// D'abord : c'est la seule qui passe de saison. Le bilan reste ensuite dans la navigation.
		id: 'bilan-2026',
		since: '2027-01-01',
		until: '2027-01-31',
		news: true,
		appliesTo: (user) => user.groups.length > 0,
		message: 'Ton année 2026 en musique est prête.',
		link: { href: `/bilan/${REVIEW_YEAR}`, label: 'Voir mon bilan' }
	},
	{
		id: 'adresse-email',
		since: '2026-12-27',
		appliesTo: (user) => !user.email && canSendMail(),
		message:
			'Ajoute ton adresse e-mail à ton compte : elle servira à te rendre l’accès si tu oublies ' +
			'ton mot de passe. Les membres de tes groupes ne la voient pas.',
		link: { href: '/profile#email', label: 'Ajouter mon adresse' }
	},
	{
		id: 'profil-prenom-nom',
		since: '2026-12-20',
		appliesTo: (user) => !user.first_name?.trim() || !user.last_name?.trim(),
		message:
			'Tu peux ajouter ton prénom et ton nom pour que les membres de tes groupes te ' +
			'reconnaissent. Tu choisis ensuite ce qui s’affiche : pseudo, prénom ou nom complet.',
		link: { href: '/profile#informations', label: 'Compléter mon profil' }
	}
]

export function findAnnouncement(id: string) {
	return ANNOUNCEMENTS.find((a) => a.id === id) ?? null
}

/**
 * La prochaine annonce à montrer à ce compte sur cette page, ou `null`. La requête n'a lieu
 * que si une annonce le vise encore : une fois toutes réglées, rien ne coûte.
 */
export async function pendingAnnouncement(
	user: AnnouncementUser,
	pathname: string,
	today = localDateOnly()
): Promise<PendingAnnouncement | null> {
	const candidates = eligibleAnnouncements(ANNOUNCEMENTS, user, pathname, today)
	if (candidates.length === 0) return null

	const [row] = await sql<{ created_on: string; dismissed: string[] }[]>`
		SELECT to_char(u.created_at, 'YYYY-MM-DD') AS created_on,
		       ARRAY(SELECT announcement_id FROM announcement_dismissals WHERE user_id = u.id) AS dismissed
		FROM users u
		WHERE u.id = ${user.id}
	`
	if (!row) return null
	return nextAnnouncement(candidates, row)
}

/** Fermée par le membre (croix ou action suivie) : elle ne revient plus, sur aucun appareil. */
export async function dismissAnnouncement(userId: number, announcementId: string) {
	await sql`
		INSERT INTO announcement_dismissals (user_id, announcement_id)
		VALUES (${userId}, ${announcementId})
		ON CONFLICT DO NOTHING
	`
}
