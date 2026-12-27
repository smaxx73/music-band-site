import type { RequestHandler } from './$types'
import { redirect } from '@sveltejs/kit'
import { leaveAdminMode } from '$lib/server/admin-mode'

export const POST: RequestHandler = ({ cookies }) => {
	cookies.delete('band_session', { path: '/' })
	cookies.delete('band_group', { path: '/' })
	leaveAdminMode(cookies)
	redirect(302, '/login')
}
