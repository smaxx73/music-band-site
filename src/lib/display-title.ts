/** Largeur approchée d'un texte, en « em ». Volontairement large, les polices système différant. */
export function textEm(text: string): number {
	return [...text].reduce((w, c) => w + (/[\p{Lu}MWmw@]/u.test(c) ? 0.8 : /[iljtfr.,'’]/.test(c) ? 0.4 : 0.62), 0)
}

/**
 * Largeur du mot le plus long d'un titre, en « em » approchés. Un titre passe à la ligne
 * entre deux mots, jamais dedans : c'est donc ce mot, pas la longueur du titre, qui borne la
 * taille où l'écrire.
 */
export function widestWordEm(title: string): number {
	return Math.max(1, ...title.split(/[\s/-]+/).map(textEm))
}

const LINE_HEIGHT = 1.05

/**
 * Un texte réparti en lignes, à la plus grande taille qui tienne dans le cadre : un SVG ne
 * passe pas à la ligne tout seul. Un mot ne se coupe pas, il fait baisser la taille. `y` est la
 * ligne de base de chaque ligne, l'ensemble centré sur zéro.
 */
export function fitText(text: string, box: { width: number; height: number; max: number }): { size: number; lines: { text: string; y: number }[] } {
	// « ce soir ? » : la ponctuation double reste avec son mot.
	const words = text.trim().split(/\s+(?![?!:;»])/)
	const wrap = (em: number) => {
		const lines: string[] = []
		for (const word of words) {
			const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word
			if (lines.length && textEm(joined) <= em) lines[lines.length - 1] = joined
			else lines.push(word)
		}
		return lines
	}
	const longest = Math.max(1, ...words.map(textEm))
	let size = Math.min(box.max, box.width / longest)
	let lines = wrap(box.width / size)
	while (lines.length > 1 && lines.length * size * LINE_HEIGHT > box.height) {
		size *= 0.94
		lines = wrap(box.width / size)
	}
	return { size, lines: lines.map((line, i) => ({ text: line, y: size * (0.36 + (i - (lines.length - 1) / 2) * LINE_HEIGHT) })) }
}
