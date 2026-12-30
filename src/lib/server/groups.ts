import { stat } from 'fs/promises'
import { basename } from 'path'
import type { Sql, TransactionSql } from 'postgres'
import sql from './db'
import { audioPath, originalAudioPath, removeRecordingFiles, stemPath, totalFileSize } from './storage'
import { STEMS } from '$lib/stems'
import { cutPartPaths } from './mp3-cut'
import { revokeMemberShareLinks } from './share-links'
import { imageFrame, imageThumbnail } from './ffmpeg'
import {
	canAssignGroupAdmin,
	canDeleteGroup,
	canManageGroup,
	canViewGroup,
	GROUP_LINK_LABELS,
	GROUP_SHORT_NAME_MAX,
	type GroupLinkField,
	type GroupRole,
	type RoleBearer
} from '$lib/types'
import { detectImageMime, imageRequestTooLarge, type ImageMime } from './images'
import { isGroupEmblem, type GroupEmblem } from '$lib/group-emblem'
import { MAX_INSTRUMENT_LENGTH, MAX_INSTRUMENTS, normalizeInstruments } from '$lib/instruments'
import { readNotificationPrefs, type NotificationPrefs } from '$lib/notification-prefs'

// Les mêmes opérations sont exposées par les form actions (/group, /admin/groups/[id])
// et par les routes API. Elles vivent ici pour que les règles de droits ne soient
// écrites qu'une fois : chaque appelant se contente de rendre l'erreur à son format.
export type GroupOpResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string }

function fail(status: number, error: string): GroupOpResult<never> {
	return { ok: false, status, error }
}

function isUniqueViolation(err: unknown): boolean {
	return (
		typeof err === 'object' &&
		err !== null &&
		'code' in err &&
		(err as { code: string }).code === '23505'
	)
}

export const FORBIDDEN = "Vous n'administrez pas ce groupe."
export const ADMIN_ROLE_RESERVED = 'Seul un super-admin peut gérer les administrateurs de groupe.'

async function currentMemberRole(groupId: number, userId: number): Promise<GroupRole | null> {
	const [row] = await sql<{ role: GroupRole }[]>`
		SELECT role FROM user_groups WHERE group_id = ${groupId} AND user_id = ${userId}
	`
	return row?.role ?? null
}

export async function findActiveUserByNickname(
	nickname: string
): Promise<{ id: number; display_name: string } | null> {
	const [user] = await sql<{ id: number; display_name: string }[]>`
		SELECT id, display_name FROM users WHERE nickname = ${nickname} AND active = true
	`
	return user ?? null
}

/**
 * Nom et nom court. Modification partielle : un champ absent (`undefined`) n'est pas touché,
 * un nom court vide ou identique au nom est retiré.
 */
export async function updateGroupNames(
	actor: RoleBearer,
	groupId: number,
	input: { name?: string | null; short_name?: string | null }
): Promise<GroupOpResult<{ id: number; name: string; short_name: string | null }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	const values: { name?: string; short_name?: string | null } = {}
	if (input.name !== undefined) {
		const name = input.name?.trim()
		if (!name) return fail(400, 'Le nom est obligatoire.')
		if (name.length > 80) return fail(400, 'Le nom ne peut pas dépasser 80 caractères.')
		values.name = name
	}
	if (input.short_name !== undefined) {
		const shortName = input.short_name?.trim() || null
		if (shortName && shortName.length > GROUP_SHORT_NAME_MAX) {
			return fail(400, `Le nom court ne peut pas dépasser ${GROUP_SHORT_NAME_MAX} caractères.`)
		}
		values.short_name = shortName === values.name ? null : shortName
	}

	const fields = Object.keys(values) as (keyof typeof values)[]
	if (fields.length === 0) return fail(400, 'Aucun champ à modifier.')

	try {
		const [group] = await sql<{ id: number; name: string; short_name: string | null }[]>`
			UPDATE groups SET ${sql(values, fields)} WHERE id = ${groupId} RETURNING id, name, short_name
		`
		if (!group) return fail(404, 'Groupe introuvable.')
		return { ok: true, value: group }
	} catch (err) {
		if (isUniqueViolation(err)) return fail(409, 'Ce nom de groupe existe déjà.')
		throw err
	}
}

export async function addGroupMember(
	actor: RoleBearer,
	groupId: number,
	userId: number,
	role: GroupRole = 'member'
): Promise<GroupOpResult<{ user_id: number; group_id: number; role: GroupRole }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)
	if (role === 'admin' && !canAssignGroupAdmin(actor)) return fail(403, ADMIN_ROLE_RESERVED)

	const [group] = await sql`SELECT id FROM groups WHERE id = ${groupId}`
	if (!group) return fail(404, 'Groupe introuvable.')

	const [user] = await sql<{ active: boolean }[]>`
		SELECT active FROM users WHERE id = ${userId}
	`
	if (!user) return fail(404, 'Utilisateur introuvable.')
	if (!user.active) return fail(409, 'Ce compte est désactivé.')

	// DO NOTHING plutôt que DO UPDATE : un ajout ne doit jamais changer le rôle d'un
	// membre existant, sinon un admin de groupe rétrograderait un admin en le « rajoutant ».
	const [member] = await sql<{ user_id: number; group_id: number; role: GroupRole }[]>`
		INSERT INTO user_groups (user_id, group_id, role)
		VALUES (${userId}, ${groupId}, ${role})
		ON CONFLICT (user_id, group_id) DO NOTHING
		RETURNING user_id, group_id, role
	`
	if (!member) return fail(409, 'Cet utilisateur est déjà membre du groupe.')

	return { ok: true, value: member }
}

