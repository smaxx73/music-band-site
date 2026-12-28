// Le visuel d'un groupe sans photo, choisi par son admin (`groups.emblem`, migration 072).
export const GROUP_EMBLEMS = ['case', 'pass', 'tee'] as const
export type GroupEmblem = (typeof GROUP_EMBLEMS)[number]

export const GROUP_EMBLEM_LABELS: Record<GroupEmblem, string> = {
	case: 'Caisse de tournée',
	pass: 'Pass de coulisses',
	tee: 'T-shirt'
}

export const isGroupEmblem = (value: unknown): value is GroupEmblem => GROUP_EMBLEMS.includes(value as GroupEmblem)

/** L'initiale d'un groupe, sans son article : « The Lambda » donne L, « Lambda » aussi. */
export function groupInitial(name: string): string {
	const bare = name.trim().replace(/^(?:(?:les?|la|the)\s+|l['’]\s*)/i, '')
	return (bare.match(/[\p{L}\p{N}]/u)?.[0] ?? '♪').toLocaleUpperCase('fr')
}
