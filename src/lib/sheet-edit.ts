import type { SheetLoss } from './practice'

/**
 * Récrire la feuille du groupe depuis un écran qui la montre, sans passer par l'atelier : corriger un accord
 * dans « Jouer », reprendre la grille de référence. Même garde que dans l'atelier : une version plus récente
 * n'est jamais écrasée, et ce que « Jouer » y perdrait se demande d'abord.
 */
export type SheetText = { title: string; manifest: { id: number; type: string; label: string }[]; contents: Record<string, string> }
/** La feuille d'avant, pour « Défaire », et la version qu'on vient d'écrire. */
export type SheetRewrite = { before: SheetText; revision: number }
/** `stale` : enregistrée ailleurs entre-temps. `given-up` : l'auteur a renoncé devant ce que « Jouer » y perdrait. */
export type SheetRefusal = 'stale' | 'given-up'

async function call(id: number, init?: RequestInit) {
	const response = await fetch(`/api/score-documents/${id}`, init && { ...init, headers: { 'Content-Type': 'application/json' } }).catch(() => null)
	const body = await response?.json().catch(() => null)
	return { status: response?.status ?? 0, body }
}
const refused = (body: { error?: string } | null) => new Error(body?.error ?? 'Le serveur ne répond pas.')

/** Enregistre ce texte par-dessus la version `revision`. Sans `sure`, la perte éventuelle est acceptée. */
export async function saveSheet(id: number, songId: number, text: SheetText, revision: number, sure?: (loss: SheetLoss) => Promise<boolean>): Promise<number | SheetRefusal> {
	const { title, manifest, contents } = text
	const { status, body } = await call(id, { method: 'PATCH', body: JSON.stringify({ title, song_id: songId, manifest, contents, expected_revision: revision, accept: !sure }) })
	if (status === 200) return body.document.revision
	if (status !== 409) throw refused(body)
	if (body?.reason !== 'practice' || !sure) return 'stale'
	return (await sure(body.loss)) ? saveSheet(id, songId, text, revision) : 'given-up'
}

/** `edit` reçoit les sources des blocs de texte, dans l'ordre de la feuille affichée ; `null` : une faute l'en empêche. */
export async function rewriteSheet(shown: { id: number; revision: number }, songId: number, edit: (sources: string[]) => string[] | null, sure: (loss: SheetLoss) => Promise<boolean>): Promise<SheetRewrite | SheetRefusal> {
	const { status, body } = await call(shown.id)
	if (status !== 200) throw refused(body)
	const before: SheetText & { revision: number } = body.document
	// Les places des accords sont celles de la feuille affichée.
	if (before.revision !== shown.revision) return 'stale'
	const ids = before.manifest.filter((block) => block.type === 'chordpro').map((block) => block.id)
	const sources = edit(ids.map((id) => before.contents[id] ?? ''))
	if (!sources) throw new Error('Cette mesure a une faute : corrige-la d’abord dans la feuille.')
	const contents = { ...before.contents, ...Object.fromEntries(ids.map((id, i) => [id, sources[i]])) }
	const saved = await saveSheet(shown.id, songId, { ...before, contents }, before.revision, sure)
	return typeof saved === 'number' ? { before, revision: saved } : saved
}