export async function setGroupMemberRole(
	actor: RoleBearer,
	groupId: number,
	userId: number,
	role: GroupRole
): Promise<GroupOpResult<{ user_id: number; group_id: number; role: GroupRole }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	const existing = await currentMemberRole(groupId, userId)
	if (!existing) return fail(404, 'Membre introuvable.')

	// Attribuer comme retirer le rôle d'admin de groupe relève du superadmin :
	// sans cette symétrie, un admin global pourrait déposer un admin de groupe.
	if ((role === 'admin' || existing === 'admin') && !canAssignGroupAdmin(actor)) {
		return fail(403, ADMIN_ROLE_RESERVED)
	}

	const [member] = await sql<{ user_id: number; group_id: number; role: GroupRole }[]>`
		UPDATE user_groups SET role = ${role}
		WHERE user_id = ${userId} AND group_id = ${groupId}
		RETURNING user_id, group_id, role
	`
	if (!member) return fail(404, 'Membre introuvable.')

	return { ok: true, value: member }
}

/**
 * `revokeLinks` : révoquer aussi les liens d'écoute publics que le membre a créés vers les
 * prises du groupe. Jamais d'office — une prise est au groupe, et ses liens lui servent encore.
 */
export async function removeGroupMember(
	actor: RoleBearer,
	groupId: number,
	userId: number,
	{ revokeLinks = false }: { revokeLinks?: boolean } = {}
): Promise<GroupOpResult<{ user_id: number }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	const existing = await currentMemberRole(groupId, userId)
	if (!existing) return fail(404, 'Membre introuvable.')

	// Retirer un admin du groupe revient à lui retirer son rôle : même réserve.
	// Un admin de groupe qui veut partir passe par `leaveGroup`.
	if (existing === 'admin' && !canAssignGroupAdmin(actor)) return fail(403, ADMIN_ROLE_RESERVED)

	// Un groupe sans membre n'est plus atteignable par personne : son contenu resterait
	// en base sans qu'aucun écran ne puisse l'afficher.
	const [{ count }] = await sql<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM user_groups WHERE group_id = ${groupId}
	`
	if (count <= 1) {
		return fail(409, 'Impossible de retirer le dernier membre du groupe.')
	}

	const deleted = await sql.begin(async (tx) => {
		const [row] = await tx<{ user_id: number }[]>`
			DELETE FROM user_groups
			WHERE user_id = ${userId} AND group_id = ${groupId}
			RETURNING user_id
		`
		if (row && revokeLinks) await revokeMemberShareLinks(tx, groupId, userId)
		return row
	})
	if (!deleted) return fail(404, 'Membre introuvable.')

	return { ok: true, value: deleted }
}

/**
 * Ce qui retient un membre dans chacun de ses groupes, `null` s'il peut partir. Seuls les
 * comptes actifs comptent : un compte désactivé ne peut ni ouvrir le groupe, ni le gérer.
 */
export async function leaveBlocks(userId: number, db: Sql | TransactionSql = sql): Promise<Map<number, string | null>> {
	const rows = await db<{ group_id: number; role: GroupRole; others: number; other_admins: number }[]>`
		SELECT mine.group_id, mine.role,
		       COUNT(u.id)::int AS others,
		       COUNT(u.id) FILTER (WHERE other.role = 'admin')::int AS other_admins
		FROM user_groups mine
		LEFT JOIN user_groups other ON other.group_id = mine.group_id AND other.user_id <> mine.user_id
		LEFT JOIN users u ON u.id = other.user_id AND u.active
		WHERE mine.user_id = ${userId}
		GROUP BY mine.group_id, mine.role
	`
	return new Map(rows.map((row) => [
		row.group_id,
		row.others === 0
			? 'Tu es le dernier membre actif de ce groupe : si tu pars, plus personne ne pourra ouvrir son contenu.'
			: row.role === 'admin' && row.other_admins === 0
				? "Tu es le seul admin de ce groupe. Un super-admin doit d'abord en nommer un autre."
				: null
	]))
}

/**
 * Quitter un groupe de soi-même : pas d'`actor`, l'appelant passe `locals.user.id`. Un admin de
 * groupe le peut aussi, contrairement à `removeGroupMember` : partir ne touche au rôle de
 * personne d'autre. `revokeLinks` : comme pour `removeGroupMember`.
 */
export async function leaveGroup(
	userId: number,
	groupId: number,
	{ revokeLinks = false }: { revokeLinks?: boolean } = {}
): Promise<GroupOpResult<{ group_id: number }>> {
	return sql.begin(async (tx) => {
		// Un départ à la fois : deux admins partant ensemble se croiraient chacun remplacé par l'autre.
		await tx`SELECT id FROM groups WHERE id = ${groupId} FOR UPDATE`
		const blocks = await leaveBlocks(userId, tx)
		if (!blocks.has(groupId)) return fail(404, 'Groupe introuvable.')
		const blocked = blocks.get(groupId)
		if (blocked) return fail(409, blocked)

		await tx`DELETE FROM user_groups WHERE user_id = ${userId} AND group_id = ${groupId}`
		if (revokeLinks) await revokeMemberShareLinks(tx, groupId, userId)
		return { ok: true as const, value: { group_id: groupId } }
	})
}

/**
 * Ce que le membre joue dans ce groupe. Lui seul le dit, depuis son profil : pas de
 * `actor`, l'appelant passe `locals.user.id` — personne n'écrit les instruments d'un autre.
 */
export async function setMemberInstruments(
	userId: number,
	groupId: number,
	raw: readonly unknown[]
): Promise<GroupOpResult<{ instruments: string[] }>> {
	const instruments = normalizeInstruments(raw)
	if (!instruments) {
		return fail(400, `${MAX_INSTRUMENTS} instruments au plus, de ${MAX_INSTRUMENT_LENGTH} caractères chacun.`)
	}

	const [row] = await sql<{ instruments: string[] }[]>`
		UPDATE user_groups SET instruments = ${instruments}
		WHERE user_id = ${userId} AND group_id = ${groupId}
		RETURNING instruments
	`
	if (!row) return fail(404, 'Groupe introuvable.')
	return { ok: true, value: row }
}

/**
 * Ce qui parvient au membre de ce groupe (`notifyGroup` en tient compte). Comme les
 * instruments, lui seul le règle : l'appelant passe `locals.user.id`.
 */
export async function setMemberNotificationPrefs(
	userId: number,
	groupId: number,
	prefs: NotificationPrefs
): Promise<GroupOpResult<{ notification_prefs: NotificationPrefs }>> {
	const [row] = await sql<{ notification_prefs: unknown }[]>`
		UPDATE user_groups SET notification_prefs = ${sql.json(prefs)}
		WHERE user_id = ${userId} AND group_id = ${groupId}
		RETURNING notification_prefs
	`
	if (!row) return fail(404, 'Groupe introuvable.')
	return { ok: true, value: { notification_prefs: readNotificationPrefs(row.notification_prefs) } }
}

// ─── Identité du groupe : liens et logo ───────────────────────────────────

const GROUP_LINK_HOSTS: Record<GroupLinkField, string[]> = {
	youtube_url: ['youtube.com', 'youtu.be'],
	facebook_url: ['facebook.com', 'fb.com'],
	instagram_url: ['instagram.com']
}

export const GROUP_LINK_FIELDS = Object.keys(GROUP_LINK_HOSTS) as GroupLinkField[]

// Les liens sont rendus en `href` pour tous les membres : on n'accepte que le domaine
// attendu, ce qui écarte du même coup `javascript:` et les redirections vers un tiers.
// Un lien saisi sans schéma (« youtube.com/@groupe ») est complété en https.
function normalizeGroupLink(field: GroupLinkField, raw: string | null): GroupOpResult<string | null> {
	const value = raw?.trim()
	if (!value) return { ok: true, value: null }

	const label = GROUP_LINK_LABELS[field]
	if (value.length > 300) return fail(400, `Le lien ${label} est trop long.`)

	let url: URL
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`)
	} catch {
		return fail(400, `Le lien ${label} n'est pas une adresse valide.`)
	}

	const hosts = GROUP_LINK_HOSTS[field]
	const host = url.hostname.toLowerCase()
	if (
		(url.protocol !== 'https:' && url.protocol !== 'http:') ||
		!hosts.some((h) => host === h || host.endsWith(`.${h}`))
	) {
		return fail(400, `Le lien ${label} doit pointer vers ${hosts[0]}.`)
	}
	if (url.pathname.length <= 1) {
		return fail(400, `Le lien ${label} doit mener à la page du groupe, pas à l'accueil du site.`)
	}

	url.protocol = 'https:'
	return { ok: true, value: url.toString() }
}

