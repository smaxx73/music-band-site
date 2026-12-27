import type { PageServerLoad, Actions } from './$types'
import { error, fail } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { hashPassword } from '$lib/server/auth'
import { canSendMail } from '$lib/server/mailer'
import { setPassword } from '$lib/server/password'
import { RESET_MINUTES, sendResetTo } from '$lib/server/password-reset'
import { setSessionCookie } from '$lib/server/session'
import { newPasswordError } from '$lib/password'
import { personalFileIds, removePersonalFiles } from '$lib/server/personal'
import { isAdmin, isSuperadmin, type UserRole } from '$lib/types'

export const load: PageServerLoad = async ({ locals }) => {
	if (!isAdmin(locals.user?.role)) error(403, 'Accès réservé aux administrateurs')

	const users = await sql`
		SELECT id, nickname, first_name, last_name, display_name, role, active, created_at,
		       email IS NOT NULL AS has_email -- jamais l'adresse : elle n'est qu'au membre
		FROM users
		ORDER BY nickname
	`
	return { users, canSendMail: canSendMail() }
}

const VALID_ROLES: UserRole[] = ['user', 'admin', 'superadmin']

// Seul un superadmin peut attribuer ou toucher un compte admin/superadmin.
// Un admin classique ne peut gérer que les comptes 'user'.
function canAssignRole(actorRole: UserRole, role: UserRole): boolean {
	return role === 'user' || isSuperadmin(actorRole)
}

