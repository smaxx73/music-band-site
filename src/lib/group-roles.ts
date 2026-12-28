import type { ConfirmRequest } from '$lib/confirm-submit.svelte'

/**
 * Question posée avant de changer le rôle d'un membre dans un groupe, depuis `/group`
 * comme depuis `/admin/groups/[id]`. Le `<select>` a déjà changé de valeur quand on la
 * pose : y renoncer le remet sur le rôle actuel.
 */
export function groupRoleChangeRequest(form: HTMLFormElement, memberName: string, currentRole: string): ConfirmRequest {
	const select = form.elements.namedItem('role') as HTMLSelectElement
	const granting = select.value === 'admin'
	return {
		level: 'info',
		title: granting ? 'Nommer admin du groupe ?' : 'Retirer le rôle d’admin ?',
		message: granting
			? `${memberName} pourra gérer les membres, le nom, le logo, les liens et les lieux du groupe, et supprimer le contenu des autres.`
			: `${memberName} redeviendra simple membre du groupe.`,
		confirmLabel: granting ? 'Nommer admin' : 'Retirer le rôle',
		onCancel: () => (select.value = currentRole)
	}
}

/**
 * Question posée avant de retirer un membre d'un groupe. S'il a créé des liens d'écoute
 * publics encore valides, elle propose de les révoquer : décoché d'office, c'est sans retour.
 */
export function removeMemberRequest(memberName: string, shareCount = 0): ConfirmRequest {
	return {
		level: 'warning',
		title: 'Retirer ce membre ?',
		message: `${memberName} n'aura plus accès au groupe. Ses sessions, prises et commentaires y restent, et il pourra y être ajouté de nouveau.`,
		confirmLabel: 'Retirer du groupe',
		option: shareCount > 0 ? {
			name: 'revoke_links',
			label: shareCount > 1
				? `Révoquer aussi les ${shareCount} liens d'écoute publics créés par ${memberName}`
				: `Révoquer aussi le lien d'écoute public créé par ${memberName}`,
			hint: shareCount > 1
				? 'Sinon, ils restent ouverts jusqu’à leur expiration. Un lien révoqué ne se rétablit pas.'
				: 'Sinon, il reste ouvert jusqu’à son expiration. Un lien révoqué ne se rétablit pas.'
		} : undefined
	}
}

/**
 * Question posée avant de changer le nom d'un groupe, depuis `/group` comme depuis
 * `/admin/groups/[id]` : il se lit aussi hors du groupe.
 */
export function renameGroupRequest(currentName: string, newName: string): ConfirmRequest {
	return {
		level: 'warning',
		title: 'Renommer le groupe ?',
		message: `« ${currentName} » s'appellera « ${newName} » pour tous ses membres, et sur les liens d'écoute publics et les invitations déjà envoyés.`,
		confirmLabel: 'Renommer'
	}
}