// Modification partielle : seuls les champs présents dans `input` sont touchés,
// une chaîne vide efface le lien.
export async function updateGroupLinks(
	actor: RoleBearer,
	groupId: number,
	input: Partial<Record<GroupLinkField, string | null>>
): Promise<GroupOpResult<Record<GroupLinkField, string | null>>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	const values: Partial<Record<GroupLinkField, string | null>> = {}
	for (const field of GROUP_LINK_FIELDS) {
		if (!(field in input)) continue
		const normalized = normalizeGroupLink(field, input[field] ?? null)
		if (!normalized.ok) return normalized
		values[field] = normalized.value
	}

	const fields = Object.keys(values) as GroupLinkField[]
	const [group] = fields.length
		? await sql<Record<GroupLinkField, string | null>[]>`
			UPDATE groups SET ${sql(values, fields)} WHERE id = ${groupId}
			RETURNING youtube_url, facebook_url, instagram_url
		`
		: await sql<Record<GroupLinkField, string | null>[]>`
			SELECT youtube_url, facebook_url, instagram_url FROM groups WHERE id = ${groupId}
		`
	if (!group) return fail(404, 'Groupe introuvable.')

	return { ok: true, value: group }
}

export const LOGO_MAX_BYTES = 2 * 1024 * 1024

