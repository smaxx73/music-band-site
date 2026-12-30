import { scrollBehavior } from './motion'

// Pixels par seconde à la taille 1 : le défilement grossit avec le texte, pour que zoomer ne change
// pas le nombre de lignes lues à la minute.
export const SCROLL_SPEEDS = [6, 9, 12, 16, 21, 27, 35, 45]

/**
 * Le défilement de l'écran « Jouer » : tout seul pour une feuille sans mesures, page par page, ou jusqu'à
 * une ligne. Une seule colonne défile vers le bas. À plusieurs, la feuille se lit de gauche à droite,
 * colonne après colonne sur la hauteur de l'écran : défiler vers le bas ferait fuir le début de la colonne
 * suivante pendant qu'on lit encore la première.
 */
export class SheetScroll {
	/** Le cadre qui défile ; son premier enfant porte les colonnes. */
	node = $state<HTMLElement>()
	running = $state(false)
	/** Vitesse déduite de la durée du morceau : la feuille arrive au bout quand il finit. */
	auto = $state(false)
	speed = $state(2)
	column = $state(1)
	total = $state(1)
	// Un doigt posé sur la feuille la retient : le défilement ne lutte pas contre lui.
	#held = false
	#look: () => { columns: number; scale: number }
	#duration: number | null

	constructor(look: () => { columns: number; scale: number }, duration: number | null) {
		this.#look = look
		this.#duration = duration
		this.auto = !!duration
	}

	// Largeur d'un pas (colonne et gouttière), hauteur d'une colonne, colonnes remplies.
	#columns() {
		const { columns } = this.#look()
		const sheet = this.node?.firstElementChild
		if (columns < 2 || !this.node || !sheet) return null
		const style = getComputedStyle(sheet)
		const px = (value: string) => parseFloat(value) || 0
		const [gap, left] = [px(style.columnGap), px(style.paddingLeft)]
		const stride = (sheet.clientWidth - left - px(style.paddingRight) - (columns - 1) * gap) / columns + gap
		const height = sheet.clientHeight - px(style.paddingTop) - px(style.paddingBottom)
		if (stride <= 0 || height <= 0) return null
		return { columns, left, stride, height, total: Math.max(columns, Math.round((this.node.scrollWidth - left + gap) / stride)) }
	}

	measure = () => {
		const at = this.#columns()
		if (!at) return
		this.total = at.total
		this.column = Math.min(at.total, Math.round(this.node!.scrollLeft / at.stride) + 1)
	}

	#ended() {
		const node = this.node!
		return this.#look().columns > 1 ? node.scrollLeft + node.clientWidth >= node.scrollWidth - 1 : node.scrollTop + node.clientHeight >= node.scrollHeight - 1
	}

	// Un palier est une vitesse de lecture vers le bas. En colonnes, il devient le temps de lire une colonne.
	#paced(speed: number) {
		const at = this.#columns()
		const { scale } = this.#look()
		return at ? (speed * scale * at.stride) / at.height : speed * scale
	}

	// Relu à chaque image, il suit un zoom ou une gravure ABC arrivée en retard. En colonnes, une colonne
	// quitte l'écran quand le temps de la lire est écoulé : les dernières restent, pour être lues.
	#rate() {
		if (!this.auto || !this.#duration) return this.#paced(SCROLL_SPEEDS[this.speed])
		const at = this.#columns()
		return (at ? at.stride * at.total : Math.max(0, this.node!.scrollHeight - this.node!.clientHeight)) / this.#duration
	}

	/** Quitte l'automatique pour le palier juste au-dessus ou au-dessous de lui. */
	change(direction: -1 | 1) {
		let next = this.speed + direction
		if (this.auto && this.node) {
			const rate = this.#rate()
			const levels = SCROLL_SPEEDS.map((speed) => this.#paced(speed))
			next = direction > 0 ? levels.findIndex((level) => level > rate) : levels.findLastIndex((level) => level < rate)
			if (next < 0) next = direction > 0 ? levels.length : 0
			this.auto = false
		}
		this.speed = Math.min(SCROLL_SPEEDS.length - 1, Math.max(0, next))
	}

	/** Relancé au bout de la feuille, il repart du début. */
	toggle() {
		if (!this.running && this.node && this.#ended()) this.top()
		this.running = !this.running
	}
	top() { this.node?.scrollTo({ left: 0, top: 0 }) }

	/** À appeler dans un `$effect` : défile tant que `running` est vrai. */
	run() {
		if (!this.running) return
		let [last, carry] = [0, 0]
		let frame = requestAnimationFrame(function step(this: SheetScroll, time: number) {
			const node = this.node
			if (!node) return
			// Borné : après une suspension de l'onglet, la feuille ne saute pas d'un écran.
			const elapsed = last ? Math.min(.1, (time - last) / 1000) : 0
			last = time
			if (this.#held) carry = 0
			else {
				// La position s'arrondit : on cumule les fractions pour garder une vitesse juste.
				carry += this.#rate() * elapsed
				const whole = Math.floor(carry)
				if (whole) {
					if (this.#look().columns > 1) node.scrollLeft += whole
					else node.scrollTop += whole
					carry -= whole
				}
			}
			if (this.#ended()) { this.running = false; return }
			frame = requestAnimationFrame(step.bind(this))
		}.bind(this))
		return () => cancelAnimationFrame(frame)
	}

	/** Un écran plus loin, moins ce qu'il faut pour garder la dernière ligne lue. */
	turn(direction: -1 | 1) {
		const at = this.#columns()
		if (at) this.node!.scrollBy({ left: direction * Math.max(1, at.columns - 1) * at.stride, behavior: scrollBehavior() })
		else this.node?.scrollBy({ top: direction * this.node.clientHeight * .85, behavior: scrollBehavior() })
	}

	/** Amène ce passage là où l'œil l'attend : au tiers de l'écran, ou dans la colonne de gauche. */
	show(row: HTMLElement) {
		if (!this.node) return
		const [box, frame] = [row.getBoundingClientRect(), this.node.getBoundingClientRect()]
		const at = this.#columns()
		if (at) this.node.scrollTo({ left: Math.floor((box.left - frame.left + this.node.scrollLeft - at.left + 2) / at.stride) * at.stride, behavior: scrollBehavior() })
		else this.node.scrollTo({ top: box.top - frame.top + this.node.scrollTop - this.node.clientHeight * .28, behavior: scrollBehavior() })
	}

	// Écouteurs passifs : retenir le défilement ne doit pas retarder le geste du doigt.
	hold = (node: HTMLElement) => {
		const hold = () => { this.#held = true }
		const release = () => { this.#held = false }
		node.addEventListener('touchstart', hold, { passive: true })
		node.addEventListener('touchend', release)
		node.addEventListener('touchcancel', release)
		return () => {
			node.removeEventListener('touchstart', hold)
			node.removeEventListener('touchend', release)
			node.removeEventListener('touchcancel', release)
			release()
		}
	}
}
