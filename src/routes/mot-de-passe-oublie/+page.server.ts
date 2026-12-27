import type { Actions, PageServerLoad } from './$types'
import { fail } from '@sveltejs/kit'
import { clientAddress } from '$lib/server/client-address'
import { canSendMail } from '$lib/server/mailer'
import { requestReset, RESET_MINUTES } from '$lib/server/password-reset'

// Ouverte aussi à un membre connecté : son profil demande le mot de passe actuel pour en changer.
export const load: PageServerLoad = () => ({ available: canSendMail(), minutes: RESET_MINUTES })

export const actions: Actions = {
	default: async ({ request, url, getClientAddress }) => {
		const data = await request.formData()
		const result = requestReset(data.get('identifier'), clientAddress(getClientAddress), url)
		if (!result.ok) return fail(result.status, { error: result.error })
		return { sent: true }
	}
}
