import type { PageServerLoad } from './$types'
import { error, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { loginRedirect } from '$lib/redirect'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { songSheet, validId } from '$lib/server/score-documents'

export const load: PageServerLoad = async ({ locals, params, url, cookies, isDataRequest }) => {
	const id = validId(params.id)
	if (!id) error(400, 'Morceau invalide')
	// La feuille se lit sur la page du morceau : un ancien lien y mène, sans ouvrir l'atelier.
	if (!url.searchParams.has('modifier')) redirect(302, `/songs/${id}#feuille`)
	if (!locals.user) redirect(302, loginRedirect(url))
	const [song] = await sql<{ id: number; title: string; lyrics: string | null; music_notes: string | null }[]>`
		SELECT id, title, lyrics, music_notes FROM songs
		WHERE id = ${id} AND group_id = ${locals.user.current_group_id}
	`
	if (!song) {
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'song', id)
		error(404, 'Morceau introuvable')
	}
	return { song: { ...song }, sheet: await songSheet(locals.user, id), with_grid: url.searchParams.has('grille') }
}
