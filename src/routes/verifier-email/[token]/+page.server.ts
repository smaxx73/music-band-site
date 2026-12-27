import type { Actions, PageServerLoad } from './$types'
import { error, fail, redirect } from '@sveltejs/kit'
import { confirmEmail, readVerification } from '$lib/server/account-email'
import { loginRedirect } from '$lib/redirect'

// Ouvrir le lien ne confirme rien : les messageries suivent les liens pour les contrôler. C'est
// le bouton qui confirme, et le compte qui a fait la demande doit être connecté : une adresse
// mal tapée ne donne ainsi rien à celui qui reçoit le lien.
export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	// Le jeton est dans l'adresse : il ne doit pas suivre un lien sortant.
	setHeaders({ 'Referrer-Policy': 'strict-origin', 'Cache-Control': 'no-store' })
	return { verification: await readVerification(params.token, locals.user.id) }
}

export const actions: Actions = {
	default: async ({ locals, params }) => {
		if (!locals.user) error(401, 'Non autorisé')
		const result = await confirmEmail(params.token, locals.user.id)
		if (!result.ok) return fail(result.status, { error: result.error })
		return { success: true }
	}
}
