/** L'onglet que vise l'ancre d'une URL (`#partitions`), casse et accents ignorés. */
export function tabFromHash<T extends string>(tabs: readonly T[], hash: string | undefined): T | null {
	const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
	const wanted = plain((hash ?? '').replace(/^#/, ''))
	return tabs.find((tab) => plain(tab) === wanted) ?? null
}
