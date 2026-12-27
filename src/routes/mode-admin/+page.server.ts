import type { Actions, PageServerLoad } from './$types'
import { error, fail, redirect } from '@sveltejs/kit'
import {
	activateAdminMode, confirmEnrolment, leaveAdminMode, readEnrolment, secondFactorStatus, startEnrolment
} from '$lib/server/admin-mode'
import { loginRedirect, safeRedirectTarget } from '$lib/redirect'
import { isAdmin } from '$lib/types'

// Hors de /admin, que hooks.server.ts ferme tant que le mode est éteint. Seule page à décider
// sur `granted_role` : on y vient justement chercher le rôle effectif.
function grantedAdmin(locals: App.Locals) {
	if (!locals.user || !isAdmin(locals.user.granted_role)) error(403, 'Accès réservé aux administrateurs')
	return locals.user
}

const destination = (url: URL) => safeRedirectTarget(url.searchParams.get('redirectTo')) ?? '/admin'

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	const user = grantedAdmin(locals)
	const factor = await secondFactorStatus(user.id)
	return { linked: factor !== null, recoveryLeft: factor?.recoveryLeft ?? 0, destination: destination(url) }
}

export const actions: Actions = {
	activate: async ({ request, locals, cookies, url }) => {
		const user = grantedAdmin(locals)
		const code = String((await request.formData()).get('code') ?? '')
		const result = await activateAdminMode(cookies, user.id, code)
		if (!result.ok) return fail(result.status, { action: 'activate' as const, error: result.error })
		redirect(303, destination(url))
	},

	start: async ({ request, locals }) => {
		const user = grantedAdmin(locals)
		const password = String((await request.formData()).get('password') ?? '')
		const result = await startEnrolment(user, password)
		if (!result.ok) return fail(result.status, { action: 'start' as const, error: result.error })
		const { ok: _ok, ...pending } = result
		return { action: 'link' as const, ...pending }
	},

	confirm: async ({ request, locals, cookies }) => {
		const user = grantedAdmin(locals)
		const data = await request.formData()
		const pending = readEnrolment(user, String(data.get('enrolment') ?? ''))
		if (!pending) return fail(400, { action: 'start' as const, error: 'Cette étape a expiré. Recommence avec ton mot de passe.' })

		const result = await confirmEnrolment(
			cookies, user.id, pending.secret, String(data.get('code') ?? ''), user.admin_until !== null
		)
		if (!result.ok) return fail(result.status, { action: 'link' as const, error: result.error, ...pending })
		return { action: 'linked' as const, recoveryCodes: result.recoveryCodes }
	},

	quit: async ({ request, cookies }) => {
		const from = safeRedirectTarget(String((await request.formData()).get('from') ?? ''))
		leaveAdminMode(cookies)
		// Une page d'administration ne s'ouvre plus : retour au tableau de bord.
		redirect(303, !from || /^\/(admin|mode-admin)(\/|\?|$)/.test(from) ? '/' : from)
	}
}
