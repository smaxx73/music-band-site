// Où l'on en est du programme après chaque morceau : ce qui dit, en préparant un concert,
// quel titre tombe à la demi-heure. Pur, pour être testé (tests/setlist-running-time).

export type RunningTime = {
	/** Durée jouée à la fin de ce morceau, en secondes. */
	end_s: number
	/** Une durée manque jusqu'ici : la valeur est un plancher, elle s'écrit avec « ≈ ». */
	approximate: boolean
}

export function runningTimes(items: { reference_duration_s: number | null }[]): RunningTime[] {
	let end_s = 0
	let approximate = false
	return items.map(({ reference_duration_s }) => {
		if (reference_duration_s === null) approximate = true
		else end_s += reference_duration_s
		return { end_s, approximate }
	})
}
