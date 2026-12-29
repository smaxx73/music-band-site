import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { gridRevision } from '$lib/server/recording-grids'
import { resolveGrid } from '$lib/server/grid-route'

/** Une ancienne version, à rouvrir dans l'éditeur : l'enregistrer en fait la version courante. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const revision = Number(params.revision)
	const grid = Number.isSafeInteger(revision) ? await gridRevision(target.take, revision) : null
	return grid ? json(grid) : json({ error: 'Version introuvable.' }, { status: 404 })
}
