import type { PendingQuery, Row } from 'postgres'
import sql from '$lib/server/db'
import { canDeleteGroupContent, type RoleBearer } from '$lib/types'
import { practiceLoss } from '$lib/server/practice'
import type { SheetLoss } from '$lib/practice'

export type ScoreBlock = { id: number; type: 'chordpro' | 'notation'; label: string }
export type ScorePayload = { title: string; song_id: number | null; manifest: ScoreBlock[]; contents: Record<string, string> }

export function parseScorePayload(input: unknown): ScorePayload | null {
	if (!input || typeof input !== 'object') return null
	const value = input as Record<string, unknown>
	if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 200) return null
	if (value.song_id != null && (!Number.isSafeInteger(value.song_id) || (value.song_id as number) < 1)) return null
	if (!Array.isArray(value.manifest) || value.manifest.length < 1 || value.manifest.length > 100) return null
	if (!value.contents || typeof value.contents !== 'object' || Array.isArray(value.contents)) return null
	const contents = value.contents as Record<string, unknown>
	const ids = new Set<number>()
	for (const block of value.manifest) {
		if (!block || typeof block !== 'object') return null
		if (!Number.isSafeInteger(block.id) || block.id < 1 || ids.has(block.id)) return null
		if (block.type !== 'chordpro' && block.type !== 'notation') return null
		if (typeof block.label !== 'string' || block.label.length > 200) return null
		if (typeof contents[block.id] !== 'string' || (contents[block.id] as string).length > 250_000) return null
		ids.add(block.id)
	}
	return {
		title: value.title.trim(),
		song_id: (value.song_id as number | null) ?? null,
		manifest: value.manifest.map((block) => ({ id: block.id, type: block.type, label: block.label })),
		contents: Object.fromEntries([...ids].map((id) => [id, contents[id] as string]))
	}
}

export function validId(value: string): number | null {
	const id = Number(value)
	return Number.isSafeInteger(id) && id > 0 ? id : null
}

export async function accessibleDocument(id: number, userId: number, groupId: number | null, admin: boolean) {
	const [row] = await sql`
		SELECT d.id, d.song_id, d.user_id, s.group_id FROM score_documents d
		LEFT JOIN songs s ON s.id = d.song_id
		WHERE d.id = ${id} AND (
			(d.song_id IS NULL AND d.user_id = ${userId} AND ${admin})
			OR (d.song_id IS NOT NULL AND s.group_id = ${groupId})
		)
	`
	return (row as { id: number; song_id: number | null; user_id: number | null; group_id: number | null } | undefined) ?? null
}

// La feuille d'un morceau s'écrit à plusieurs, comme une setlist, et se supprime comme
// elle : son auteur ou un admin du groupe. Une feuille libre n'est lisible que de son
// auteur — l'atteindre suffit.
export function canDeleteScoreDocument(
	user: RoleBearer,
	document: { song_id: number | null; user_id: number | null; group_id: number | null }
): boolean {
	return document.song_id === null || canDeleteGroupContent(user, document.group_id, document.user_id)
}

// --- Versions ---

export type SheetVersion = { revision: number; updated_at: string; updated_by: string | null }
/** Une feuille telle qu'enregistrée. `last_block_id` : un bloc neuf prend la suite, pour ne jamais hériter de l'original d'un bloc retiré. */
export type SheetState = SheetVersion & { id: number; title: string; manifest: ScoreBlock[]; contents: Record<string, string>; last_block_id: number; has_versions: boolean }

/** L'identifiant de bloc le plus haut jamais employé par cette feuille, versions comprises. */
const lastBlockId = () => sql`(
	SELECT max((block->>'id')::float8) FROM (
		SELECT d.manifest UNION ALL SELECT v.manifest FROM score_document_revisions v WHERE v.document_id = d.id
	) every_version CROSS JOIN LATERAL jsonb_array_elements(manifest) block
)`

/** `by` : la feuille elle-même, ou celle d'un morceau. L'accès se vérifie avant. */
export async function sheetState(by: { id: number } | { song_id: number }): Promise<SheetState | null> {
	const [row] = await sql<SheetState[]>`
		SELECT d.id, d.revision, d.title, d.manifest, d.contents, d.updated_at, u.display_name AS updated_by,
		       ${lastBlockId()} AS last_block_id,
		       EXISTS (SELECT 1 FROM score_document_revisions v WHERE v.document_id = d.id) AS has_versions
		FROM score_documents d LEFT JOIN users u ON u.id = d.updated_by_user_id
		WHERE ${'id' in by ? sql`d.id = ${by.id}` : sql`d.song_id = ${by.song_id}`}
	`
	return row ?? null
}

