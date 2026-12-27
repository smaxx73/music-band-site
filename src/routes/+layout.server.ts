import type { LayoutServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import { unreadCount, unreadByGroup } from '$lib/server/notifications'
import { loginRedirect } from '$lib/redirect'
import { listMusicJobs } from '$lib/server/music'
import { pendingAnnouncement } from '$lib/server/announcements'

// "/" (hors connexion) et "/accueil" (toujours) servent la page d'accueil publique —
// voir +page.server.ts et routes/accueil — elles ne redirigent jamais vers /login.
// Les pages légales doivent rester lisibles sans compte (LCEN art. 6 III).
const PUBLIC_PATHS = new Set(['/login', '/mot-de-passe-oublie', '/', '/accueil', '/mentions-legales', '/confidentialite'])
// Les liens d'écoute publics : le jeton de l'URL est l'autorisation, revérifiée par la
// page elle-même (src/lib/server/share-links.ts). De même pour un lien « mot de passe oublié »
// (src/lib/server/password-reset.ts) et pour une invitation (src/lib/server/invitations.ts).
const PUBLIC_PREFIXES = ['/ecoute/', '/reinitialiser/', '/invitation/']

function isPublicPath(pathname: string): boolean {
	return PUBLIC_PATHS.has(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

export const load: LayoutServerLoad = async ({ locals, url, cookies }) => {
	if (!locals.user && !isPublicPath(url.pathname)) {
		// La destination est emportée jusqu'à la connexion : un lien partagé s'ouvre
		// presque toujours sur une session expirée, et renvoyer au tableau de bord
		// perd justement ce qu'on venait de partager.
		redirect(302, loginRedirect(url))
	}

	// Un lien vers un autre de ses groupes a fait basculer le groupe actif
	// (`src/lib/server/group-scope.ts`) : le dire une fois, la bascule vaut aussi
	// pour les autres onglets, qui partagent le cookie.
	let group_switched_to: string | null = null
	const switched = cookies.get('band_group_switched')
	if (switched) {
		cookies.delete('band_group_switched', { path: '/' })
		group_switched_to =
			locals.user?.groups.find((g) => g.id === Number(switched))?.name ?? null
	}

	// Compté ici pour que la pastille soit juste dès le rendu serveur ; le menu la
	// rafraîchit ensuite tout seul sans recharger la page.
	const unread_notifications = locals.user
		? await unreadCount(locals.user.id, locals.user.current_group_id)
		: 0

	// Seulement avec plusieurs groupes : sinon le sélecteur n'a rien à signaler.
	const unread_by_group =
		locals.user && locals.user.groups.length > 1 ? await unreadByGroup(locals.user.id) : {}

	// Une annonce à la fois, la suivante une fois celle-ci fermée (src/lib/server/announcements.ts).
	const announcement = locals.user ? await pendingAnnouncement(locals.user, url.pathname) : null

	// Analyses de découpe laissées en route (en mémoire, sans requête).
	const music_jobs = locals.user ? listMusicJobs(locals.user) : []

	return { user: locals.user, unread_notifications, unread_by_group, group_switched_to, announcement, music_jobs }
}
