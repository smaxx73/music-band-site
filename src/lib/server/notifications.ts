import type { Sql, TransactionSql } from 'postgres'
import sql from './db'
import { sessionTypeLabel, type ActivityNotification, type NotificationType } from '$lib/types'
import { formatDateOnly } from '$lib/date'
import { mentionCandidates } from '$lib/mentions'
import { TOGGLE_TYPES } from '$lib/notification-prefs'

type Db = Sql | TransactionSql

// Les notifications sont écrites par fan-out : une ligne par destinataire au moment
// de l'action. C'est ce qui rend possible les actions du menu (lu / non lu / tout lu),
// qui supposent un état de lecture propre à chaque membre.
//
// Chaque membre choisit, par groupe, ce qui lui parvient (`user_groups.notification_prefs`) :
// le filtre est dans le fan-out (`wantedBy`). Les mentions passent toujours.
//
// Les prises déposées d'affilée ne font qu'une ligne : `notifyRecordings` prolonge la
// notification non lue qui annonce déjà les précédentes.
//
// Règle d'or : notifier ne doit jamais faire échouer l'action notifiée. Toutes les
// écritures passent par `notifyGroup`, `notifyRecordings` ou `notifyMentions`, qui avalent
// leurs erreurs après les avoir loguées.

const EXCERPT_MAX = 160
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

// Type des éléments passé à sql.array : sans lui, un tableau vide ne se type pas.
const INT4_OID = 23
const TEXT_OID = 25

export type NotifyInput = {
	groupId: number
	actor: { id: number; display_name: string }
	type: NotificationType
	/** Morceau, nom de playlist, titre de session — mis en valeur à l'écran. */
	subject?: string | null
	/** Texte libre associé (contenu du commentaire, notes) — tronqué ici. */
	excerpt?: string | null
	link: string
	sessionId?: number | null
	recordingId?: number | null
	playlistId?: number | null
	setlistId?: number | null
	postId?: number | null
	/** Événement d'agenda dont on demande la présence (`attendance`) : on y répond depuis la cloche. */
	eventId?: number | null
	/** Prises annoncées (`recording`), pour qu'une suivante s'y ajoute — voir `notifyRecordings`. */
	recordingIds?: number[] | null
}

function truncate(value: string | null | undefined): string | null {
	const text = value?.trim()
	if (!text) return null
	return text.length > EXCERPT_MAX ? text.slice(0, EXCERPT_MAX - 1).trimEnd() + '…' : text
}

/**
 * Condition sur `ug` (la ligne user_groups du destinataire) : ses préférences veulent-elles
 * cette notification ? Une clé absente vaut « oui » — `DEFAULT_NOTIFICATION_PREFS`, que
 * les COALESCE reproduisent. Évaluée dans le fan-out même : pas de lecture préalable des
 * préférences, et rien à changer chez les appelants.
 */
function wantedBy(db: Db, input: NotifyInput) {
	if (input.type === 'comment') {
		return db`(CASE COALESCE(ug.notification_prefs->>'comment', 'all')
			WHEN 'all'  THEN true
			WHEN 'none' THEN false
			ELSE ${involvedIn(db, input)}
		END)`
	}
	if ((TOGGLE_TYPES as readonly string[]).includes(input.type)) {
		return db`COALESCE((ug.notification_prefs->>${input.type})::boolean, true)`
	}
	// Un départ ne regarde que ceux qui gèrent le groupe ; il ne se désactive pas.
	if (input.type === 'member_left') return db`ug.role = 'admin'`
	return db`true`
}

/**
 * « Ce qui me concerne » pour un commentaire : le destinataire a déposé ou créé la cible
 * (prise, setlist, publication), ou il y a déjà commenté. Le commentaire qui notifie est
 * déjà en base, mais il est de l'auteur, qui ne se notifie jamais.
 */