// Le type part en Content-Type au service du logo : il est lu dans les octets.
type LogoMime = ImageMime

export function logoRequestTooLarge(request: Request): boolean {
	return imageRequestTooLarge(request, LOGO_MAX_BYTES)
}

export async function setGroupLogo(
	actor: RoleBearer,
	groupId: number,
	file: FormDataEntryValue | null
): Promise<GroupOpResult<{ version: number }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	if (!(file instanceof File) || file.size === 0) return fail(400, 'Aucune image reçue.')
	if (file.size > LOGO_MAX_BYTES) return fail(413, 'Le logo ne peut pas dépasser 2 Mo.')

	const data = Buffer.from(await file.arrayBuffer())
	const mime = detectImageMime(data)
	if (!mime) return fail(415, 'Format non pris en charge : PNG, JPEG, WebP ou GIF uniquement.')

	const [group] = await sql`SELECT id FROM groups WHERE id = ${groupId}`
	if (!group) return fail(404, 'Groupe introuvable.')

	const [logo] = await sql<{ version: number }[]>`
		INSERT INTO group_logos (group_id, mime_type, data)
		VALUES (${groupId}, ${mime}, ${data})
		ON CONFLICT (group_id) DO UPDATE
			SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data, updated_at = now(),
			    thumbnail = NULL
		RETURNING floor(EXTRACT(EPOCH FROM updated_at))::float8 AS version
	`
	return { ok: true, value: logo }
}

export async function removeGroupLogo(
	actor: RoleBearer,
	groupId: number
): Promise<GroupOpResult<{ group_id: number }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	const [deleted] = await sql<{ group_id: number }[]>`
		DELETE FROM group_logos WHERE group_id = ${groupId} RETURNING group_id
	`
	if (!deleted) return fail(404, "Ce groupe n'a pas de logo.")

	return { ok: true, value: deleted }
}

/**
 * Logo d'un groupe, **public** : en attendant des pages publiques de groupe, c'est
 * l'image d'aperçu d'un lien d'écoute collé dans une messagerie, dont le robot n'a pas de
 * compte. Un logo est une vitrine, pas un contenu de travail — rien d'autre du groupe
 * ne s'ouvre ainsi.
 */
export async function getGroupLogo(
	groupId: number
): Promise<GroupOpResult<{ mime_type: LogoMime; data: Buffer; version: number }>> {
	const [logo] = await sql<{ mime_type: LogoMime; data: Buffer; version: number }[]>`
		SELECT mime_type, data, floor(EXTRACT(EPOCH FROM updated_at))::float8 AS version
		FROM group_logos WHERE group_id = ${groupId}
	`
	if (!logo) return fail(404, 'Logo introuvable.')

	return { ok: true, value: logo }
}

/** Côté de la miniature : WhatsApp demande au moins 300 px pour un bel aperçu. */
export const LOGO_THUMBNAIL_SIZE = 512

/**
 * Miniature JPEG du logo, pour les aperçus de liens (WhatsApp ignore les images trop
 * lourdes, et un logo peut peser 2 Mo). Fabriquée à la première demande puis gardée en
 * base : un logo change rarement, et ffmpeg ne tourne qu'une fois par version. L'écriture
 * vise la version lue — un logo remplacé entre-temps ne reçoit pas la miniature de l'ancien.
 * `null` si le logo ne se laisse pas réduire : l'appelant se replie sur l'image par défaut.
 */
export async function getGroupLogoThumbnail(
	groupId: number
): Promise<GroupOpResult<{ data: Buffer; version: number } | null>> {
	// `updated_at` en texte : un `Date` JavaScript perdrait les microsecondes, et la
	// comparaison de l'écriture ne retrouverait plus la ligne.
	const [logo] = await sql<{ data: Buffer; thumbnail: Buffer | null; version: number; updated_at: string }[]>`
		SELECT data, thumbnail, updated_at::text, floor(EXTRACT(EPOCH FROM updated_at))::float8 AS version
		FROM group_logos WHERE group_id = ${groupId}
	`
	if (!logo) return fail(404, 'Logo introuvable.')
	if (logo.thumbnail) return { ok: true, value: { data: logo.thumbnail, version: logo.version } }

	let thumbnail: Buffer
	try {
		thumbnail = await imageThumbnail(logo.data, LOGO_THUMBNAIL_SIZE)
	} catch (err) {
		console.error(`[groups] miniature du logo du groupe ${groupId} impossible`, err)
		return { ok: true, value: null }
	}
	await sql`
		UPDATE group_logos SET thumbnail = ${thumbnail}
		WHERE group_id = ${groupId} AND updated_at = ${logo.updated_at}::timestamptz
	`
	return { ok: true, value: { data: thumbnail, version: logo.version } }
}

