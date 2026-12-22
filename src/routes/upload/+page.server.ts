import type { PageServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import { audioActivities } from '$lib/server/activities'
import { activityKey } from '$lib/activity'
import sql from '$lib/server/db'
import { listRecentImports } from '$lib/server/imports'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) {
		return { sessions: [], songs: [], imports: [], selectedSessionId: '', selectedSongId: '' }
	}

	const groupId = locals.user.current_group_id

	const [sessions, songs, imports] = await Promise.all([
		audioActivities(groupId),
		sql`
			SELECT s.id, s.title, s.lyrics, s.music_notes,
			       floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
			FROM songs s
			LEFT JOIN song_covers sc ON sc.song_id = s.id
			WHERE s.group_id = ${groupId} AND s.status != 'abandonne'
			ORDER BY s.title
		`,
		// Les fichiers longs encore en rétention : c'est par là qu'on reprend une découpe.
		listRecentImports(locals.user.id, groupId)
	])

	// Une arrivée depuis une session porte son identifiant dans l'URL. Le valider
	// contre les sessions du groupe avant de le renvoyer : l'interface peut ainsi
	// présélectionner la bonne session dès le rendu serveur.
	const requested = sessions.find((s) => String(s.event_id) === url.searchParams.get('event_id')
		|| (s.id != null && String(s.id) === url.searchParams.get('session_id')))
	const selectedSessionId = requested ? activityKey(requested) : ''
	const requestedSongId = url.searchParams.get('song_id')
	const selectedSongId = songs.some((song) => String(song.id) === requestedSongId)
		? requestedSongId!
		: ''

	return { sessions, songs, imports, selectedSessionId, selectedSongId }
}
