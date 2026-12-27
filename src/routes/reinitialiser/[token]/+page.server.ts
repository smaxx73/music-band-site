import type { Actions, PageServerLoad } from './$types'
import { fail } from '@sveltejs/kit'
import { readReset, resetPassword } from '$lib/server/password-reset'

// Le jeton de l'adresse est l'autorisation : la page s'ouvre sans compte. L'ouvrir n'use pas le
// lien, les messageries les suivant pour les contrôler.
export const load: PageServerLoad = async ({ params, setHeaders }) => {
	// Il ne doit ni suivre un lien sortant, ni rester en cache.
	setHeaders({ 'Referrer-Policy': 'strict-origin', 'Cache-Control': 'no-store' })
	const account = await readReset(params.token)
	return { nickname: account?.nickname ?? null }
}

export const actions: Actions = {
	default: async ({ request, params }) => {
		const data = await request.formData()
		const result = await resetPassword(
			params.token,
			data.get('new_password') as string | null,
			data.get('confirm_password') as string | null
		)
		if (!result.ok) return fail(result.status, { error: result.error })
		// Pas de connexion d'office : la refaire vérifie le nouveau mot de passe, et l'enregistre
		// dans le gestionnaire du navigateur.
		return { nickname: result.nickname }
	}
}
