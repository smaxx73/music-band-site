import type { PageServerLoad, Actions } from './$types'
import { error, fail, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import { AttemptLimiter, formatWait } from '$lib/server/attempt-limiter'
import { hashPassword, verifyPassword } from '$lib/server/auth'
import { setSessionCookie } from '$lib/server/session'
import { loginRedirect } from '$lib/redirect'
import { avatarRequestTooLarge, removeUserAvatar, setUserAvatar } from '$lib/server/avatars'
import { setMemberInstruments, setMemberNotificationPrefs } from '$lib/server/groups'
import { parseNotificationPrefsForm, readNotificationPrefs, type NotificationPrefs } from '$lib/notification-prefs'

const DISPLAY_NAME_FORMATS = [
	'nickname',
	'first_name',
	'first_name_last_initial',
	'first_name_last_name'
] as const

// Une session laissée ouverte ne doit pas servir à deviner le mot de passe du compte.
const passwordAttempts = new AttemptLimiter(10, 15 * 60 * 1000)

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))

	const [account] = await sql<{ created_at: Date }[]>`
		SELECT created_at FROM users WHERE id = ${locals.user.id}
	`
	// Instruments et préférences de notification, groupe par groupe.
	const memberships = await sql<{ group_id: number; instruments: string[]; notification_prefs: unknown }[]>`
		SELECT group_id, instruments, notification_prefs FROM user_groups WHERE user_id = ${locals.user.id}
	`

	return {
		created_at: account?.created_at ?? null,
		instruments: Object.fromEntries(memberships.map((row) => [row.group_id, row.instruments])) as Record<number, string[]>,
		notificationPrefs: Object.fromEntries(
			memberships.map((row) => [row.group_id, readNotificationPrefs(row.notification_prefs)])
		) as Record<number, NotificationPrefs>
	}
}

export const actions: Actions = {
	updateProfile: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Non autorisé')

		const data = await request.formData()
		const nickname = (data.get('nickname') as string | null)?.trim()
		const firstName = (data.get('first_name') as string | null)?.trim() || null
		const lastName = (data.get('last_name') as string | null)?.trim() || null
		const displayNameFormat = data.get('display_name_format') as (typeof DISPLAY_NAME_FORMATS)[number] | null

		if (!nickname || nickname.length > 50)
			return fail(400, { action: 'updateProfile', error: 'Le pseudo est obligatoire et ne peut pas dépasser 50 caractères.' })
		if ((firstName && firstName.length > 100) || (lastName && lastName.length > 100))
			return fail(400, { action: 'updateProfile', error: 'Le nom et le prénom ne peuvent pas dépasser 100 caractères.' })
		if (!displayNameFormat || !DISPLAY_NAME_FORMATS.includes(displayNameFormat))
			return fail(400, { action: 'updateProfile', error: 'Format de nom affiché invalide.' })

		try {
			await sql`
				UPDATE users
				SET nickname = ${nickname}, first_name = ${firstName}, last_name = ${lastName},
					display_name_format = ${displayNameFormat}
				WHERE id = ${locals.user.id}
			`
		} catch (err) {
			if (isUniqueViolation(err))
				return fail(409, { action: 'updateProfile', error: 'Ce pseudo est déjà utilisé.' })
			throw err
		}
		return { action: 'updateProfile', success: true }
	},

	// Photo et instruments : le compte connecté seul, l'identifiant vient de la session.
	uploadAvatar: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Non autorisé')
		if (avatarRequestTooLarge(request)) {
			return fail(413, { action: 'avatar', error: "L'image ne peut pas dépasser 8 Mo." })
		}
		const data = await request.formData()
		const result = await setUserAvatar(locals.user.id, data.get('avatar'))
		if (!result.ok) return fail(result.status, { action: 'avatar', error: result.error })
		return { action: 'avatar', success: true }
	},

	removeAvatar: async ({ locals }) => {
		if (!locals.user) error(401, 'Non autorisé')
		const result = await removeUserAvatar(locals.user.id)
		if (!result.ok) return fail(result.status, { action: 'avatar', error: result.error })
		return { action: 'avatar', success: true }
	},

	updateInstruments: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Non autorisé')
		const data = await request.formData()
		const groupId = parseInt(data.get('group_id') as string)
		if (isNaN(groupId)) return fail(400, { action: 'instruments', groupId: null, error: 'Groupe invalide.' })

		const result = await setMemberInstruments(locals.user.id, groupId, data.getAll('instrument'))
		if (!result.ok) return fail(result.status, { action: 'instruments', groupId, error: result.error })
		return { action: 'instruments', groupId, success: true }
	},

	updateNotificationPrefs: async ({ request, locals }) => {
		if (!locals.user) error(401, 'Non autorisé')
		const data = await request.formData()
		const groupId = parseInt(data.get('group_id') as string)
		if (isNaN(groupId)) return fail(400, { action: 'notifications', groupId: null, error: 'Groupe invalide.' })

		const prefs = parseNotificationPrefsForm(data)
		if (!prefs) return fail(400, { action: 'notifications', groupId, error: 'Choix des commentaires invalide.' })

		const result = await setMemberNotificationPrefs(locals.user.id, groupId, prefs)
		if (!result.ok) return fail(result.status, { action: 'notifications', groupId, error: result.error })
		return { action: 'notifications', groupId, success: true }
	},

	changePassword: async ({ request, locals, cookies }) => {
		if (!locals.user) error(401, 'Non autorisé')

		const data = await request.formData()
		const currentPassword = data.get('current_password') as string | null
		const newPassword = data.get('new_password') as string | null
		const confirmPassword = data.get('confirm_password') as string | null

		if (!currentPassword) return fail(400, { action: 'changePassword', error: 'Mot de passe actuel requis.' })
		if (!newPassword || newPassword.length < 6)
			return fail(400, { action: 'changePassword', error: 'Le nouveau mot de passe doit faire au moins 6 caractères.' })
		if (newPassword !== confirmPassword)
			return fail(400, { action: 'changePassword', error: 'Les deux mots de passe ne correspondent pas.' })

		const attemptKey = String(locals.user.id)
		const wait = passwordAttempts.waitMs(attemptKey)
		if (wait > 0)
			return fail(429, { action: 'changePassword', error: `Trop d'essais. Réessaie dans ${formatWait(wait)}.` })
		passwordAttempts.take(attemptKey)

		const [row] = await sql<{ password_hash: string }[]>`
			SELECT password_hash FROM users WHERE id = ${locals.user.id}
		`
		if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
			return fail(400, { action: 'changePassword', error: 'Mot de passe actuel incorrect.' })
		}

		const hash = await hashPassword(newPassword)
		await sql`UPDATE users SET password_hash = ${hash} WHERE id = ${locals.user.id}`
		passwordAttempts.clear(attemptKey)
		// Le changement annule toutes les sessions du compte : celle-ci repart à neuf.
		setSessionCookie(cookies, locals.user.id, hash)

		return { action: 'changePassword', success: true }
	}
}

function isUniqueViolation(err: unknown): boolean {
	return typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === '23505'
}
