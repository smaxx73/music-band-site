/**
 * Largeur du mot le plus long d'un titre, en « em » approchés. Un titre passe à la ligne
 * entre deux mots, jamais dedans : c'est donc ce mot, pas la longueur du titre, qui borne la
 * taille où l'écrire. Estimation volontairement large, les polices système différant.
 */
export function widestWordEm(title: string): number {
	return Math.max(1, ...title.split(/[\s/-]+/).map((word) =>
		[...word].reduce((w, c) => w + (/[\p{Lu}MWmw@]/u.test(c) ? 0.8 : /[iljtfr.,'’]/.test(c) ? 0.4 : 0.62), 0)
	))
}
