import type { Actions, PageServerLoad } from './$types'
import { error, fail, redirect } from '@sveltejs/kit'
import { clientAddress } from '$lib/server/client-address'
import { setActiveGroupCookie } from '$lib/server/group-scope'
import { acceptInvitation, createInvitedAccount, readInvitation } from '$lib/server/invitations'
import { setSessionCookie } from '$lib/server/session'

// Le jeton de l'adresse est l'autorisation : la page s'ouvre sans compte. L'ouvrir n'engage à
// rien, les messageries suivant les liens pour les contrôler.
export const load: PageServerLoad = async ({ params, locals, setHeaders }) => {
	setHeaders({ 'Referrer-Policy': 'strict-origin', 'Cache-Control': 'no-store' })
	const invitation = await readInvitation(params.token)
	const role = locals.user?.groups.find((g) => g.id === invitation?.group_id)?.role ?? null
	return { invitation, memberRole: role }
}

export const actions: Actions = {
	join: async ({ params, locals, cookies }) => {
		if (!locals.user) error(401, 'Non autorisé')
		const result = await acceptInvitation(params.token, locals.user.id)
		if (!result.ok) return fail(result.status, { error: result.error })
		setActiveGroupCookie(cookies, result.value.group_id)
		redirect(303, '/')
	},

	create: async ({ request, params, locals, cookies, getClientAddress }) => {
		if (locals.user) return fail(409, { error: 'Tu es déjà connecté : rejoins le groupe avec ce compte.' })
		const data = await request.formData()
		const nickname = data.get('nickname') as string | null
		const result = await createInvitedAccount(
			params.token,
			{
				nickname,
				password: data.get('new_password') as string | null,
				confirmation: data.get('confirm_password') as string | null
			},
			clientAddress(getClientAddress)
		)
		if (!result.ok) return fail(result.status, { error: result.error, nickname })
		setSessionCookie(cookies, result.value.user_id, result.value.password_hash)
		setActiveGroupCookie(cookies, result.value.group_id)
		redirect(303, '/')
	}
}
