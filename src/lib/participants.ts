export type Participant = { user_id: number | null; name: string; attended: boolean | null }
export type GroupParticipant = { user_id: number; name: string; nickname: string; instruments?: string[]; avatar_version?: number | null }

/** Les invités ne sont jamais identifiés par ressemblance avec un compte. */
export function parseParticipants(value: unknown): Participant[] | null {
	if (!Array.isArray(value)) return null
	const ids = new Set<number>()
	const result: Participant[] = []
	for (const item of value) {
		if (!item || typeof item !== 'object') return null
		const { user_id, attended } = item
		if (attended !== null && typeof attended !== 'boolean') return null
		const name = typeof item.name === 'string' ? item.name.trim() : ''
		if (user_id === null) {
			if (!name || name.length > 200) return null
		} else {
			if (!Number.isSafeInteger(user_id) || user_id <= 0 || ids.has(user_id)) return null
			ids.add(user_id)
		}
		result.push({ user_id, name, attended })
	}
	return result
}

/** Compléter seulement les cases inconnues, sans écraser un absent ou retirer un invité. */
export function addPresent(current: Participant[], selected: GroupParticipant[]): Participant[] {
	const result = [...current]
	for (const member of selected) {
		const index = result.findIndex(p => p.user_id === member.user_id)
		if (index === -1) result.push({ user_id: member.user_id, name: member.name, attended: true })
		else if (result[index].attended === null) result[index] = { ...result[index], attended: true }
	}
	return result
}
