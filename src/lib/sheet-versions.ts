/** Comparer deux versions d'une feuille de répétition, et dire ce qu'un enregistrement ferait perdre. */
import type { SheetLoss } from './practice.ts'

type Sheet = { manifest: { id: number; type: string; label: string }[]; contents: Record<string, string> }

/** Combien de lignes d'une version ne sont pas dans l'autre ; une ligne réécrite ne compte qu'une fois. */
export function sheetGap(a: Sheet, b: Sheet): number {
	const rows = ({ manifest, contents }: Sheet) => manifest
		.flatMap(({ id, label }) => [`# ${label}`, ...(contents[id] ?? '').split(/\r?\n/)])
		.map((row) => row.trim()).filter(Boolean)
	const [ours, theirs] = [rows(a), rows(b)]
	const count = new Map<string, number>()
	for (const row of ours) count.set(row, (count.get(row) ?? 0) + 1)
	for (const row of theirs) count.set(row, (count.get(row) ?? 0) - 1)
	const gaps = [...count.values()]
	const gap = Math.max(gaps.reduce((sum, n) => sum + Math.max(0, n), 0), gaps.reduce((sum, n) => sum + Math.max(0, -n), 0))
	// Les mêmes lignes dans un autre ordre : au moins une a bougé.
	return gap || Number(ours.join('\n') !== theirs.join('\n'))
}

const percent = (part: number) => `${Math.round(part * 100)} %`

/** Ce que l'écran en dit, avant d'enregistrer quand même. */
export function lossMessage({ unmeasured, faults, bars, take }: SheetLoss): string {
	if (unmeasured) return 'La feuille n’est plus écrite en mesures : « Travailler » ne pourra plus suivre aucune prise, pour tout le groupe.'
	return [
		faults ? `La feuille a ${faults} faute${faults > 1 ? 's' : ''} de plus qu’avant : ${faults > 1 ? 'elles sont signalées' : 'elle est signalée'} sous le texte.` : '',
		take ? `Elle retrouve ${percent(take.after)} de la prise ${take.take}, contre ${percent(take.before)} avant.` : '',
		bars.before !== bars.after ? `Elle compte ${bars.after} mesures au lieu de ${bars.before}.` : '',
		'« Travailler » la suivra moins bien, pour tout le groupe.'
	].filter(Boolean).join(' ')
}