function involvedIn(db: Db, input: NotifyInput) {
	if (input.recordingId) {
		return db`(
			EXISTS (SELECT 1 FROM recordings r WHERE r.id = ${input.recordingId} AND r.uploaded_by_user_id = ug.user_id)
			OR EXISTS (SELECT 1 FROM comments c WHERE c.recording_id = ${input.recordingId} AND c.author_user_id = ug.user_id)
		)`
	}
	if (input.setlistId) {
		return db`(
			EXISTS (SELECT 1 FROM setlists s WHERE s.id = ${input.setlistId} AND s.created_by_user_id = ug.user_id)
			OR EXISTS (SELECT 1 FROM comments c WHERE c.setlist_id = ${input.setlistId} AND c.author_user_id = ug.user_id)
		)`
	}
	if (input.postId) {
		return db`(
			EXISTS (SELECT 1 FROM posts p WHERE p.id = ${input.postId} AND p.author_user_id = ug.user_id)
			OR EXISTS (SELECT 1 FROM comments c WHERE c.post_id = ${input.postId} AND c.author_user_id = ug.user_id)
		)`
	}
	return db`false`
}

/**
 * Une ligne par membre du groupe qui la veut (`wantedBy`), sauf l'auteur de l'action et
 * `excludeUserIds`. Fragment construit par la connexion qui l'exécute : dans une
 * transaction, `tx`.
 */
function fanOut(db: Db, input: NotifyInput, excludeUserIds: number[]) {
	return db`
		INSERT INTO notifications (
			user_id, group_id, type, actor_user_id, actor_name, subject, excerpt, link,
			session_id, recording_id, playlist_id, setlist_id, post_id, event_id, recording_ids
		)
		SELECT
			ug.user_id,
			${input.groupId},
			${input.type},
			${input.actor.id},
			${input.actor.display_name},
			${truncate(input.subject)},
			${truncate(input.excerpt)},
			${input.link},
			${input.sessionId ?? null},
			${input.recordingId ?? null},
			${input.playlistId ?? null},
			${input.setlistId ?? null},
			${input.postId ?? null},
			${input.eventId ?? null},
			${input.recordingIds ? db.array(input.recordingIds, INT4_OID) : null}
		FROM user_groups ug
		WHERE ug.group_id = ${input.groupId} AND ug.user_id <> ${input.actor.id}
		  AND NOT (ug.user_id = ANY(${db.array(excludeUserIds, INT4_OID)}))
		  AND ${wantedBy(db, input)}
	`
}

/**
 * Notifie les membres du groupe qui le veulent (`wantedBy`), sauf l'auteur de l'action
 * et `excludeUserIds`
 * (déjà prévenus autrement, par exemple par une mention).
 * Ne lève jamais : une notification perdue est moins grave qu'un upload refusé.
 */
export async function notifyGroup(input: NotifyInput, excludeUserIds: number[] = []): Promise<void> {
	try {
		await fanOut(sql, input, excludeUserIds)
	} catch (err) {
		console.error('[notifications]', err)
	}
}

/** « Répétition du 12 mars 2026 » quand la session n'a pas de titre : ce qui l'annonce. */
export function sessionNotificationSubject(session: { title: string | null; type: string; date: string }): string {
	return (
		session.title ??
		`${sessionTypeLabel(session.type)} du ${formatDateOnly(session.date, { day: 'numeric', month: 'long', year: 'numeric' })}`
	)
}

// Une prise qui arrive moins de 6 h après la précédente du même auteur, dans la même
// session, rejoint sa notification. Au-delà, c'est une autre nouvelle : une prise ajoutée
// la semaine suivante ne doit pas se fondre dans une notification oubliée.
const MERGE_WINDOW = '6 hours'

type AnnouncedTake = { id: number; take: number; song_id: number; song_title: string; video: boolean }

/** « Sunny », « Sunny et Superstition », « Sunny, Superstition et 2 autres ». */
function songList(titles: string[]): string {
	if (titles.length <= 1) return titles[0] ?? ''
	if (titles.length <= 3) return `${titles.slice(0, -1).join(', ')} et ${titles.at(-1)}`
	return `${titles.slice(0, 2).join(', ')} et ${titles.length - 2} autres`
}

