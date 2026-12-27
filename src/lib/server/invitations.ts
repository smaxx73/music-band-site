import { parseEmailAddress } from '$lib/email-address'
import { newPasswordError } from '$lib/password'
import { canAssignGroupAdmin, canManageGroup, type GroupRole, type RoleBearer } from '$lib/types'
import { AttemptLimiter, formatWait } from './attempt-limiter'
import { hashPassword } from './auth'
import sql from './db'
import { hashEmailToken, isEmailToken, linkOrigin, newEmailToken } from './email-tokens'
import { groupInvitationEmail } from './email-templates'
import { ADMIN_ROLE_RESERVED, FORBIDDEN, type GroupOpResult } from './groups'
import { canSendMail, mailErrorLabel, sendMail } from './mailer'

// Invitations par e-mail : un admin de groupe saisit une adresse, la personne ouvre le lien et
// crée son compte, ou rejoint avec le sien. Seul un superadmin invite un admin de groupe.

export const INVITATION_DAYS = 7
/** Expirée, elle reste visible le temps d'être renvoyée, puis l'adresse est effacée. */
const KEEP_EXPIRED_DAYS = 7
const MAX_PENDING = 50
const HOUR_MS = 60 * 60 * 1000

const perInviter = new AttemptLimiter(20, HOUR_MS)
// Tous groupes confondus : une adresse que rien ne prouve ne se harcèle pas.
const perAddress = new AttemptLimiter(3, HOUR_MS)
// Chaque compte créé coûte un hachage, et la réponse dit si un pseudo est pris.
const perVisitor = new AttemptLimiter(20, HOUR_MS)

const fail = (status: number, error: string) => ({ ok: false as const, status, error })
const GONE = "Cette invitation n'est plus valable."

/**
 * Celui qui a invité en a-t-il encore le droit ? Relu à l'acceptation : un admin de groupe
 * écarté ne doit pas garder de porte ouverte. `i` est l'invitation, `inviter` son auteur.
 */
const INVITER_ENTITLED = sql`
	inviter.active AND (
		inviter.role = 'superadmin'
		OR (i.role = 'member' AND (
			inviter.role = 'admin'
			OR EXISTS (SELECT 1 FROM user_groups ug
			           WHERE ug.user_id = inviter.id AND ug.group_id = i.group_id AND ug.role = 'admin')
		))
	)
`

export type GroupInvitation = {
	id: number
	email: string
	role: GroupRole
	invited_by: string
	expires_at: Date
	valid: boolean
}

/** Elles montrent des adresses : à ceux qui gèrent le groupe, et à personne d'autre. */
export async function listInvitations(actor: RoleBearer, groupId: number): Promise<GroupInvitation[]> {
	if (!canManageGroup(actor, groupId)) return []
	return sql<GroupInvitation[]>`
		SELECT i.id, i.email, i.role, inviter.display_name AS invited_by, i.expires_at,
		       (i.expires_at > now() AND ${INVITER_ENTITLED}) AS valid
		FROM group_invitations i
		JOIN users inviter ON inviter.id = i.invited_by_user_id
		WHERE i.group_id = ${groupId} AND i.expires_at > now() - make_interval(days => ${KEEP_EXPIRED_DAYS})
		ORDER BY i.created_at DESC, i.id DESC
	`
}

type Inviter = RoleBearer & { display_name: string }

/**
 * Invite une adresse, ou la réinvite : le lien précédent ne vaut plus. Une adresse qui a déjà un
 * compte donne la même réponse, puisqu'elle n'est connue que de son propriétaire.
 */
