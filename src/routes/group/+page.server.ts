import type { PageServerLoad, Actions } from './$types'
import { fail, redirect } from '@sveltejs/kit'
import sql from '$lib/server/db'
import {
	addGroupMember,
	findActiveUserByNickname,
	GROUP_LINK_FIELDS,
	groupPhotoRequestTooLarge,
	logoRequestTooLarge,
	removeGroupLogo,
	removeGroupMember,
	removeGroupPhoto,
	groupAudioBytes,
	setGroupEmblem,
	setGroupLogo,
	setGroupMemberRole,
	setGroupPhoto,
	updateGroupLinks,
	updateGroupNames,
	type GroupOpResult
} from '$lib/server/groups'
import { canAssignGroupAdmin, canManageGroup, isAdmin } from '$lib/types'
import { invitationActions } from '$lib/server/invitation-actions'
import { INVITATION_DAYS, listInvitations } from '$lib/server/invitations'
import { canSendMail } from '$lib/server/mailer'
import { groupAnalysesSummary } from '$lib/server/analyses'
import { groupListensSummary } from '$lib/server/listens'
import { shareCountsByMember } from '$lib/server/share-links'
import { createGroupPlace, deleteGroupPlace, listGroupPlaces, updateGroupPlace } from '$lib/server/places'
import { parsePlaceAddress } from '$lib/places'
import { loginRedirect } from '$lib/redirect'
import { AVATAR_VERSION_SQL } from '$lib/server/avatars'
import { listSessions, upcomingActivities } from '$lib/server/activities'
import { listAttendance } from '$lib/server/attendance'
import { getSessionPhotoInfo } from '$lib/server/session-photos'
import { sessionPhotoUrl } from '$lib/session-photo'

