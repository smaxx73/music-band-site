import type { PageServerLoad } from './$types'
import { error } from '@sveltejs/kit'
import { reviewExists, yearReview } from '$lib/server/year-review'
import { findAnnouncement } from '$lib/server/announcements'
import { hasReview } from '$lib/year-review'

export const load: PageServerLoad = async ({ locals, params }) => {
	const year = Number(params.annee)
	// Le layout a déjà renvoyé les visiteurs sans compte vers la connexion.
	if (!locals.user || !/^\d{4}$/.test(params.annee) || !reviewExists(year)) error(404, 'Page introuvable.')
	const review = await yearReview(locals.user.id, locals.user.groups.map((g) => g.id), year)
	const notice = findAnnouncement(`bilan-${year}`)?.id ?? null
	return { year, review: hasReview(review) ? review : null, notice }
}
