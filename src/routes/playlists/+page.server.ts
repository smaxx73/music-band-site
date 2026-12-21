import type { PageServerLoad } from './$types'
import { redirect } from '@sveltejs/kit'
import { listPlaylists } from '$lib/server/playlists'
import { loginRedirect } from '$lib/redirect'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) return { playlists: [] }

	return { playlists: await listPlaylists(locals.user.current_group_id) }
}