// ─── Photo du groupe ──────────────────────────────────────────────────────

export const GROUP_PHOTO_MAX_BYTES = 8 * 1024 * 1024

// La carte qu'elle habille est large sur ordinateur (≈ 2,5:1) et en hauteur au téléphone
// (≈ 0,85:1) : un cadre 3:2 laisse à l'écran de quoi recadrer au centre dans les deux sens.
const GROUP_PHOTO_WIDTH = 1500
const GROUP_PHOTO_HEIGHT = 1000

export function groupPhotoRequestTooLarge(request: Request): boolean {
	return imageRequestTooLarge(request, GROUP_PHOTO_MAX_BYTES)
}

export async function setGroupPhoto(
	actor: RoleBearer,
	groupId: number,
	file: FormDataEntryValue | null
): Promise<GroupOpResult<{ group_id: number }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	if (!(file instanceof File) || file.size === 0) return fail(400, 'Aucune image reçue.')
	if (file.size > GROUP_PHOTO_MAX_BYTES) return fail(413, 'La photo ne peut pas dépasser 8 Mo.')

	const data = Buffer.from(await file.arrayBuffer())
	if (!detectImageMime(data)) return fail(415, 'Format non pris en charge : PNG, JPEG, WebP ou GIF uniquement.')

	// Réencodée : ni l'original ni ses métadonnées (EXIF, position GPS) ne sont gardés.
	let image: Buffer
	try {
		image = await imageFrame(data, GROUP_PHOTO_WIDTH, GROUP_PHOTO_HEIGHT, 'cover')
	} catch (err) {
		console.error(`[groups] photo du groupe ${groupId} illisible`, err)
		return fail(415, "Cette image n'a pas pu être lue.")
	}

	const [group] = await sql`SELECT id FROM groups WHERE id = ${groupId}`
	if (!group) return fail(404, 'Groupe introuvable.')

	await sql`
		INSERT INTO group_photos (group_id, image) VALUES (${groupId}, ${image})
		ON CONFLICT (group_id) DO UPDATE SET image = EXCLUDED.image, updated_at = now()
	`
	return { ok: true, value: { group_id: groupId } }
}

export async function removeGroupPhoto(
	actor: RoleBearer,
	groupId: number
): Promise<GroupOpResult<{ group_id: number }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)

	const [deleted] = await sql<{ group_id: number }[]>`
		DELETE FROM group_photos WHERE group_id = ${groupId} RETURNING group_id
	`
	if (!deleted) return fail(404, "Ce groupe n'a pas de photo.")
	return { ok: true, value: deleted }
}

/** Aux membres du groupe. Hors de portée ou absente : même 404. */
export async function getGroupPhoto(viewer: RoleBearer, groupId: number): Promise<GroupOpResult<Buffer>> {
	const [photo] = canViewGroup(viewer, groupId)
		? await sql<{ image: Buffer }[]>`SELECT image FROM group_photos WHERE group_id = ${groupId}`
		: []
	if (!photo) return fail(404, 'Photo introuvable.')
	return { ok: true, value: photo.image }
}

/** Le visuel du groupe sans photo : caisse de tournée, pass de coulisses ou t-shirt. */
export async function setGroupEmblem(
	actor: RoleBearer,
	groupId: number,
	emblem: unknown
): Promise<GroupOpResult<{ emblem: GroupEmblem }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)
	if (!isGroupEmblem(emblem)) return fail(400, 'Visuel inconnu.')

	const [group] = await sql<{ emblem: GroupEmblem }[]>`
		UPDATE groups SET emblem = ${emblem} WHERE id = ${groupId} RETURNING emblem
	`
	if (!group) return fail(404, 'Groupe introuvable.')
	return { ok: true, value: group }
}

// ─── Suppression d'un groupe ──────────────────────────────────────────────
// Opération irréversible et transverse : elle emporte tout le contenu du groupe
// et les fichiers audio correspondants. Réservée au superadmin.

export type GroupDeletionImpact = {
	members: number
	songs: number
	sessions: number
	recordings: number
	comments: number
	playlists: number
	setlists: number
	posts: number
	calendar_events: number
	audio_bytes: number
}