export async function inviteToGroup(
	actor: Inviter,
	groupId: number,
	rawEmail: unknown,
	role: GroupRole,
	url: URL
): Promise<GroupOpResult<{ email: string }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)
	if (role === 'admin' && !canAssignGroupAdmin(actor)) return fail(403, ADMIN_ROLE_RESERVED)
	const email = parseEmailAddress(rawEmail)
	if (!email) return fail(400, "Cette adresse e-mail n'est pas valide.")
	if (!canSendMail()) return fail(503, "L'envoi d'e-mails n'est pas encore configuré.")

	const [group] = await sql<{ name: string }[]>`SELECT name FROM groups WHERE id = ${groupId}`
	if (!group) return fail(404, 'Groupe introuvable.')
	const [pending] = await sql<{ total: number; existing: GroupRole | null }[]>`
		SELECT count(*)::int AS total, max(role) FILTER (WHERE lower(email) = lower(${email})) AS existing
		FROM group_invitations WHERE group_id = ${groupId}
	`
	// La réinviter comme membre lui retirerait le rôle promis par le superadmin.
	if (pending.existing === 'admin' && !canAssignGroupAdmin(actor)) return fail(403, ADMIN_ROLE_RESERVED)
	if (!pending.existing && pending.total >= MAX_PENDING)
		return fail(409, `Ce groupe a déjà ${MAX_PENDING} invitations en attente. Annules-en avant d'en envoyer d'autres.`)

	const address = email.toLowerCase()
	const wait = Math.max(perInviter.waitMs(String(actor.id)), perAddress.waitMs(address))
	if (wait > 0) return fail(429, `Trop d'invitations envoyées. Réessaie dans ${formatWait(wait)}.`)
	perInviter.take(String(actor.id))
	perAddress.take(address)

	const token = newEmailToken()
	try {
		await sendMail(
			email,
			groupInvitationEmail(actor.display_name, group.name, role, `${linkOrigin(url)}/invitation/${token}`, INVITATION_DAYS)
		)
	} catch (err) {
		console.error('[mail]', mailErrorLabel(err))
		return fail(502, "L'e-mail n'a pas pu partir. Vérifie l'adresse, puis réessaie dans quelques minutes.")
	}
	// Après l'envoi : s'il échoue, l'invitation précédente vaut toujours.
	await sql`
		INSERT INTO group_invitations (group_id, email, role, token_hash, invited_by_user_id, expires_at)
		VALUES (${groupId}, ${email}, ${role}, ${hashEmailToken(token)}, ${actor.id}, now() + make_interval(days => ${INVITATION_DAYS}))
		ON CONFLICT (group_id, lower(email)) DO UPDATE
			SET email = EXCLUDED.email, role = EXCLUDED.role, token_hash = EXCLUDED.token_hash,
			    invited_by_user_id = EXCLUDED.invited_by_user_id, created_at = now(), expires_at = EXCLUDED.expires_at
	`
	return { ok: true, value: { email } }
}

async function findInvitation(groupId: number, id: number) {
	const [row] = await sql<{ email: string; role: GroupRole }[]>`
		SELECT email, role FROM group_invitations WHERE id = ${id} AND group_id = ${groupId}
	`
	return row ?? null
}

export async function resendInvitation(actor: Inviter, groupId: number, id: number, url: URL): Promise<GroupOpResult<{ email: string }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)
	const row = await findInvitation(groupId, id)
	if (!row) return fail(404, 'Invitation introuvable.')
	return inviteToGroup(actor, groupId, row.email, row.role, url)
}

export async function cancelInvitation(actor: RoleBearer, groupId: number, id: number): Promise<GroupOpResult<{ email: string }>> {
	if (!canManageGroup(actor, groupId)) return fail(403, FORBIDDEN)
	const row = await findInvitation(groupId, id)
	if (!row) return fail(404, 'Invitation introuvable.')
	if (row.role === 'admin' && !canAssignGroupAdmin(actor)) return fail(403, ADMIN_ROLE_RESERVED)
	await sql`DELETE FROM group_invitations WHERE id = ${id} AND group_id = ${groupId}`
	return { ok: true, value: { email: row.email } }
}

/** Efface les adresses restées sans réponse. Appelé chaque jour (hooks.server.ts). */
export async function purgeInvitations(): Promise<void> {
	await sql`DELETE FROM group_invitations WHERE expires_at < now() - make_interval(days => ${KEEP_EXPIRED_DAYS})`
}

export type OpenInvitation = {
	group_id: number
	group_name: string
	logo_version: number | null
	role: GroupRole
	email: string
	invited_by: string
	/** Un compte porte déjà cette adresse : à lui de rejoindre, plutôt que d'en créer un second. */
	has_account: boolean
}

/** Ce que montre le lien à qui l'a reçu, ou `null`. Le lire n'engage à rien. */
export async function readInvitation(token: string): Promise<OpenInvitation | null> {
	if (!isEmailToken(token)) return null
	const [row] = await sql<OpenInvitation[]>`
		SELECT i.group_id, g.name AS group_name, i.role, i.email, inviter.display_name AS invited_by,
		       floor(EXTRACT(EPOCH FROM gl.updated_at))::float8 AS logo_version,
		       EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = lower(i.email)) AS has_account
		FROM group_invitations i
		JOIN users inviter ON inviter.id = i.invited_by_user_id
		JOIN groups g ON g.id = i.group_id
		LEFT JOIN group_logos gl ON gl.group_id = g.id
		WHERE i.token_hash = ${hashEmailToken(token)} AND i.expires_at > now() AND ${INVITER_ENTITLED}
	`
	return row ?? null
}