/**
 * Ce que dit la notification de ces prises (rangées dans l'ordre du dépôt). Une seule :
 * son morceau et son numéro, vers elle. Plusieurs : la session et ses morceaux, vers la
 * session — au morceau s'il n'y en a qu'un. Le nombre se lit sur `recording_ids`.
 */
function describeTakes(takes: AnnouncedTake[], sessionId: number, sessionSubject: string) {
	if (takes.length === 1) {
		const [take] = takes
		return {
			subject: take.song_title,
			excerpt: `Prise ${take.take}${take.video ? ' (vidéo)' : ''}`,
			link: `/recording/${take.id}`,
			recordingId: take.id
		}
	}
	const songIds = new Set(takes.map((t) => t.song_id))
	return {
		subject: sessionSubject,
		excerpt: songList([...new Set(takes.map((t) => t.song_title))]),
		link: songIds.size === 1 ? `/sessions/${sessionId}#song-${takes[0].song_id}` : `/sessions/${sessionId}`,
		recordingId: null
	}
}

/**
 * Annonce des prises qui viennent d'être déposées dans une session (upload, découpe,
 * enregistrement perso classé). Chez un membre qui a encore, non lue, la notification des
 * prises précédentes du même auteur dans cette session, déposées il y a moins de
 * `MERGE_WINDOW`, elle est prolongée — « Marc a ajouté 6 prises » — et remonte en tête ;
 * les autres en reçoivent une nouvelle. Une notification déjà lue n'est jamais rouverte :
 * qui a vu les trois premières prises est prévenu des suivantes à part.
 *
 * Les prises sont relues en base : une prise supprimée entre-temps sort du compte.
 * Ne lève jamais, comme `notifyGroup`.
 */
export async function notifyRecordings(input: {
	groupId: number
	actor: { id: number; display_name: string }
	sessionId: number
	recordingIds: number[]
}): Promise<void> {
	if (input.recordingIds.length === 0) return
	const { groupId, actor, sessionId } = input

	try {
		await sql.begin(async (tx) => {
			// Verrouillées : deux dépôts simultanés du même auteur ne s'écrasent pas l'un l'autre.
			const open = await tx<{ id: number; user_id: number; recording_ids: number[] }[]>`
				SELECT n.id, n.user_id,
				       array_remove(COALESCE(n.recording_ids, ARRAY[n.recording_id]), NULL) AS recording_ids
				FROM notifications n
				WHERE n.type = 'recording' AND n.group_id = ${groupId}
				  AND n.actor_user_id = ${actor.id} AND n.session_id = ${sessionId}
				  AND n.read_at IS NULL AND n.created_at > now() - ${MERGE_WINDOW}::interval
				ORDER BY n.created_at DESC, n.id DESC
				FOR UPDATE
			`
			// La plus récente par membre : avant ce regroupement, il pouvait en avoir plusieurs.
			const targets = new Map<number, (typeof open)[number]>()
			for (const row of open) if (!targets.has(row.user_id)) targets.set(row.user_id, row)

			const allIds = [...new Set([...input.recordingIds, ...[...targets.values()].flatMap((t) => t.recording_ids)])]
			const takes = await tx<AnnouncedTake[]>`
				SELECT r.id, r.take, r.song_id, s.title AS song_title, (r.file_path IS NULL) AS video
				FROM recordings r
				JOIN songs s ON s.id = r.song_id
				WHERE r.id = ANY(${tx.array(allIds, INT4_OID)}) AND r.session_id = ${sessionId}
				ORDER BY r.id
			`
			const byId = new Map(takes.map((t) => [t.id, t]))
			const fresh = input.recordingIds.filter((id) => byId.has(id))
			if (fresh.length === 0) return

			const [session] = await tx<{ title: string | null; type: string; date: string }[]>`
				SELECT title, type, date FROM sessions WHERE id = ${sessionId}
			`
			if (!session) return
			const sessionSubject = sessionNotificationSubject(session)

			for (const target of targets.values()) {
				const ids = [...new Set([...target.recording_ids, ...fresh])].filter((id) => byId.has(id)).sort((a, b) => a - b)
				const text = describeTakes(ids.map((id) => byId.get(id)!), sessionId, sessionSubject)
				await tx`
					UPDATE notifications
					SET recording_ids = ${tx.array(ids, INT4_OID)}, recording_id = ${text.recordingId},
					    subject = ${truncate(text.subject)}, excerpt = ${truncate(text.excerpt)},
					    link = ${text.link}, actor_name = ${actor.display_name}, created_at = now()
					WHERE id = ${target.id}
				`
			}

			const text = describeTakes(fresh.map((id) => byId.get(id)!), sessionId, sessionSubject)
			await fanOut(
				tx,
				{ groupId, actor, type: 'recording', sessionId, recordingIds: fresh, ...text },
				[...targets.keys()]
			)
		})
	} catch (err) {
		console.error('[notifications]', err)
	}
}