// Chiffre ce que la suppression détruirait, pour l'afficher avant confirmation.
// Les comptes utilisateurs ne sont jamais touchés : seule l'appartenance disparaît.
export async function groupDeletionImpact(groupId: number): Promise<GroupDeletionImpact> {
	const [counts] = await sql<
		{
			members: number
			songs: number
			sessions: number
			recordings: number
			comments: number
			playlists: number
			setlists: number
			posts: number
			calendar_events: number
		}[]
	>`
		SELECT
			(SELECT COUNT(*)::int FROM user_groups     WHERE group_id = ${groupId}) AS members,
			(SELECT COUNT(*)::int FROM songs           WHERE group_id = ${groupId}) AS songs,
			(SELECT COUNT(*)::int FROM sessions        WHERE group_id = ${groupId}) AS sessions,
			(SELECT COUNT(*)::int FROM calendar_events WHERE group_id = ${groupId}) AS calendar_events,
			(SELECT COUNT(*)::int FROM playlists       WHERE group_id = ${groupId}) AS playlists,
			(SELECT COUNT(*)::int FROM setlists        WHERE group_id = ${groupId}) AS setlists,
			(SELECT COUNT(*)::int FROM posts           WHERE group_id = ${groupId}) AS posts,
			(SELECT COUNT(*)::int
			   FROM recordings r
			   JOIN sessions s ON s.id = r.session_id
			  WHERE s.group_id = ${groupId}) AS recordings,
			(SELECT COUNT(*)::int
			   FROM comments c
			   LEFT JOIN recordings r ON r.id = c.recording_id
			   LEFT JOIN sessions s   ON s.id = r.session_id
			   LEFT JOIN setlists sl  ON sl.id = c.setlist_id
			   LEFT JOIN posts p      ON p.id = c.post_id
			  WHERE s.group_id = ${groupId} OR sl.group_id = ${groupId} OR p.group_id = ${groupId}) AS comments
	`

	// Le volume audio est la part la plus concrète de l'impact.
	return { ...counts, audio_bytes: await groupAudioBytes(groupId) }
}

// Place occupée sur le disque par les pistes audio des prises du groupe. Les
// enregistrements perso publiés dans le groupe n'y comptent pas : ils restent à leur
// propriétaire, et partent avec son espace, pas avec le groupe.
export async function groupAudioBytes(groupId: number): Promise<number> {
	const recordingIds = await groupAudioRecordingIds(groupId)
	// L'original d'un son amélioré, ce qu'un recadrage a écarté et les pistes séparées occupent le
	// disque : ils comptent.
	return totalFileSize(
		recordingIds.flatMap((id) => {
			const { head, tail } = cutPartPaths(audioPath(id))
			return [audioPath(id), originalAudioPath(id), head, tail, ...STEMS.map((stem) => stemPath(id, stem))]
		})
	)
}

// Prises qui ont un fichier dans AUDIO_DIR : une prise vidéo seule n'en a pas.
async function groupAudioRecordingIds(groupId: number): Promise<number[]> {
	const rows = await sql<{ id: number }[]>`
		SELECT r.id
		FROM recordings r
		JOIN sessions s ON s.id = r.session_id
		WHERE s.group_id = ${groupId} AND r.file_path IS NOT NULL
	`
	return rows.map((r) => r.id)
}

export async function deleteGroup(
	actor: RoleBearer,
	groupId: number,
	confirmation: string | null | undefined
): Promise<GroupOpResult<{ id: number; name: string; impact: GroupDeletionImpact }>> {
	if (!canDeleteGroup(actor)) {
		return fail(403, 'Seul un super-admin peut supprimer un groupe.')
	}

	const [group] = await sql<{ id: number; name: string }[]>`
		SELECT id, name FROM groups WHERE id = ${groupId}
	`
	if (!group) return fail(404, 'Groupe introuvable.')

	// Saisie du nom exigée jusque dans cette couche : une suppression aussi
	// destructrice ne doit pas dépendre d'un garde-fou seulement côté écran.
	if (confirmation?.trim() !== group.name) {
		return fail(400, `Saisissez exactement « ${group.name} » pour confirmer la suppression.`)
	}

	const impact = await groupDeletionImpact(groupId)
	const recordingIds = await groupAudioRecordingIds(groupId)

	// songs, sessions, playlists et setlists référencent groups sans ON DELETE : l'ordre est
	// explicite plutôt que délégué à des cascades, pour que rien ne parte par accident
	// depuis un autre chemin de suppression.
	await sql.begin(async (tx) => {
		await tx`DELETE FROM playlists WHERE group_id = ${groupId}`
		// Les morceaux programmés et les commentaires de setlist tombent avec elles.
		await tx`DELETE FROM setlists WHERE group_id = ${groupId}`
		// Les publications emportent leurs commentaires ; les enregistrements perso
		// qu'elles montraient restent chez leurs auteurs, fichiers compris.
		await tx`DELETE FROM posts WHERE group_id = ${groupId}`
		await tx`DELETE FROM session_details WHERE group_id = ${groupId}`
		// Les prises tombent en cascade avec leurs sessions, entraînant commentaires,
		// réactions et entrées de playlist. Les morceaux ne partent qu'ensuite,
		// puisque recordings.song_id les retient.
		await tx`DELETE FROM calendar_events WHERE group_id = ${groupId}`
		await tx`DELETE FROM songs WHERE group_id = ${groupId}`
		// Les notifications du groupe tomberaient avec lui, mais elles sont retirées
		// explicitement comme le reste : rien ne part par une cascade implicite ici.
		await tx`DELETE FROM notifications WHERE group_id = ${groupId}`
		await tx`DELETE FROM group_logos WHERE group_id = ${groupId}`
		await tx`DELETE FROM group_photos WHERE group_id = ${groupId}`
		await tx`DELETE FROM group_invitations WHERE group_id = ${groupId}`
		await tx`DELETE FROM user_groups WHERE group_id = ${groupId}`
		await tx`DELETE FROM groups WHERE id = ${groupId}`
	})

	// Après commit seulement : un fichier orphelin est récupérable, une ligne
	// pointant vers un fichier disparu ne l'est pas.
	for (const id of recordingIds) {
		await removeRecordingFiles(id)
	}

	return { ok: true, value: { id: group.id, name: group.name, impact } }
}

