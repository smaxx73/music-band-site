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
	const [song] = await sql<{ id: number; title: string; cover_version: number | null }[]>`
		SELECT s.id, s.title, floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
		FROM songs s LEFT JOIN song_covers sc ON sc.song_id = s.id
		WHERE s.id = ${id} AND s.group_id = ${locals.user.current_group_id}
	`
	if (!song) {
		await retargetActiveGroup(locals.user, { cookies, url, isDataRequest }, 'song', id)
		error(404, 'Morceau introuvable')
	}
	const { saved, sheet } = await practiceSheet(id)
	const practice = sheet?.beats.length ? await practiceTake(id, sheet, validId(url.searchParams.get('prise') ?? '')) : null
	return { song: { ...song }, saved, sheet, practice }
}