/** La feuille d'un morceau du groupe actif, prête pour l'écran : ce qu'on peut en faire et ses originaux importés. */
export async function songSheet(user: RoleBearer & { current_group_id: number | null }, songId: number) {
	const document = await sheetState({ song_id: songId })
	if (!document) return null
	const [[row], originals] = await Promise.all([
		sql<{ user_id: number | null }[]>`SELECT user_id FROM score_documents WHERE id = ${document.id}`,
		sql<{ block_id: number; file_name: string; format: 'musicxml' | 'mxl'; warning: string | null }[]>`
			SELECT block_id, file_name, format, warning FROM score_originals WHERE document_id = ${document.id}`
	])
	return {
		...document,
		can_delete: canDeleteScoreDocument(user, { song_id: songId, user_id: row?.user_id ?? null, group_id: user.current_group_id }),
		originals: [...originals]
	}
}

export type SheetSave =
	| { ok: true; document: SheetState }
	| { ok: false; reason: 'missing' }
	/** Quelqu'un a enregistré entre-temps : sa version. */
	| { ok: false; reason: 'revision'; document: SheetState }
	/** Elle suivait une prise, et la suivrait moins bien. */
	| { ok: false; reason: 'practice'; loss: SheetLoss }

/**
 * Enregistre une feuille par-dessus la version `expected`, qui rejoint les précédentes.
 * `accept` : l'auteur sait ce que « Travailler » y perd, et le veut quand même.
 */
export async function saveScoreDocument(id: number, payload: ScorePayload, { expected, accept, userId }: { expected: number; accept: boolean; userId: number }): Promise<SheetSave> {
	const before = await sheetState({ id })
	if (!before) return { ok: false, reason: 'missing' }
	if (before.revision !== expected) return { ok: false, reason: 'revision', document: before }
	if (payload.song_id !== null && !accept) {
		// Un contrôle qui échoue ne doit pas empêcher d'enregistrer.
		const loss = await practiceLoss(payload.song_id, before, payload).catch((error) => { console.error('Contrôle de la feuille :', error); return null })
		if (loss) return { ok: false, reason: 'practice', loss }
	}
	const saved = await sql.begin(async (tx) => {
		const [row] = await tx<{ revision: number; same: boolean }[]>`
			SELECT revision, title = ${payload.title} AND manifest = ${tx.json(payload.manifest)} AND contents = ${tx.json(payload.contents)} AS same
			FROM score_documents WHERE id = ${id} FOR UPDATE
		`
		if (row?.revision !== expected) return false
		// Rien n'a changé : pas de version de plus.
		if (row.same) return true
		await tx`
			INSERT INTO score_document_revisions (document_id, revision, title, manifest, contents, updated_by_user_id, updated_at)
			SELECT id, revision, title, manifest, contents, updated_by_user_id, updated_at FROM score_documents WHERE id = ${id}
		`
		// L'original d'une partition retirée reste : une version précédente peut la rendre.
		await tx`
			UPDATE score_documents SET title = ${payload.title}, manifest = ${tx.json(payload.manifest)}, contents = ${tx.json(payload.contents)},
				revision = revision + 1, updated_at = now(), updated_by_user_id = ${userId}
			WHERE id = ${id}
		`
		return true
	})
	const document = await sheetState({ id })
	if (!document) return { ok: false, reason: 'missing' }
	return saved ? { ok: true, document } : { ok: false, reason: 'revision', document }
}

/** Le contenu d'une feuille, à lire ailleurs que sur le morceau (`SheetText.svelte`) ; en SQL, `null` sans feuille. */
export const sheetContent = (songId: PendingQuery<Row[]>) => sql`(
	SELECT jsonb_build_object('manifest', d.manifest, 'contents', d.contents) FROM score_documents d WHERE d.song_id = ${songId}
)`

/** Les versions remplacées, la plus récente d'abord, sans leur contenu. */
export const sheetVersions = (id: number) => sql<SheetVersion[]>`
	SELECT v.revision, v.updated_at, u.display_name AS updated_by
	FROM score_document_revisions v LEFT JOIN users u ON u.id = v.updated_by_user_id
	WHERE v.document_id = ${id} ORDER BY v.revision DESC LIMIT 50
`

export async function sheetVersion(id: number, revision: number) {
	const [row] = await sql<(SheetVersion & Pick<SheetState, 'title' | 'manifest' | 'contents'>)[]>`
		SELECT v.revision, v.updated_at, u.display_name AS updated_by, v.title, v.manifest, v.contents
		FROM score_document_revisions v LEFT JOIN users u ON u.id = v.updated_by_user_id
		WHERE v.document_id = ${id} AND v.revision = ${revision}
	`
	return row ?? null
}