// Portée sur le groupe actif. Consultation pour tout membre ; gestion des membres,
// du nom et modération pour l'admin du groupe — l'administration transverse
// (créer/supprimer un groupe, tous groupes confondus) reste sur /admin/groups.
export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) redirect(302, loginRedirect(url))
	if (!locals.user.current_group_id) {
		return { group: null, members: [], shareCounts: {} as Record<string, number>, listens: null, analyses: null, places: [], next: null, lastSessions: [], audioBytes: 0, canSeeGlobalRole: false, canManage: false, canAssignAdmin: false, invitations: [], canSendMail: false, invitationDays: INVITATION_DAYS }
	}

	const groupId = locals.user.current_group_id

	const [group] = await sql`
		SELECT
			g.*,
			COUNT(DISTINCT ug.user_id)::int  AS member_count,
			COUNT(DISTINCT s.id)::int        AS song_count,
			COUNT(DISTINCT ses.id)::int      AS session_count,
			COUNT(DISTINCT p.id)::int        AS playlist_count,
			-- Sous-requêtes plutôt que jointures : une jointure de plus sur recordings
			-- multiplierait les lignes que les COUNT(DISTINCT) ci-dessus parcourent.
			(SELECT COUNT(*)::int FROM recordings r JOIN sessions rs ON rs.id = r.session_id
			  WHERE rs.group_id = g.id) AS recording_count,
			(SELECT COUNT(*)::int FROM recordings r JOIN sessions rs ON rs.id = r.session_id
			  WHERE rs.group_id = g.id AND r.file_path IS NULL) AS video_only_count,
			(SELECT COALESCE(SUM(r.duration_s), 0)::int FROM recordings r JOIN sessions rs ON rs.id = r.session_id
			  WHERE rs.group_id = g.id) AS recorded_s,
			(SELECT COUNT(*)::int FROM songs rep WHERE rep.group_id = g.id AND rep.status = 'au_repertoire') AS repertoire_count,
			floor(EXTRACT(EPOCH FROM gl.updated_at))::float8 AS logo_version,
			(SELECT floor(EXTRACT(EPOCH FROM gp.updated_at) * 1000)::float8
			   FROM group_photos gp WHERE gp.group_id = g.id) AS photo_version
		FROM groups g
		LEFT JOIN group_logos gl  ON gl.group_id  = g.id
		LEFT JOIN user_groups ug  ON ug.group_id  = g.id
		LEFT JOIN songs s         ON s.group_id   = g.id
		LEFT JOIN sessions ses    ON ses.group_id  = g.id
		LEFT JOIN playlists p     ON p.group_id    = g.id
		WHERE g.id = ${groupId}
		GROUP BY g.id, gl.updated_at
	`

	// Le rôle global relève de l'administration des comptes, pas de la vie du groupe :
	// on ne l'expose qu'aux admins, et on ne le sélectionne pas du tout sinon —
	// le masquer côté client le laisserait lisible dans le payload de la page.
	const canSeeGlobalRole = isAdmin(locals.user.role)

	const members = await sql`
		SELECT
			u.id, u.display_name, u.active, ug.role AS group_role, ug.joined_at, ug.instruments,
			${AVATAR_VERSION_SQL} AS avatar_version
			${canSeeGlobalRole ? sql`, u.role AS global_role` : sql``}
		FROM user_groups ug
		JOIN users u ON u.id = ug.user_id
		LEFT JOIN user_avatars ua ON ua.user_id = u.id
		WHERE ug.group_id = ${groupId}
		ORDER BY u.display_name
	`

	// La vie du groupe en deux coups d'œil : sa prochaine activité et ses dernières sessions.
	const [[upcoming], lastSessions] = await Promise.all([upcomingActivities(groupId, 1), listSessions(groupId, { limit: 4 })])
	const attendance = upcoming ? (await listAttendance(groupId, [upcoming.event_id])).get(upcoming.event_id) : null
	const versions = new Map(members.map((m) => [m.id as number, m.avatar_version as number | null]))
	const ownPhoto = upcoming?.session_id ? await getSessionPhotoInfo(upcoming.session_id) : null
	const next = upcoming ? {
		...upcoming,
		// La photo du groupe est déjà le bandeau de la page : ici, celle de la session ou rien.
		photo: upcoming.session_id && ownPhoto ? { url: sessionPhotoUrl(upcoming.session_id, ownPhoto.version), veil: ownPhoto.veil } : null,
		members: attendance && (attendance.requested || attendance.members.some((m) => m.response))
			? attendance.members.map((m) => ({ ...m, avatar_version: versions.get(m.user_id) ?? null })) : []
	} : null

	const canManage = canManageGroup(locals.user, groupId)
	// Pour la question posée au retrait d'un membre : à qui gère le groupe, et à lui seul.
	const shareCounts = canManage ? Object.fromEntries(await shareCountsByMember(groupId)) : {}

	return {
		group,
		members,
		shareCounts,
		listens: canManage ? await groupListensSummary(groupId) : null,
		analyses: canManage ? await groupAnalysesSummary(groupId) : null,
		next,
		lastSessions,
		places: await listGroupPlaces(groupId),
		invitations: await listInvitations(locals.user, groupId),
		canSendMail: canSendMail(),
		invitationDays: INVITATION_DAYS,
		audioBytes: await groupAudioBytes(groupId),
		canSeeGlobalRole,
		canManage,
		canAssignAdmin: canAssignGroupAdmin(locals.user)
	}
}

// Les actions n'agissent que sur le groupe actif : l'identifiant vient de la session,
// jamais du formulaire, donc aucun groupe tiers n'est atteignable depuis cette page.
function activeGroup(locals: App.Locals): number | null {
	return locals.user?.current_group_id ?? null
}

function toFail(action: string, result: Extract<GroupOpResult<never>, { ok: false }>, extra: Record<string, unknown> = {}) {
	return fail(result.status, { action, error: result.error, ...extra })
}

