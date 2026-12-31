import type { Actions, PageServerLoad, RequestEvent } from './$types'
import { error, fail } from '@sveltejs/kit'
import { isAdmin } from '$lib/types'
import { isSweepKind, type SweepKind } from '$lib/analysis-sweeps'
import { dropSweep, pauseSweep, resumeSweep, startSweep, sweepsOverview } from '$lib/server/analysis-sweeps'
import { pendingImports } from '$lib/server/music'
import { pendingGridRuns } from '$lib/server/recording-grids'
import { pendingStems } from '$lib/server/recording-stems'

export const load: PageServerLoad = async ({ locals, depends }) => {
	if (!isAdmin(locals.user?.role)) error(403, 'Accès réservé aux administrateurs')
	depends('admin:analyses')
	return {
		analyses: await sweepsOverview(),
		asked: { imports: pendingImports(), grids: pendingGridRuns(), stems: pendingStems() }
	}
}

/** Le droit et le traitement visé, communs à toutes les actions. */
async function target({ request, locals }: RequestEvent): Promise<{ kind: SweepKind; userId: number } | null> {
	if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')
	const kind = (await request.formData()).get('kind')
	return isSweepKind(kind) ? { kind, userId: locals.user.id } : null
}
const unknown = () => fail(400, { error: 'Analyse inconnue.' })

export const actions: Actions = {
	start: async (event) => {
		const asked = await target(event)
		if (!asked) return unknown()
		if (!await startSweep(asked.kind, asked.userId)) return fail(409, { error: 'Une relecture est déjà en route, ou il n’y a aucune prise à relire.' })
	},
	pause: async (event) => {
		const asked = await target(event)
		if (!asked) return unknown()
		await pauseSweep(asked.kind)
	},
	resume: async (event) => {
		const asked = await target(event)
		if (!asked) return unknown()
		await resumeSweep(asked.kind)
	},
	drop: async (event) => {
		const asked = await target(event)
		if (!asked) return unknown()
		await dropSweep(asked.kind)
	}
}