// ─── Archive d'un groupe ──────────────────────────────────────────────────
// Filet de sécurité avant suppression : tout ce que le groupe contient, sous une
// forme relisible. Ne contient JAMAIS de hash de mot de passe — les comptes ne
// sont pas supprimés avec le groupe, seule l'appartenance l'est.

export type GroupArchive = {
	exported_at: string
	exported_by: string
	group: Record<string, unknown>
	members: Record<string, unknown>[]
	songs: Record<string, unknown>[]
	sessions: Record<string, unknown>[]
	recordings: Record<string, unknown>[]
	/** Grilles telles que les membres les ont gardées ; les analyses se refont. */
	recording_grids: Record<string, unknown>[]
	song_grids: Record<string, unknown>[]
	/** Feuilles de répétition : paroles et accords des morceaux. Sans leurs versions précédentes. */
	score_documents: Record<string, unknown>[]
	comments: Record<string, unknown>[]
	playlists: Record<string, unknown>[]
	playlist_items: Record<string, unknown>[]
	setlists: Record<string, unknown>[]
	setlist_items: Record<string, unknown>[]
	/** Publications : les enregistrements perso qu'elles montrent n'appartiennent pas au groupe. */
	posts: Record<string, unknown>[]
	calendar_events: Record<string, unknown>[]
	event_program_songs: Record<string, unknown>[]
	// Contrairement aux mp3, le logo et la photo sont assez petits pour voyager dans l'archive.
	logo: { mime_type: string; updated_at: Date; base64: string } | null
	photo: { mime_type: string; updated_at: Date; base64: string } | null
	// Les mp3 eux-mêmes ne sont pas embarqués (plusieurs Go) : le manifeste permet
	// de les archiver à part depuis AUDIO_DIR avant de lancer la suppression. Une prise au
	// son amélioré a deux fichiers : `audio` (celui qu'on écoute) et `original`, gardé à
	// côté — archiver le premier seul perdrait le son d'origine.
	audio_files: {
		recording_id: number
		file: string
		kind: 'audio' | 'original' | 'cut_head' | 'cut_tail'
		bytes: number
		sha256: string | null
	}[]
}

