import sql from './db'
import type { Setlist, SetlistProgramItem } from '$lib/types'

/**
 * Lecture des setlists du groupe. Le temps total ne se stocke pas : il se somme
 * depuis `songs.reference_duration_s`, qui peut changer à tout moment dans /songs.
 * Les morceaux sans durée de référence sont comptés à part — un total qui les
 * compterait pour zéro se lirait comme un total exact.
 */

export type SetlistRow = Setlist & {
	song_count: number
	total_duration_s: number
	missing_duration_count: number
	/** Vrai si le morceau passé à `listSetlists` y est déjà programmé ; `false` sinon. */
	contains_song: boolean
	/** Les titres du programme, dans l'ordre : l'affiche de la setlist en montre les premiers. */
	song_titles: string[]
	/** Photo déposée (`setlist_photos`) ; `null` : la scène dessinée. */
	photo_version: number | null
	photo_veil: number | null
}

/** Le nom de l'auteur est relu depuis `users` ; `created_by` n'est qu'un repli. */
const SUMMARY_COLUMNS = sql`
	COUNT(si.id)::int AS song_count,
	COALESCE(SUM(so.reference_duration_s), 0)::int AS total_duration_s,
	COUNT(si.id) FILTER (WHERE so.reference_duration_s IS NULL)::int AS missing_duration_count,
	COALESCE(ARRAY_AGG(so.title ORDER BY si.position) FILTER (WHERE so.id IS NOT NULL), ARRAY[]::TEXT[]) AS song_titles,
	(SELECT floor(EXTRACT(EPOCH FROM sp.updated_at) * 1000)::float8 FROM setlist_photos sp WHERE sp.setlist_id = s.id) AS photo_version,
	(SELECT sp.veil FROM setlist_photos sp WHERE sp.setlist_id = s.id) AS photo_veil
`

/**
 * `songId` sert au sélecteur « ajouter à une setlist » d'une vue morceau : chaque
 * setlist dit si elle programme déjà ce morceau, plutôt que de laisser l'utilisateur
 * découvrir le doublon au clic.
 */
export function listSetlists(groupId: number, songId: number | null = null) {
	return sql<SetlistRow[]>`
		SELECT
			s.*, COALESCE(MAX(u.display_name), s.created_by) AS created_by, ${SUMMARY_COLUMNS},
			${songId === null ? false : sql`EXISTS (
				SELECT 1 FROM setlist_items membership
				WHERE membership.setlist_id = s.id AND membership.song_id = ${songId}
			)`} AS contains_song
		FROM setlists s
		LEFT JOIN users u ON u.id = s.created_by_user_id
		LEFT JOIN setlist_items si ON si.setlist_id = s.id
		LEFT JOIN songs so ON so.id = si.song_id
		WHERE s.group_id = ${groupId}
		GROUP BY s.id
		ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
	`
}

/** Plusieurs setlists d'un coup, pour le fil. */
export function listSetlistsByIds(ids: number[], groupId: number) {
	if (ids.length === 0) return Promise.resolve([])
	return sql<SetlistRow[]>`
		SELECT
			s.*, COALESCE(MAX(u.display_name), s.created_by) AS created_by, ${SUMMARY_COLUMNS},
			false AS contains_song
		FROM setlists s
		LEFT JOIN users u ON u.id = s.created_by_user_id
		LEFT JOIN setlist_items si ON si.setlist_id = s.id
		LEFT JOIN songs so ON so.id = si.song_id
		WHERE s.id = ANY(${ids}) AND s.group_id = ${groupId}
		GROUP BY s.id
	`
}

/** Une setlist du groupe actif, ou `null` — le 404 appartient à l'appelant. */
export async function getSetlist(id: number, groupId: number): Promise<SetlistRow | null> {
	const [setlist] = await sql<SetlistRow[]>`
		SELECT s.*, COALESCE(MAX(u.display_name), s.created_by) AS created_by, ${SUMMARY_COLUMNS}, false AS contains_song
		FROM setlists s
		LEFT JOIN users u ON u.id = s.created_by_user_id
		LEFT JOIN setlist_items si ON si.setlist_id = s.id
		LEFT JOIN songs so ON so.id = si.song_id
		WHERE s.id = ${id} AND s.group_id = ${groupId}
		GROUP BY s.id
	`
	return setlist ?? null
}

export function setlistItems(setlistId: number) {
	return sql<SetlistProgramItem[]>`
		SELECT
			si.id, si.setlist_id, si.song_id, si.position,
			so.title    AS song_title,
			so.composer AS song_composer,
			so.key      AS song_key,
			so.status   AS song_status,
			so.reference_duration_s,
			so.tempo_kind, so.tempo_bpm, so.tempo_count,
			floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version,
			EXISTS (SELECT 1 FROM score_documents d WHERE d.song_id = so.id) AS has_sheet,
			(SELECT COUNT(*)::int FROM song_attachments a WHERE a.song_id = so.id) AS attachment_count
		FROM setlist_items si
		JOIN songs so ON so.id = si.song_id
		LEFT JOIN song_covers sc ON sc.song_id = so.id
		WHERE si.setlist_id = ${setlistId}
		ORDER BY si.position ASC
	`
}
