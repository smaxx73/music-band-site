import type { PageServerLoad } from './$types'
import sql from '$lib/server/db'
import { listRecentPosts } from '$lib/server/posts'
import { listRecentGroupComments } from '$lib/server/comments'
import { listRecentImports } from '$lib/server/imports'
import { PLACEHOLDER_SONG_PREFIX } from '$lib/songs'
import { listAttendance, listBusyDays, pendingAttendance } from '$lib/server/attendance'
import { listEventPrograms } from '$lib/server/event-program'
import { activityMissingTakes, upcomingActivities } from '$lib/server/activities'
import { activityPhoto } from '$lib/server/session-photos'
import { avatarVersions } from '$lib/server/avatars'
import { groupAttendance } from '$lib/attendance'
import { REVIEW_CARDS } from '$lib/year-review'

// L'accueil n'est qu'un aperçu de l'activité : trois lignes, le fil montre le reste.
// Trois par source suffisent pour les trois dernières toutes sources confondues.
const ACTIVITY_LIMIT = 3
const UPCOMING_LIMIT = 3
// La vue « Commentaires » de l'activité en montre un peu plus : c'est la discussion
// qu'on vient y rattraper, et ces lignes ne s'affichent que si on les demande.
const COMMENTS_LIMIT = 5

export const load: PageServerLoad = async ({ locals }) => {
	// Hors connexion, "/" sert de page d'accueil publique (voir +page.svelte) :
	// pas de redirection, pas de requête sur des données de groupe.
	if (!locals.user) return {}

	const userId = locals.user.id
	const groupId = locals.user.current_group_id

	// Les découpes laissées en plan suivent l'utilisateur : celles vers l'espace perso
	// se voient quel que soit le groupe actif, comme sur /perso.
	const pendingImportsQuery = Promise.all([
		groupId ? listRecentImports(userId, groupId) : Promise.resolve([]),
		listRecentImports(userId, null),
	]).then(([group, perso]) => [...group, ...perso].filter((i) => i.consumed_at === null).length)

	if (!groupId) {
		return {
			lastSession: null, lastTracks: [], nextActivity: null, laterItems: [], missingTakes: null, otherUnavailabilities: [],
			playlists: [], setlists: [], posts: [], recentComments: [], recentSessions: [],
			recentRecordings: [], reviewCards: [], placeholderSongCount: 0, pendingImportCount: await pendingImportsQuery,
			pendingAttendance: [],
		}
	}

	const [
		[lastSession], upcoming, missingTakes, playlists, setlists, posts,
		recentComments, recentSessions, recentRecordings, [placeholders], pendingImportCount,
		myPendingAttendance, [group]
	] = await Promise.all([
		// La dernière session qu'on peut réécouter : passée ou du jour, avec au moins une
		// piste audio. Une session sans prise, ou vidéo seule, n'a rien à jouer ici.
		sql`
			SELECT s.id, s.date::text AS date, s.type, s.title, s.location
			FROM sessions s
			WHERE s.group_id = ${groupId}
			  AND s.date <= CURRENT_DATE
			  AND EXISTS (SELECT 1 FROM recordings r WHERE r.session_id = s.id AND r.file_path IS NOT NULL)
			ORDER BY s.date DESC, s.id DESC
			LIMIT 1
		`,
		upcomingActivities(groupId, UPCOMING_LIMIT),
		activityMissingTakes(groupId),
		sql`
			SELECT p.id, p.name, p.created_at, p.updated_at, COUNT(pi.id)::int AS item_count
			FROM playlists p
			LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
			WHERE p.group_id = ${groupId}
			GROUP BY p.id
			ORDER BY COALESCE(p.updated_at, p.created_at) DESC NULLS LAST, p.id DESC
			LIMIT ${ACTIVITY_LIMIT}
		`,
		// Une setlist annonce ce que le groupe prépare : elle figure dans l'activité à sa
		// création, et dans « En préparation » parmi les plus récentes.
		sql`
			SELECT
				sl.id, sl.name, sl.created_at,
				COALESCE(u.display_name, sl.created_by) AS created_by,
				(SELECT COUNT(*)::int FROM setlist_items si WHERE si.setlist_id = sl.id) AS item_count
			FROM setlists sl
			LEFT JOIN users u ON u.id = sl.created_by_user_id
			WHERE sl.group_id = ${groupId}
			ORDER BY sl.created_at DESC, sl.id DESC
			LIMIT ${ACTIVITY_LIMIT}
		`,
		listRecentPosts(groupId, ACTIVITY_LIMIT),
		listRecentGroupComments(groupId, COMMENTS_LIMIT),
		// L'activité suit la création, quelle que soit la date prévue de la session.
		sql`
			SELECT s.id, s.date::text AS date, s.title, s.location, s.created_at
			FROM sessions s
			WHERE s.group_id = ${groupId} AND s.created_at IS NOT NULL
			ORDER BY s.created_at DESC, s.id DESC
			LIMIT ${ACTIVITY_LIMIT}
		`,
		// Comme dans /fil : les prises d'un membre, d'une session et d'un jour
		// sont une seule nouvelle, datée du dernier dépôt de la série.
		sql`
			SELECT
				s.id AS session_id, s.date::text AS session_date, s.title AS session_title,
				COALESCE(MAX(u.display_name), MAX(r.uploaded_by)) AS author,
				COUNT(*)::int AS recording_count, MAX(r.created_at) AS created_at,
				ARRAY_AGG(DISTINCT so.title ORDER BY so.title) AS song_titles
			FROM recordings r
			JOIN sessions s ON s.id = r.session_id
			JOIN songs so ON so.id = r.song_id
			LEFT JOIN users u ON u.id = r.uploaded_by_user_id
			WHERE s.group_id = ${groupId} AND r.created_at IS NOT NULL
			GROUP BY s.id, s.date, s.title, COALESCE(r.uploaded_by_user_id::text, r.uploaded_by),
				date_trunc('day', r.created_at)
			ORDER BY MAX(r.created_at) DESC, MIN(r.id) DESC
			LIMIT ${ACTIVITY_LIMIT}
		`,
		// Morceaux créés à la volée sous un titre provisoire : ils ne se renomment que
		// si on les voit s'accumuler. Un morceau abandonné n'attend plus rien.
		sql`
			SELECT COUNT(*)::int AS count
			FROM songs
			WHERE group_id = ${groupId}
			  AND starts_with(title, ${PLACEHOLDER_SONG_PREFIX})
			  AND status IS DISTINCT FROM 'abandonne'
		`,
		pendingImportsQuery,
		// « Tu viens ? » sans réponse : c'est ici qu'elle attend, la cloche se lit et s'oublie.
		pendingAttendance(userId, groupId),
		sql<{ created_at: Date }[]>`SELECT created_at FROM groups WHERE id = ${groupId}`,
	])

	const lastTracks = lastSession
		? await sql`
			SELECT
				r.id, r.take, r.duration_s, r.song_id, so.title AS song_title,
				(SELECT COUNT(*)::int FROM comments c WHERE c.recording_id = r.id) AS comment_count
			FROM recordings r
			JOIN songs so ON so.id = r.song_id
			WHERE r.session_id = ${lastSession.id} AND r.file_path IS NOT NULL
			ORDER BY so.title, r.take
		`
		: []

	// Indisponibilités des membres : elles n'ont pas de group_id (elles suivent la
	// personne, pas un groupe), d'où le filtre par appartenance comme sur /agenda.
	// Celles d'un jour « à venir » s'affichent sur sa carte — c'est là qu'elles comptent ;
	// les autres restent en une ligne, les plus proches d'abord.
	const upcomingDates = upcoming.map((i) => i.date)
	// Un membre pris ce jour-là par un autre groupe n'est pas plus disponible : même ligne.
	const [unavailabilities, busyDays] = await Promise.all([
		sql<{ date: string; author: string }[]>`
			SELECT e.date::text AS date, COALESCE(u.display_name, e.author) AS author
			FROM calendar_events e
			LEFT JOIN users u ON u.id = e.user_id
			WHERE e.type = 'indisponibilite'
			  AND e.date >= CURRENT_DATE
			  AND e.user_id IN (SELECT user_id FROM user_groups WHERE group_id = ${groupId})
			ORDER BY e.date ASC, author ASC
			LIMIT 30
		`,
		listBusyDays(groupId)
	])
	const otherUnavailabilities = [...unavailabilities, ...busyDays.map((b) => ({ date: b.date, author: b.name }))]
		.filter((u) => !upcomingDates.includes(u.date))
		.sort((a, b) => a.date.localeCompare(b.date) || a.author.localeCompare(b.author, 'fr'))
		.slice(0, 4)

	const [next, ...later] = upcoming
	const [attendanceByEvent, programByEvent, photo] = await Promise.all([
		listAttendance(groupId, upcoming.map((a) => a.event_id)),
		listEventPrograms(groupId, next ? [next.event_id] : []),
		next ? activityPhoto(groupId, next.session_id) : null
	])
	const nextAttendance = next && attendanceByEvent.get(next.event_id)
	const members = nextAttendance?.members ?? []
	const avatars = await avatarVersions(members.map((m) => m.user_id))

	return {
		lastSession: lastSession ?? null,
		lastTracks,
		nextActivity: next
			? {
				...next,
				members: members.map((m) => ({ ...m, avatar_version: avatars.get(m.user_id) ?? null })),
				asked: !!nextAttendance && (nextAttendance.requested || members.some((m) => m.response)),
				open: nextAttendance?.open ?? false,
				program: (programByEvent.get(next.event_id) ?? []).map((s) => s.song_title),
				photo,
			}
			: null,
		laterItems: later.map((a) => ({
			...a,
			absents: groupAttendance(attendanceByEvent.get(a.event_id)?.members ?? []).absent.map((m) => m.name),
		})),
		// Sauf si l'on a joué depuis : c'est alors la session à réécouter qui compte.
		missingTakes: missingTakes && missingTakes.date >= (lastSession?.date ?? '') ? missingTakes : null,
		otherUnavailabilities,
		playlists,
		setlists,
		posts,
		recentComments,
		recentSessions,
		recentRecordings,
		// Comme dans /fil : à partir de son heure, et pas pour un groupe créé après.
		reviewCards: REVIEW_CARDS.filter((c) => Date.parse(c.at) <= Date.now() && group && group.created_at.getTime() < Date.parse(c.at)),
		placeholderSongCount: placeholders?.count ?? 0,
		pendingImportCount,
		pendingAttendance: myPendingAttendance,
	}
}
