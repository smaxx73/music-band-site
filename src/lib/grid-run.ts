import type { GridRun } from './recording-grid-state'

async function ask(path: string, init?: RequestInit): Promise<GridRun> {
	const response = await fetch(path, init)
	const body = await response.json().catch(() => null)
	if (!response.ok) throw new Error(body?.error ?? 'Le serveur ne répond pas.')
	return body
}

/**
 * Fait repérer les mesures d'une prise, pour que la feuille la suive, et attend la fin. Rend ce qui l'a
 * empêché, `null` sinon. `left` : l'écran est passé à autre chose, l'analyse continue sans lui.
 */
export async function analyseTake(recordingId: number, left: () => boolean): Promise<string | null> {
	const url = `/api/recordings/${recordingId}/grid/runs`
	try {
		let run = await ask(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
		while (run.state === 'queued' || run.state === 'running') {
			await new Promise((done) => setTimeout(done, 2000))
			if (left()) return null
			run = await ask(`${url}/${run.id}`)
		}
		return run.state === 'done' ? null : run.error ?? 'L’analyse a été arrêtée.'
	} catch (error) {
		return error instanceof Error ? error.message : 'Le serveur ne répond pas.'
	}
}
