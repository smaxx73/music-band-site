import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import {
	analyzeImport,
	discardImport,
	importPeaks,
	loadAnyImport,
	loadImport,
	paramsFromQuery
} from '$lib/server/imports'
import { forgetMusicJob } from '$lib/server/music'

/**
 * Relance la détection des silences avec d'autres réglages. Le fichier reste où il
 * est : réaffiner un découpage ne demande jamais de renvoyer l'audio.
 */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })

	const audioImport = await loadImport(locals.user, params.id)
	if (!audioImport) return json({ error: 'Import introuvable.' }, { status: 404 })

	const splitParams = paramsFromQuery(url.searchParams)

	try {
		const [analysis, peaks] = await Promise.all([
			analyzeImport(audioImport, splitParams),
			importPeaks(audioImport.id)
		])
		return json({ import: audioImport, peaks, ...analysis })
	} catch (err) {
		console.error('[imports] analyse', err)
		return json({ error: "Analyse du fichier impossible." }, { status: 500 })
	}
}

/**
 * Abandon : la ligne et les octets partent ensemble, sans attendre la rétention.
 * Vaut aussi pour une découpe déjà validée — purger son original tôt est un droit.
 */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })

	const audioImport = await loadAnyImport(locals.user, params.id)
	if (!audioImport) return json({ error: 'Import introuvable.' }, { status: 404 })

	forgetMusicJob(audioImport.id)
	await discardImport(audioImport.id)
	return json({ success: true })
}
