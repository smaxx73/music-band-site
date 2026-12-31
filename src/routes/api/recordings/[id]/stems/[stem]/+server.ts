import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { resolveGrid } from '$lib/server/grid-route'
import { stemsState } from '$lib/server/recording-stems'
import { attachmentHeader, downloadFileName } from '$lib/server/share-links'
import { stemPath, streamAudioFile } from '$lib/server/storage'
import { isStem, stemLabel } from '$lib/stems'

/** Une piste séparée, par plages. `?download` : le fichier entier, à son nom. */
export const GET: RequestHandler = async ({ locals, params, request, url }) => {
	if (!isStem(params.stem)) return json({ error: 'Piste inconnue.' }, { status: 404 })
	const target = await resolveGrid(locals, params.id)
	if ('response' in target) return target.response
	const missing = () => json({ error: 'Piste introuvable.' }, { status: 404 })
	const { state, absent } = await stemsState(target.take)
	if (state !== 'done') return missing()
	const response = await streamAudioFile(stemPath(target.take.id, params.stem), request)
	if (!response) return missing()
	// `?v=` change à chaque séparation : le morceau déjà reçu peut resservir.
	response.headers.set('Cache-Control', url.searchParams.has('v') ? 'private, max-age=604800, immutable' : 'no-cache')
	if (url.searchParams.has('download')) {
		const [take] = await sql<{ title: string; take: number }[]>`
			SELECT s.title, r.take FROM recordings r JOIN songs s ON s.id = r.song_id WHERE r.id = ${target.take.id}
		`
		const name = downloadFileName(take).replace(/\.mp3$/, ` - ${stemLabel(params.stem, absent).toLowerCase()}.mp3`)
		response.headers.set('Content-Disposition', attachmentHeader(name))
	}
	return response
}