export const actions: Actions = {
	...invitationActions(({ locals }) => activeGroup(locals)),

	rename: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'rename', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const result = await updateGroupNames(locals.user, groupId, {
			name: data.get('name') as string | null,
			short_name: data.get('short_name') as string | null
		})
		if (!result.ok) return toFail('rename', result)

		return { action: 'rename', renamed: true }
	},

	addMember: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'addMember', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const nickname = (data.get('nickname') as string | null)?.trim()
		if (!nickname) return fail(400, { action: 'addMember', error: 'Le pseudo est obligatoire.' })

		// Ajout par pseudo exact plutôt que par liste déroulante : un admin de groupe
		// n'a pas à connaître l'annuaire des comptes des autres groupes.
		const user = await findActiveUserByNickname(nickname)
		if (!user) return fail(404, { action: 'addMember', error: 'Aucun compte actif avec ce pseudo.' })

		const result = await addGroupMember(locals.user, groupId, user.id, 'member')
		if (!result.ok) return toFail('addMember', result)

		return { action: 'addMember', added: user.display_name }
	},

	updateRole: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'updateRole', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const userId = parseInt(data.get('user_id') as string)
		const role = data.get('role') as string

		if (isNaN(userId)) return fail(400, { action: 'updateRole', error: 'ID invalide.' })
		if (role !== 'admin' && role !== 'member')
			return fail(400, { action: 'updateRole', error: 'Rôle invalide.' })

		const result = await setGroupMemberRole(locals.user, groupId, userId, role)
		if (!result.ok) return toFail('updateRole', result, { id: userId })
	},

	removeMember: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'removeMember', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const userId = parseInt(data.get('user_id') as string)
		if (isNaN(userId)) return fail(400, { action: 'removeMember', error: 'ID invalide.' })

		const result = await removeGroupMember(locals.user, groupId, userId, { revokeLinks: data.get('revoke_links') === '1' })
		if (!result.ok) return toFail('removeMember', result, { id: userId })
	},

	updateLinks: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'updateLinks', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const links = Object.fromEntries(
			GROUP_LINK_FIELDS.map((field) => [field, (data.get(field) as string | null) ?? ''])
		)
		const result = await updateGroupLinks(locals.user, groupId, links)
		if (!result.ok) return toFail('updateLinks', result)

		return { action: 'updateLinks', saved: true }
	},

	uploadLogo: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'uploadLogo', error: 'Aucun groupe actif.' })
		if (logoRequestTooLarge(request)) {
			return fail(413, { action: 'uploadLogo', error: 'Le logo ne peut pas dépasser 2 Mo.' })
		}

		const data = await request.formData()
		const result = await setGroupLogo(locals.user, groupId, data.get('logo'))
		if (!result.ok) return toFail('uploadLogo', result)
	},

	uploadPhoto: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'uploadPhoto', error: 'Aucun groupe actif.' })
		if (groupPhotoRequestTooLarge(request)) {
			return fail(413, { action: 'uploadPhoto', error: 'La photo ne peut pas dépasser 8 Mo.' })
		}

		const data = await request.formData()
		const result = await setGroupPhoto(locals.user, groupId, data.get('photo'))
		if (!result.ok) return toFail('uploadPhoto', result)
	},

	removePhoto: async ({ locals }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'removePhoto', error: 'Aucun groupe actif.' })

		const result = await removeGroupPhoto(locals.user, groupId)
		if (!result.ok) return toFail('removePhoto', result)
	},

	setEmblem: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'setEmblem', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const result = await setGroupEmblem(locals.user, groupId, data.get('emblem'))
		if (!result.ok) return toFail('setEmblem', result)
	},

	// Lieux du groupe : admin du groupe (vérifié par places.ts, comme groups.ts le fait
	// pour les membres). L'adresse arrive par trois champs, coordonnées facultatives.
	addPlace: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'addPlace', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const address = parsePlaceAddress(data.get('address'), data.get('lat'), data.get('lon'))
		const result = await createGroupPlace(locals.user, groupId, data.get('label') as string | null, address)
		if (!result.ok) return fail(result.status, { action: 'addPlace', error: result.error })
	},

	updatePlace: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'updatePlace', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const placeId = parseInt(data.get('place_id') as string)
		if (isNaN(placeId)) return fail(400, { action: 'updatePlace', error: 'ID invalide.' })
		const address = parsePlaceAddress(data.get('address'), data.get('lat'), data.get('lon'))
		const result = await updateGroupPlace(locals.user, groupId, placeId, data.get('label') as string | null, address)
		if (!result.ok) return fail(result.status, { action: 'updatePlace', error: result.error })
	},

	removePlace: async ({ locals, request }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'removePlace', error: 'Aucun groupe actif.' })

		const data = await request.formData()
		const placeId = parseInt(data.get('place_id') as string)
		if (isNaN(placeId)) return fail(400, { action: 'removePlace', error: 'ID invalide.' })
		const result = await deleteGroupPlace(locals.user, groupId, placeId)
		if (!result.ok) return fail(result.status, { action: 'removePlace', error: result.error })
	},

	removeLogo: async ({ locals }) => {
		const groupId = activeGroup(locals)
		if (!locals.user || !groupId) return fail(403, { action: 'removeLogo', error: 'Aucun groupe actif.' })

		const result = await removeGroupLogo(locals.user, groupId)
		if (!result.ok) return toFail('removeLogo', result)
	}
}
