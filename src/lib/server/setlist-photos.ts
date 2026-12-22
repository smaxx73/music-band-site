import sql from './db'
import { imageFrame } from './ffmpeg'
import { detectImageMime } from './images'
import type { PhotoResult } from './session-photos'
import { SESSION_PHOTO_MAX_BYTES, SESSION_PHOTO_VEIL, type SessionPhoto } from '$lib/session-photo'

// Photo d'une setlist : mêmes règles que celle d'une session (session-photos.ts). Tout
// membre du groupe la dépose ; une setlist hors du groupe actif répond 404.

// Le bandeau est large, l'affiche de la bibliothèque est haute : chacun est taillé dans
// l'original, pour qu'une affiche de concert verticale ne perde pas son haut et son bas.
const BANNER = { width: 1600, height: 600 }
const POSTER = { width: 480, height: 640 }

const PHOTO_COLUMNS = sql`floor(EXTRACT(EPOCH FROM updated_at) * 1000)::float8 AS version, veil`

function fail(status: number, error: string): PhotoResult<never> {
	return { ok: false, status, error }
}

async function setlistInGroup(setlistId: number, groupId: number): Promise<boolean> {
	const [setlist] = await sql`SELECT id FROM setlists WHERE id = ${setlistId} AND group_id = ${groupId}`
	return !!setlist
}

export async function setSetlistPhoto(
	groupId: number,
	userId: number,
	setlistId: number,
	file: FormDataEntryValue | null,
	/** Réglé en même temps que la photo ; `null` garde celui de la photo remplacée. */
	veil: number | null = null
): Promise<PhotoResult<SessionPhoto>> {
	if (!(await setlistInGroup(setlistId, groupId))) return fail(404, 'Setlist introuvable.')

	if (!(file instanceof File) || file.size === 0) return fail(400, 'Aucune image reçue.')
	if (file.size > SESSION_PHOTO_MAX_BYTES) return fail(413, "L'image ne peut pas dépasser 8 Mo.")

	const data = Buffer.from(await file.arrayBuffer())
	if (!detectImageMime(data)) {
		return fail(415, 'Format non pris en charge : PNG, JPEG, WebP ou GIF uniquement.')
	}

	let image: Buffer, thumbnail: Buffer
	try {
		;[image, thumbnail] = await Promise.all([
			imageFrame(data, BANNER.width, BANNER.height, 'cover'),
			imageFrame(data, POSTER.width, POSTER.height, 'cover')
		])
	} catch (err) {
		console.error(`[setlist-photos] photo de la setlist ${setlistId} illisible`, err)
		return fail(415, "Cette image n'a pas pu être lue.")
	}

	const [photo] = await sql<SessionPhoto[]>`
		INSERT INTO setlist_photos (setlist_id, image, thumbnail, veil, updated_by_user_id)
		VALUES (${setlistId}, ${image}, ${thumbnail}, ${veil ?? SESSION_PHOTO_VEIL.default}, ${userId})
		ON CONFLICT (setlist_id) DO UPDATE
			SET image = EXCLUDED.image, thumbnail = EXCLUDED.thumbnail, updated_at = now(),
			    veil = COALESCE(${veil}::smallint, setlist_photos.veil),
			    updated_by_user_id = EXCLUDED.updated_by_user_id
		RETURNING floor(EXTRACT(EPOCH FROM setlist_photos.updated_at) * 1000)::float8 AS version, setlist_photos.veil
	`
	return { ok: true, value: photo }
}

/** Intensité du voile, déjà validée (`parseSessionPhotoVeil`). */
export async function setSetlistPhotoVeil(
	groupId: number,
	setlistId: number,
	veil: number
): Promise<PhotoResult<SessionPhoto>> {
	if (!(await setlistInGroup(setlistId, groupId))) return fail(404, 'Setlist introuvable.')
	const [photo] = await sql<SessionPhoto[]>`
		UPDATE setlist_photos SET veil = ${veil} WHERE setlist_id = ${setlistId} RETURNING ${PHOTO_COLUMNS}
	`
	if (!photo) return fail(404, "Cette setlist n'a pas de photo.")
	return { ok: true, value: photo }
}

export async function removeSetlistPhoto(groupId: number, setlistId: number): Promise<PhotoResult<null>> {
	if (!(await setlistInGroup(setlistId, groupId))) return fail(404, 'Setlist introuvable.')
	const [deleted] = await sql`DELETE FROM setlist_photos WHERE setlist_id = ${setlistId} RETURNING setlist_id`
	if (!deleted) return fail(404, "Cette setlist n'a pas de photo.")
	return { ok: true, value: null }
}

export async function getSetlistPhoto(
	groupId: number,
	setlistId: number,
	size: 'full' | 'thumb'
): Promise<PhotoResult<Buffer>> {
	const [photo] = await sql<{ image: Buffer }[]>`
		SELECT ${size === 'thumb' ? sql`sp.thumbnail` : sql`sp.image`} AS image
		FROM setlist_photos sp
		JOIN setlists s ON s.id = sp.setlist_id
		WHERE sp.setlist_id = ${setlistId} AND s.group_id = ${groupId}
	`
	if (!photo) return fail(404, 'Photo introuvable.')
	return { ok: true, value: photo.image }
}
