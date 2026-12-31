import type { PageServerLoad } from './$types'
import { error, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { loginRedirect } from '$lib/redirect'
import { retargetActiveGroup } from '$lib/server/group-scope'
import { practiceSheet, practiceTake } from '$lib/server/practice'
import { validId } from '$lib/server/score-documents'

export const load: PageServerLoad = async ({ locals, params, url, cookies, isDataRequest }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	const id = validId(params.id)
	if (!id) error(400, 'Morceau invalide')
	const [song] = await sql<{ id: number; title: string; cover_version: number | null; tempo_bpm: number | null; reference_duration_s: number | null; has_takes: boolean }[]>`
		SELECT s.id, s.title, s.tempo_bpm, s.reference_duration_s,
		       EXISTS (SELECT 1 FROM recordings r WHERE r.song_id = s.id AND r.file_path IS NOT NULL) AS has_takes,
		       floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
		FROM songs s LEFT JOIN song_covers sc ON sc.song_id = s.id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
	`
	if (!song) {
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'song', id)
		error(404, 'Morceau introuvable')
	}
	const wanted = url.searchParams.get('prise') ?? ''
	const { saved, sheet } = await practiceSheet(id)
	const practice = sheet?.beats.length ? await practiceTake(id, sheet, wanted === 'aucune' ? 'none' : validId(wanted) ?? (url.searchParams.has('corriger') ? 'closest' : null)) : null
	// La prise choisie reste la même d'une correction à l'autre : elle passe dans l'adresse.
	if (!wanted && practice?.current && url.searchParams.has('corriger')) redirect(302, `/songs/${id}/jouer?prise=${practice.current.id}&corriger`)
	return { song: { ...song }, saved, sheet, practice }
}