type Tx = Parameters<Parameters<typeof sql.begin>[1]>[0]

/** Consomme le lien : la suppression sert de verrou, il ne peut servir deux fois. */
async function claim(tx: Tx, token: string) {
	const [row] = await tx<{ group_id: number; email: string; role: GroupRole }[]>`
		DELETE FROM group_invitations i USING users inviter
		WHERE inviter.id = i.invited_by_user_id AND i.token_hash = ${hashEmailToken(token)}
		  AND i.expires_at > now() AND ${INVITER_ENTITLED}
		RETURNING i.group_id, i.email, i.role
	`
	return row ?? null
}

/** Déjà membre, il n'est jamais rétrogradé ; invité comme admin, il le devient. */
async function join(tx: Tx, userId: number, groupId: number, role: GroupRole) {
	await tx`
		INSERT INTO user_groups (user_id, group_id, role) VALUES (${userId}, ${groupId}, ${role})
		ON CONFLICT (user_id, group_id) DO UPDATE SET role = 'admin' WHERE EXCLUDED.role = 'admin'
	`
}

/**
 * Rejoindre avec le compte connecté, même s'il ne porte pas l'adresse invitée : beaucoup de
 * membres n'en ont pas confirmé, et c'est le lien reçu qui autorise.
 */
export async function acceptInvitation(token: string, userId: number): Promise<GroupOpResult<{ group_id: number }>> {
	if (!isEmailToken(token)) return fail(404, GONE)
	const joined = await sql.begin(async (tx) => {
		const row = await claim(tx, token)
		if (row) await join(tx, userId, row.group_id, row.role)
		return row
	})
	return joined ? { ok: true, value: { group_id: joined.group_id } } : fail(404, GONE)
}

/** Le lien reçu prouve l'adresse : elle est reliée au compte sans autre confirmation. */
export async function createInvitedAccount(
	token: string,
	input: { nickname: string | null; password: string | null; confirmation: string | null },
	visitor: string
): Promise<GroupOpResult<{ user_id: number; group_id: number; password_hash: string }>> {
	const invitation = await readInvitation(token)
	if (!invitation) return fail(404, GONE)
	if (invitation.has_account) return fail(409, 'Un compte utilise déjà cette adresse : connecte-toi avec lui.')

	const nickname = input.nickname?.trim()
	if (!nickname || nickname.length > 50) return fail(400, 'Le pseudo est obligatoire et ne peut pas dépasser 50 caractères.')
	// Une mention s'arrête au premier espace : un tel pseudo ne pourrait pas être cité.
	if (/[\s@]/.test(nickname)) return fail(400, 'Le pseudo ne peut contenir ni espace ni @.')
	const invalid = newPasswordError(input.password)
	if (!input.password || invalid) return fail(400, invalid ?? 'Mot de passe requis.')
	if (input.password !== input.confirmation) return fail(400, 'Les deux mots de passe ne correspondent pas.')

	const wait = perVisitor.waitMs(visitor)
	if (wait > 0) return fail(429, `Trop d'essais. Réessaie dans ${formatWait(wait)}.`)
	perVisitor.take(visitor)

	// Casse ignorée : « marc » à côté de « Marc » se confondraient dans les mentions.
	const [taken] = await sql`SELECT 1 FROM users WHERE lower(nickname) = lower(${nickname})`
	if (taken) return fail(409, 'Ce pseudo est déjà pris. Essaies-en un autre.')

	const password_hash = await hashPassword(input.password)
	try {
		const created = await sql.begin(async (tx) => {
			const row = await claim(tx, token)
			if (!row) return null
			const [user] = await tx<{ id: number }[]>`
				INSERT INTO users (nickname, password_hash, email) VALUES (${nickname}, ${password_hash}, ${row.email})
				RETURNING id
			`
			await join(tx, user.id, row.group_id, row.role)
			return { user_id: user.id, group_id: row.group_id, password_hash }
		})
		return created ? { ok: true, value: created } : fail(404, GONE)
	} catch (err) {
		const { code, constraint_name } = err as { code?: string; constraint_name?: string }
		if (code !== '23505') throw err
		// L'invitation est intacte : la transaction est défaite en entier.
		return constraint_name === 'users_email'
			? fail(409, 'Un compte utilise déjà cette adresse : connecte-toi avec lui.')
			: fail(409, 'Ce pseudo est déjà pris. Essaies-en un autre.')
	}
}
