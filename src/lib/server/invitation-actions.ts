import { fail, type RequestEvent } from '@sveltejs/kit'
import { cancelInvitation, inviteToGroup, resendInvitation } from './invitations'
import type { GroupOpResult } from './groups'

/**
 * Actions d'invitation, les mêmes dans /group et dans /admin/groups/[id] : seul change le groupe
 * visé, que `groupOf` donne (groupe actif, ou celui de l'adresse). Les droits se vérifient plus bas.
 */
export function invitationActions<Event extends RequestEvent>(groupOf: (event: Event) => number | null) {
	type Invite = { user: NonNullable<App.Locals['user']>; groupId: number; data: FormData; url: URL }

	const action = (success: 'sent' | 'cancelled', run: (input: Invite) => Promise<GroupOpResult<{ email: string }>>) =>
		async (event: Event) => {
			const { user } = event.locals
			const groupId = groupOf(event)
			if (!user || !groupId) return fail(403, { action: 'invitations' as const, error: 'Aucun groupe actif.' })
			const result = await run({ user, groupId, data: await event.request.formData(), url: event.url })
			if (!result.ok) return fail(result.status, { action: 'invitations' as const, error: result.error })
			return { action: 'invitations' as const, success, email: result.value.email }
		}
	const idOf = (data: FormData) => Number(data.get('id')) || 0

	return {
		invite: action('sent', ({ user, groupId, data, url }) =>
			// Tout rôle inconnu vaut « membre » : le moins de droits.
			inviteToGroup(user, groupId, data.get('email'), data.get('role') === 'admin' ? 'admin' : 'member', url)),
		resendInvitation: action('sent', ({ user, groupId, data, url }) => resendInvitation(user, groupId, idOf(data), url)),
		cancelInvitation: action('cancelled', ({ user, groupId, data }) => cancelInvitation(user, groupId, idOf(data)))
	}
}
