import sql from './db'

// Fichiers joints à un morceau : partitions et grilles en PDF. Groupe-scopés comme la
// pochette — le morceau doit appartenir au groupe actif, sinon 404 (jamais 403, qui
// confirmerait son existence). Tout membre en dépose ; retirer celui d'un autre revient
// aux admins du groupe (`canDeleteGroupContent`).

export type AttachmentResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string }

function fail(status: number, error: string): AttachmentResult<never> {
	return { ok: false, status, error }
}

// Une partition scannée de plusieurs pages pèse vite quelques Mo. Le fichier passe par
// formData() et vit en mémoire le temps de l'envoi : la borne reste modeste.
export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024
// Plusieurs fichiers d'un coup : la requête est bornée à part, avant d'être lue.
export const ATTACHMENT_MAX_FILES = 10
const ATTACHMENT_MAX_REQUEST = 50 * 1024 * 1024

export type SongAttachment = {
	id: number
	file_name: string
	mime_type: string
	size_bytes: number
	uploaded_by_user_id: number | null
	uploaded_by: string | null
	created_at: Date
}

export function attachmentRequestTooLarge(request: Request): boolean {
	const length = Number(request.headers.get('content-length'))
	return Number.isFinite(length) && length > ATTACHMENT_MAX_REQUEST
}

// Le type est lu dans les octets, jamais repris du navigateur : « %PDF- » en tête.
function isPdf(bytes: Uint8Array): boolean {
	return bytes.length >= 5 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-'
}

function cleanFileName(name: string): string {
	const cleaned = name.replace(/[\\/\x00-\x1f\x7f]/g, '_').trim().slice(0, 200)
	return cleaned || 'partition.pdf'
}

async function songInGroup(songId: number, groupId: number): Promise<boolean> {
	const [song] = await sql`SELECT id FROM songs WHERE id = ${songId} AND group_id = ${groupId}`
	return !!song
}

export async function listSongAttachments(songId: number): Promise<SongAttachment[]> {
	return sql<SongAttachment[]>`
		SELECT a.id, a.file_name, a.mime_type, a.size_bytes, a.uploaded_by_user_id,
		       u.display_name AS uploaded_by, a.created_at
		FROM song_attachments a
		LEFT JOIN users u ON u.id = a.uploaded_by_user_id
		WHERE a.song_id = ${songId}
		ORDER BY a.created_at, a.id
	`
}

/** Tous les fichiers sont vérifiés avant d'en écrire un seul : un envoi passe entier ou pas. */
export async function addSongAttachments(
	groupId: number,
	userId: number,
	songId: number,
	files: FormDataEntryValue[]
): Promise<AttachmentResult<SongAttachment[]>> {
	if (!(await songInGroup(songId, groupId))) return fail(404, 'Morceau introuvable.')

	const received = files.filter((f): f is File => f instanceof File && f.size > 0)
	if (received.length === 0) return fail(400, 'Aucun fichier reçu.')
	if (received.length > ATTACHMENT_MAX_FILES) {
		return fail(400, `${ATTACHMENT_MAX_FILES} fichiers au plus par envoi.`)
	}

	const prepared: { name: string; content: Buffer }[] = []
	for (const file of received) {
		const name = cleanFileName(file.name)
		if (file.size > ATTACHMENT_MAX_BYTES) return fail(413, `« ${name} » dépasse 20 Mo.`)
		const content = Buffer.from(await file.arrayBuffer())
		if (!isPdf(content)) return fail(415, `« ${name} » n'est pas un PDF.`)
		prepared.push({ name, content })
	}

	const ids = await sql.begin(async (tx) => {
		const created: number[] = []
		for (const { name, content } of prepared) {
			const [row] = await tx<{ id: number }[]>`
				INSERT INTO song_attachments (song_id, file_name, mime_type, size_bytes, content, uploaded_by_user_id)
				VALUES (${songId}, ${name}, 'application/pdf', ${content.length}, ${content}, ${userId})
				RETURNING id
			`
			created.push(row.id)
		}
		return created
	})

	const all = await listSongAttachments(songId)
	return { ok: true, value: all.filter((a) => ids.includes(a.id)) }
}

/** Le fichier et ce qu'il faut pour décider du droit de le retirer. */
export async function getSongAttachment(
	groupId: number,
	songId: number,
	attachmentId: number
): Promise<AttachmentResult<{ file_name: string; mime_type: string; content: Buffer }>> {
	const [row] = await sql<{ file_name: string; mime_type: string; content: Buffer }[]>`
		SELECT a.file_name, a.mime_type, a.content
		FROM song_attachments a
		JOIN songs s ON s.id = a.song_id
		WHERE a.id = ${attachmentId} AND a.song_id = ${songId} AND s.group_id = ${groupId}
	`
	if (!row) return fail(404, 'Fichier introuvable.')
	return { ok: true, value: row }
}

export async function findSongAttachmentOwner(
	groupId: number,
	songId: number,
	attachmentId: number
): Promise<AttachmentResult<{ uploaded_by_user_id: number | null }>> {
	const [row] = await sql<{ uploaded_by_user_id: number | null }[]>`
		SELECT a.uploaded_by_user_id
		FROM song_attachments a
		JOIN songs s ON s.id = a.song_id
		WHERE a.id = ${attachmentId} AND a.song_id = ${songId} AND s.group_id = ${groupId}
	`
	if (!row) return fail(404, 'Fichier introuvable.')
	return { ok: true, value: row }
}

export async function removeSongAttachment(songId: number, attachmentId: number): Promise<void> {
	await sql`DELETE FROM song_attachments WHERE id = ${attachmentId} AND song_id = ${songId}`
}