export async function exportGroup(
	actor: RoleBearer,
	groupId: number
): Promise<GroupOpResult<{ archive: GroupArchive; name: string }>> {
	if (!canDeleteGroup(actor)) {
		return fail(403, 'Seul un super-admin peut exporter un groupe.')
	}

	const [group] = await sql<{ id: number; name: string }[]>`
		SELECT * FROM groups WHERE id = ${groupId}
	`
	if (!group) return fail(404, 'Groupe introuvable.')

	const [
		members, songs, sessions, recordings, recordingGrids, songGrids, scoreDocuments, comments,
		playlists, playlistItems, setlists, setlistItems, posts, calendarEvents, eventProgramSongs, logos, photos
	] =
		await Promise.all([
			// Jamais password_hash : l'archive peut circuler hors de l'application.
			sql`
				SELECT u.id, u.nickname, u.display_name, u.role AS global_role,
				       ug.role AS group_role, ug.joined_at, ug.instruments
				FROM user_groups ug JOIN users u ON u.id = ug.user_id
				WHERE ug.group_id = ${groupId} ORDER BY u.display_name
			`,
			sql`SELECT * FROM songs WHERE group_id = ${groupId} ORDER BY id`,
			sql`SELECT * FROM sessions WHERE group_id = ${groupId} ORDER BY id`,
			sql`
				SELECT r.* FROM recordings r
				JOIN sessions s ON s.id = r.session_id
				WHERE s.group_id = ${groupId} ORDER BY r.id
			`,
			sql`
				SELECT g.recording_id, g.revision, g.document, g.updated_by_user_id, g.updated_at
				FROM recording_grids g
				JOIN recordings r ON r.id = g.recording_id
				JOIN sessions s ON s.id = r.session_id
				WHERE s.group_id = ${groupId} ORDER BY g.recording_id
			`,
			sql`SELECT g.* FROM song_grids g JOIN songs so ON so.id = g.song_id WHERE so.group_id = ${groupId} ORDER BY g.song_id`,
			sql`SELECT d.* FROM score_documents d JOIN songs so ON so.id = d.song_id WHERE so.group_id = ${groupId} ORDER BY d.song_id`,
			// Les commentaires du groupe : ceux de ses prises, de ses setlists, de ses publications.
			sql`
				SELECT c.* FROM comments c
				LEFT JOIN recordings r ON r.id = c.recording_id
				LEFT JOIN sessions s   ON s.id = r.session_id
				LEFT JOIN setlists sl  ON sl.id = c.setlist_id
				LEFT JOIN posts p      ON p.id = c.post_id
				WHERE s.group_id = ${groupId} OR sl.group_id = ${groupId} OR p.group_id = ${groupId}
				ORDER BY c.id
			`,
			sql`SELECT * FROM playlists WHERE group_id = ${groupId} ORDER BY id`,
			sql`
				SELECT pi.* FROM playlist_items pi
				JOIN playlists p ON p.id = pi.playlist_id
				WHERE p.group_id = ${groupId} ORDER BY pi.playlist_id, pi.position
			`,
			sql`SELECT * FROM setlists WHERE group_id = ${groupId} ORDER BY id`,
			sql`
				SELECT si.* FROM setlist_items si
				JOIN setlists sl ON sl.id = si.setlist_id
				WHERE sl.group_id = ${groupId} ORDER BY si.setlist_id, si.position
			`,
			sql`SELECT * FROM posts WHERE group_id = ${groupId} ORDER BY id`,
			sql`SELECT e.*, d.id AS session_id FROM calendar_events e
				LEFT JOIN session_details d ON d.event_id = e.id WHERE e.group_id = ${groupId} ORDER BY e.id`,
			sql`
				SELECT p.* FROM event_program_songs p
				JOIN calendar_events e ON e.id = p.event_id
				WHERE e.group_id = ${groupId} ORDER BY p.event_id, p.position
			`,
			sql<{ mime_type: string; updated_at: Date; data: Buffer }[]>`
				SELECT mime_type, updated_at, data FROM group_logos WHERE group_id = ${groupId}
			`,
			sql<{ updated_at: Date; image: Buffer }[]>`
				SELECT updated_at, image FROM group_photos WHERE group_id = ${groupId}
			`
		])
	const [logo] = logos
	const [photo] = photos

	type AudioRow = { id: number; file_path: string | null; file_hash: string | null; enhanced_at: Date | null; trim_start_s: number | null }
	const fileSize = (path: string) => stat(path).then((st) => st.size).catch(() => 0)
	const audio_files = await Promise.all(
		(recordings as unknown as AudioRow[])
			.filter((r) => r.file_path !== null)
			.flatMap((r) => [
				{ recording_id: r.id, kind: 'audio' as const, path: audioPath(r.id), sha256: r.file_hash },
				...(r.enhanced_at
					? [{ recording_id: r.id, kind: 'original' as const, path: originalAudioPath(r.id), sha256: r.file_hash }]
					: []),
				...(r.trim_start_s !== null
					? [
							{ recording_id: r.id, kind: 'cut_head' as const, path: cutPartPaths(audioPath(r.id)).head, sha256: null },
							{ recording_id: r.id, kind: 'cut_tail' as const, path: cutPartPaths(audioPath(r.id)).tail, sha256: null }
						]
					: [])
			])
			.map(async ({ path, ...entry }) => ({
				...entry,
				file: basename(path),
				bytes: await fileSize(path)
			}))
	)

	return {
		ok: true,
		value: {
			name: group.name,
			archive: {
				exported_at: new Date().toISOString(),
				exported_by: String(actor.id),
				group: group as unknown as Record<string, unknown>,
				members: members as unknown as Record<string, unknown>[],
				songs: songs as unknown as Record<string, unknown>[],
				sessions: sessions as unknown as Record<string, unknown>[],
				recordings: recordings as unknown as Record<string, unknown>[],
				recording_grids: recordingGrids as unknown as Record<string, unknown>[],
				song_grids: songGrids as unknown as Record<string, unknown>[],
				score_documents: scoreDocuments as unknown as Record<string, unknown>[],
				comments: comments as unknown as Record<string, unknown>[],
				playlists: playlists as unknown as Record<string, unknown>[],
				playlist_items: playlistItems as unknown as Record<string, unknown>[],
				setlists: setlists as unknown as Record<string, unknown>[],
				setlist_items: setlistItems as unknown as Record<string, unknown>[],
				posts: posts as unknown as Record<string, unknown>[],
				calendar_events: calendarEvents as unknown as Record<string, unknown>[],
				event_program_songs: eventProgramSongs as unknown as Record<string, unknown>[],
				logo: logo
					? { mime_type: logo.mime_type, updated_at: logo.updated_at, base64: logo.data.toString('base64') }
					: null,
				photo: photo
					? { mime_type: 'image/jpeg', updated_at: photo.updated_at, base64: photo.image.toString('base64') }
					: null,
				audio_files
			}
		}
	}
}
