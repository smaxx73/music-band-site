import sql from './db'
import type { RecordingTrack } from '$lib/player.svelte'
import type { CoverSong } from '$lib/songs'

/**
 * Les playlists du groupe, pour la bibliothèque : de quoi dessiner chaque pochette (les
 * premiers morceaux distincts, dans l'ordre) et la lancer sans ouvrir sa page.
 */
export type PlaylistSummary = {
	id: number
	name: string
	description: string | null
	created_by: string
	item_count: number
	total_duration_s: number
	covers: CoverSong[]
	tracks: RecordingTrack[]
}

export async function listPlaylists(groupId: number): Promise<PlaylistSummary[]> {
	const playlists = await sql<Omit<PlaylistSummary, 'covers' | 'tracks'>[]>`
		SELECT p.id, p.name, p.description, COALESCE(MAX(u.display_name), p.created_by) AS created_by,
		       COUNT(pi.id)::int AS item_count, COALESCE(SUM(r.duration_s), 0)::int AS total_duration_s
		FROM playlists p
		LEFT JOIN users u ON u.id = p.created_by_user_id
		LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
		LEFT JOIN recordings r ON r.id = pi.recording_id
		WHERE p.group_id = ${groupId}
		GROUP BY p.id
		ORDER BY p.updated_at DESC NULLS LAST, p.created_at DESC
	`
	if (playlists.length === 0) return []

	const items = await sql<{
		playlist_id: number; recording_id: number; take: number; duration_s: number | null
		song_id: number; song_title: string; session_date: string; cover_version: number | null
	}[]>`
		SELECT pi.playlist_id, r.id AS recording_id, r.take, r.duration_s,
		       s.id AS song_id, s.title AS song_title, ses.date AS session_date,
		       floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
		FROM playlist_items pi
		JOIN recordings r ON r.id = pi.recording_id AND r.file_path IS NOT NULL
		JOIN songs s ON s.id = r.song_id
		JOIN sessions ses ON ses.id = r.session_id
		LEFT JOIN song_covers sc ON sc.song_id = s.id
		WHERE pi.playlist_id = ANY(${playlists.map((p) => p.id)})
		ORDER BY pi.playlist_id, pi.position
	`

	return playlists.map((p) => {
		const own = items.filter((i) => i.playlist_id === p.id)
		return {
			...p,
			covers: firstCovers(own.map((i) => ({ id: i.song_id, title: i.song_title, cover_version: i.cover_version }))),
			tracks: own.map((i) => ({
				recordingId: i.recording_id, songId: i.song_id, songTitle: i.song_title,
				take: i.take, sessionDate: i.session_date, durationS: i.duration_s, coverVersion: i.cover_version
			}))
		}
	})
}

/** Les pochettes seules, sans les pistes (fil d'actualité). Droits vérifiés par l'appelant. */
export async function playlistCovers(ids: number[]): Promise<Map<number, CoverSong[]>> {
	const covers = new Map<number, CoverSong[]>()
	if (ids.length === 0) return covers
	const rows = await sql<(CoverSong & { playlist_id: number })[]>`
		SELECT pi.playlist_id, s.id, s.title, floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
		FROM playlist_items pi
		JOIN recordings r ON r.id = pi.recording_id
		JOIN songs s ON s.id = r.song_id
		LEFT JOIN song_covers sc ON sc.song_id = s.id
		WHERE pi.playlist_id = ANY(${ids})
		ORDER BY pi.playlist_id, pi.position
	`
	for (const id of ids) {
		covers.set(id, firstCovers(rows.filter((r) => r.playlist_id === id).map(({ playlist_id: _p, ...song }) => song)))
	}
	return covers
}

/** Le navigateur n'a besoin que des quatre premiers morceaux distincts. */
function firstCovers(songs: CoverSong[]): CoverSong[] {
	const seen = new Set<number>()
	return songs.filter((s) => !seen.has(s.id) && seen.add(s.id)).slice(0, 4)
}