/**
 * Notifie les membres mentionnés (`@pseudo`) dans `content`, et retourne leurs ids pour
 * que l'appelant ne les prévienne pas une seconde fois. Seuls les membres du groupe
 * comptent — un pseudo d'un autre groupe ne reçoit rien — et jamais l'auteur lui-même.
 * `previousContent` (édition) : une mention déjà présente a déjà été notifiée.
 * Ne lève jamais, comme `notifyGroup`.
 */
export async function notifyMentions(
	input: Omit<NotifyInput, 'type'>,
	content: string,
	previousContent: string | null = null
): Promise<number[]> {
	const candidates = mentionCandidates(content)
	if (candidates.length === 0) return []
	const alreadyMentioned = previousContent ? mentionCandidates(previousContent) : []

	try {
		// Le pseudo est comparé en base : c'est elle qui sait lequel des candidats existe.
		// Un membre déjà mentionné avant l'édition est exclu par la même comparaison.
		const rows = await sql<{ user_id: number }[]>`
			INSERT INTO notifications (
				user_id, group_id, type, actor_user_id, actor_name,
				subject, excerpt, link, session_id, recording_id, playlist_id, setlist_id, post_id
			)
			SELECT
				ug.user_id,
				${input.groupId},
				'mention',
				${input.actor.id},
				${input.actor.display_name},
				${truncate(input.subject)},
				${truncate(input.excerpt)},
				${input.link},
				${input.sessionId ?? null},
				${input.recordingId ?? null},
				${input.playlistId ?? null},
				${input.setlistId ?? null},
				${input.postId ?? null}
			FROM user_groups ug
			JOIN users u ON u.id = ug.user_id
			WHERE ug.group_id = ${input.groupId}
			  AND ug.user_id <> ${input.actor.id}
			  AND u.active
			  AND lower(u.nickname) = ANY(${sql.array(candidates, TEXT_OID)})
			  AND NOT (lower(u.nickname) = ANY(${sql.array(alreadyMentioned, TEXT_OID)}))
			RETURNING user_id
		`
		return rows.map((row) => row.user_id)
	} catch (err) {
		console.error('[notifications]', err)
		return []
	}
}

// Le nom de l'auteur est relu depuis `users` quand le compte existe encore, pour que
// un changement de nom affiché se répercute sur l'historique — comme pour les
// commentaires et les sessions. `actor_name` ne sert que de repli.
//
// Une demande de présence porte sa réponse et dit si l'on peut encore répondre : la
// cloche affiche les boutons sur la ligne, et la question n'a plus cours une fois la
// date passée.
const SELECT_COLUMNS = sql`
	n.id, n.type, n.actor_user_id, n.subject, n.excerpt, n.link, n.read_at, n.created_at,
	COALESCE(u.display_name, n.actor_name) AS actor_name,
	n.event_id,
	COALESCE(cardinality(n.recording_ids), 1) AS item_count,
	ea.response AS attendance,
	COALESCE(ce.attendance_requested AND ce.date >= CURRENT_DATE, false) AS attendance_open
`