export const actions: Actions = {
	create: async ({ request, locals }) => {
		if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')

		const data = await request.formData()
		const nickname = (data.get('nickname') as string | null)?.trim()
		const password = (data.get('password') as string | null)
		const role = ((data.get('role') as string | null) ?? 'user') as UserRole

		if (!nickname || nickname.length > 50)
			return fail(400, { action: 'create', error: 'Le pseudo est obligatoire et ne peut pas dépasser 50 caractères.' })
		const invalid = newPasswordError(password)
		if (!password || invalid) return fail(400, { action: 'create', error: invalid })
		if (!VALID_ROLES.includes(role))
			return fail(400, { action: 'create', error: 'Rôle invalide.' })
		if (!canAssignRole(locals.user.role, role))
			return fail(403, { action: 'create', error: 'Seul un super-admin peut créer un compte administrateur.' })

		const hash = await hashPassword(password)

		try {
			await sql`
				INSERT INTO users (nickname, password_hash, role)
				VALUES (${nickname}, ${hash}, ${role})
			`
		} catch (err) {
			if (isUniqueViolation(err))
				return fail(409, { action: 'create', error: 'Ce pseudo est déjà utilisé.' })
			throw err
		}
	},

	update: async ({ request, locals }) => {
		if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')

		const data = await request.formData()
		const id = parseInt(data.get('id') as string)
		const role = data.get('role') as UserRole | null
		const active = data.get('active') === 'true'

		if (isNaN(id)) return fail(400, { action: 'update', id, error: 'ID invalide.' })
		if (!role || !VALID_ROLES.includes(role))
			return fail(400, { action: 'update', id, error: 'Rôle invalide.' })

		const target = await getUser(id)
		if (!target) return fail(404, { action: 'update', id, error: 'Utilisateur introuvable.' })

		// Un admin classique ne peut ni toucher un compte admin/superadmin existant,
		// ni promouvoir quelqu'un vers ces rôles.
		if (!canAssignRole(locals.user.role, target.role) || !canAssignRole(locals.user.role, role)) {
			return fail(403, { action: 'update', id, error: 'Seul un super-admin peut gérer les comptes administrateur.' })
		}

		// Empêcher un admin/superadmin de se désactiver ou de se rétrograder lui-même
		if (locals.user.id === id && (!active || !isAdmin(role))) {
			return fail(400, { action: 'update', id, error: 'Vous ne pouvez pas modifier votre propre compte admin.' })
		}

		const [user] = await sql`
			UPDATE users SET role = ${role}, active = ${active}
			WHERE id = ${id}
			RETURNING id
		`
		if (!user) return fail(404, { action: 'update', id, error: 'Utilisateur introuvable.' })
	},

	resetPassword: async ({ request, locals, cookies }) => {
		if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')

		const data = await request.formData()
		const id = parseInt(data.get('id') as string)
		const password = data.get('password') as string | null

		if (isNaN(id)) return fail(400, { action: 'resetPassword', id, error: 'ID invalide.' })
		const invalid = newPasswordError(password)
		if (!password || invalid) return fail(400, { action: 'resetPassword', id, error: invalid })

		const target = await getUser(id)
		if (!target) return fail(404, { action: 'resetPassword', id, error: 'Utilisateur introuvable.' })
		if (!canAssignRole(locals.user.role, target.role))
			return fail(403, { action: 'resetPassword', id, error: 'Seul un super-admin peut gérer les comptes administrateur.' })

		const hash = await setPassword(id, password)
		if (!hash) return fail(404, { action: 'resetPassword', id, error: 'Utilisateur introuvable.' })
		// Les sessions du compte sont annulées ; s'il s'agit du sien, garder celle-ci ouverte.
		if (id === locals.user.id) setSessionCookie(cookies, id, hash)
	},

	// Le membre choisit lui-même son mot de passe : l'admin n'a ni à l'inventer, ni à le connaître.
	sendReset: async ({ request, locals, url }) => {
		if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')

		const data = await request.formData()
		const id = parseInt(data.get('id') as string)
		if (isNaN(id)) return fail(400, { action: 'sendReset', id, error: 'ID invalide.' })

		const target = await getUser(id)
		if (!target) return fail(404, { action: 'sendReset', id, error: 'Utilisateur introuvable.' })
		if (!canAssignRole(locals.user.role, target.role))
			return fail(403, { action: 'sendReset', id, error: 'Seul un super-admin peut gérer les comptes administrateur.' })

		const result = await sendResetTo(id, url)
		if (!result.ok) return fail(result.status, { action: 'sendReset', id, error: result.error })
		return { action: 'sendReset', id, sentTo: target.nickname, minutes: RESET_MINUTES }
	},

	delete: async ({ request, locals }) => {
		if (!locals.user || !isAdmin(locals.user.role)) error(403, 'Accès réservé aux administrateurs')

		const data = await request.formData()
		const id = parseInt(data.get('id') as string)
		if (isNaN(id)) return fail(400, { action: 'delete', error: 'ID invalide.' })

		const target = await getUser(id)
		if (!target) return fail(404, { action: 'delete', id, error: 'Utilisateur introuvable.' })
		if (id === locals.user.id)
			return fail(400, { action: 'delete', id, error: 'Vous ne pouvez pas supprimer votre propre compte.' })
		if (!canAssignRole(locals.user.role, target.role))
			return fail(403, { action: 'delete', id, error: 'Seul un super-admin peut gérer les comptes administrateur.' })

		// L'espace perso part avec le compte (cascade) : ses fichiers sont effacés après
		// le commit, un fichier orphelin se rattrapant mieux qu'une ligne sans fichier.
		const personalIds = await personalFileIds(id)
		const deleted = await sql.begin(async (tx) => {
			// Les feuilles libres sont à lui seul ; celles d'un morceau restent au groupe
			// (user_id passe à NULL, migration 043).
			await tx`DELETE FROM score_documents WHERE user_id = ${id} AND song_id IS NULL`
			// Conserver la liste historique comme noms libres. Les réponses et notes sont personnelles.
			await tx`UPDATE activity_participants SET user_id=NULL, response=NULL, note=NULL, answered_at=NULL
				WHERE user_id=${id} AND position IS NOT NULL`
			const [row] = await tx`DELETE FROM users WHERE id = ${id} RETURNING id`
			return row
		})
		if (!deleted) return fail(404, { action: 'delete', id, error: 'Utilisateur introuvable.' })
		for (const recordingId of personalIds) await removePersonalFiles(recordingId)
	}
}

async function getUser(id: number): Promise<{ role: UserRole; nickname: string } | null> {
	const [u] = await sql<{ role: UserRole; nickname: string }[]>`SELECT role, nickname FROM users WHERE id = ${id}`
	return u ?? null
}

function isUniqueViolation(err: unknown): boolean {
	return (
		typeof err === 'object' &&
		err !== null &&
		'code' in err &&
		(err as { code: string }).code === '23505'
	)
}
