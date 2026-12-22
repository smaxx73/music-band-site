export const labels = {
	complete: 'Complète',
	partial: 'Partielle',
	passage: 'Passage travaillé',
	unknown: 'Indéterminée'
} as const

export type Completeness = keyof typeof labels
export type TakeInfo = {
	completeness_auto?: Completeness | null
	completeness_manual?: Completeness | null
	coverage_pct?: number | null
}

export function validLabel(value: unknown): value is Completeness {
	return typeof value === 'string' && Object.hasOwn(labels, value)
}

export function labelOf(take: TakeInfo) {
	return take.completeness_manual ?? take.completeness_auto ?? 'unknown'
}