const JOINS = sql`
	LEFT JOIN users u ON u.id = n.actor_user_id
	LEFT JOIN calendar_events ce ON ce.id = n.event_id
	LEFT JOIN activity_participants ea ON ea.event_id = n.event_id AND ea.user_id = n.user_id
`

export async function listNotifications(
	userId: number,
	groupId: number,
	options: { unreadOnly?: boolean; limit?: number } = {}
): Promise<ActivityNotification[]> {
	const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT)

	return (await sql<ActivityNotification[]>`
		SELECT ${SELECT_COLUMNS}
		FROM notifications n
		${JOINS}
		WHERE n.user_id = ${userId}
		  AND n.group_id = ${groupId}
		  ${options.unreadOnly ? sql`AND n.read_at IS NULL` : sql``}
		ORDER BY n.created_at DESC, n.id DESC
		LIMIT ${limit}
	`) as unknown as ActivityNotification[]
}

export async function unreadCount(userId: number, groupId: number | null): Promise<number> {
	if (!groupId) return 0
	const [row] = await sql<{ count: number }[]>`
		SELECT COUNT(*)::int AS count
		FROM notifications
		WHERE user_id = ${userId} AND group_id = ${groupId} AND read_at IS NULL
	`
	return row?.count ?? 0
}

/** Non lues par groupe, pour signaler dans le sélecteur ceux où l'on n'est pas. */
export async function unreadByGroup(userId: number): Promise<Record<number, number>> {
	const rows = await sql<{ group_id: number; count: number }[]>`
		SELECT group_id, COUNT(*)::int AS count
		FROM notifications
		WHERE user_id = ${userId} AND read_at IS NULL
		GROUP BY group_id
	`
	return Object.fromEntries(rows.map((r) => [r.group_id, r.count]))
}

/**
 * Le groupe actif vit dans un cookie partagé par tous les onglets : un onglet resté sur
 * le groupe A interrogerait sinon l'API pour le groupe B, basculé ailleurs, et afficherait
 * les notifications de B sur une page de A. Le menu envoie donc le groupe pour lequel il
 * a été rendu ; un écart signifie que l'onglet est périmé et doit se resynchroniser.
 */
export function isStaleGroup(url: URL, currentGroupId: number): boolean {
	const expected = url.searchParams.get('group_id')
	return expected !== null && Number(expected) !== currentGroupId
}

/**
 * Marque une notification lue ou non lue. Le filtre sur `user_id` est la vérification
 * de droit : personne ne touche la notification d'un autre, admin compris.
 * Le filtre sur le groupe garde le menu cohérent avec la pastille, comptée par groupe.
 */
export async function markNotification(
	userId: number,
	groupId: number,
	notificationId: number,
	read: boolean
): Promise<ActivityNotification | null> {
	const [updated] = await sql<{ id: number }[]>`
		UPDATE notifications
		SET read_at = ${read ? sql`now()` : sql`NULL`}
		WHERE id = ${notificationId} AND user_id = ${userId} AND group_id = ${groupId}
		RETURNING id
	`
	if (!updated) return null

	const [full] = await sql<ActivityNotification[]>`
		SELECT ${SELECT_COLUMNS}
		FROM notifications n
		${JOINS}
		WHERE n.id = ${notificationId} AND n.user_id = ${userId}
	`
	return full ?? null
}

/** Tout marquer comme lu, dans le groupe actif uniquement. Retourne le nombre touché. */
export async function markAllRead(userId: number, groupId: number): Promise<number> {
	const updated = await sql`
		UPDATE notifications
		SET read_at = now()
		WHERE user_id = ${userId} AND group_id = ${groupId} AND read_at IS NULL
		RETURNING id
	`
	return updated.length
}
