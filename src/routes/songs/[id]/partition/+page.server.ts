import type { PageServerLoad } from './$types'
import { error, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { loginRedirect } from '$lib/redirect'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { canDeleteScoreDocument, sheetState, validId } from '$lib/server/score-documents'

export const load: PageServerLoad = async ({ locals, params, url, cookies, isDataRequest }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	const id = validId(params.id)
	if (!id) error(400, 'Morceau invalide')
	const [song] = await sql`
		SELECT s.id, s.title, s.lyrics, s.music_notes, s.reference_duration_s, s.tempo_bpm,
		       floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
		FROM songs s LEFT JOIN song_covers sc ON sc.song_id = s.id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
	`
	if (!song) {
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'song', id)
		error(404, 'Morceau introuvable')
	}

	// La feuille arrive avec la page : elle s'ouvre en lecture, sans attendre un second
	// aller-retour pour afficher ce qu'on vient lire.
	const document = await sheetState({ song_id: id })
	const [row] = document ? await sql<{ user_id: number | null }[]>`SELECT user_id FROM score_documents WHERE id = ${document.id}` : []
	const originals = document
		? await sql`SELECT block_id, file_name, format, warning FROM score_originals WHERE document_id = ${document.id}`
		: []
	const sheet = document && row
		? {
				...document,
				can_delete: canDeleteScoreDocument(locals.user, {
					song_id: id,
					user_id: row.user_id,
					group_id: locals.user.current_group_id
				}),
				originals: originals as unknown as {
					block_id: number
					file_name: string
					format: 'musicxml' | 'mxl'
					warning: string | null
				}[]
			}
		: null

	return {
		song: {
			id: song.id as number,
			title: song.title as string,
			lyrics: song.lyrics as string | null,
			music_notes: song.music_notes as string | null,
			reference_duration_s: song.reference_duration_s as number | null,
			tempo_bpm: song.tempo_bpm as number | null,
			cover_version: song.cover_version as number | null
		},
		sheet
	}
}
