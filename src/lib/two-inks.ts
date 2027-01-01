// Une photo en deux encres et trame de points, comme une affiche sérigraphiée. Une photo de chaise ou de câbles y devient
// une matière : c'est l'ensemble qu'on regarde (bilan de l'année). Fait dans le navigateur, à partir de la photo déjà servie.

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)

/** Recolore des pixels RGBA. `cell` : pas de la trame, en pixels. */
export function twoInks(rgba: Uint8ClampedArray, width: number, height: number, [dark, light]: [string, string], cell: number): Uint8ClampedArray<ArrayBuffer> {
	const n = width * height
	const gray = new Uint8Array(n)
	const histogram = new Uint32Array(256)
	for (let i = 0; i < n; i++) {
		const g = Math.round(0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2])
		gray[i] = g
		histogram[g]++
	}
	const level = (share: number) => {
		let seen = 0
		for (let v = 0; v < 256; v++) if ((seen += histogram[v]) >= share * n) return v
		return 255
	}
	// Une photo trop sombre ou trop claire revient au milieu, sans quoi elle ne serait qu'un aplat.
	const low = level(0.03), range = Math.max(level(0.97) - low, 1)
	const median = Math.min(0.85, Math.max(0.15, (level(0.5) - low) / range))
	const gamma = Math.log(0.5) / Math.log(median)
	const from = [0, 1, 2].map((i) => channel(dark, i))
	const to = [0, 1, 2].map((i) => channel(light, i))
	const step = (2 * Math.PI * Math.SQRT1_2) / cell

	const out = new Uint8ClampedArray(4 * n)
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x
			const g = Math.min(1, Math.max(0, (gray[i] - low) / range)) ** gamma
			const screen = (Math.cos((x + y) * step) * Math.cos((y - x) * step) + 1) / 2
			const dot = Math.min(1, Math.max(0, (g - (0.15 + 0.7 * screen)) * 5 + 0.5))
			// La trame, et un peu du modelé : sans lui, les visages se perdent.
			const mix = 0.72 * dot + 0.28 * g
			for (let c = 0; c < 3; c++) out[4 * i + c] = from[c] + (to[c] - from[c]) * mix
			out[4 * i + 3] = 255
		}
	}
	return out
}

/** Attend l'image. Pas `decode()` : à plusieurs à la fois, Chromium le laisse parfois sans réponse. */
export function loadImage(image: HTMLImageElement, url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		image.onload = () => resolve(image)
		image.onerror = () => reject(new Error('image illisible'))
		image.src = url
	})
}

/** La photo recolorée, recadrée au centre. */
export async function inkCanvas(url: string, width: number, height: number, inks: [string, string], cell: number): Promise<HTMLCanvasElement> {
	const image = await loadImage(new Image(), url)
	const canvas = document.createElement('canvas')
	canvas.width = width
	canvas.height = height
	const context = canvas.getContext('2d', { willReadFrequently: true })
	if (!context) throw new Error('canvas indisponible')
	const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
	const w = image.naturalWidth * scale, h = image.naturalHeight * scale
	context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
	const pixels = context.getImageData(0, 0, width, height)
	context.putImageData(new ImageData(twoInks(pixels.data, width, height, inks, cell), width, height), 0, 0)
	return canvas
}

/** La même, à son adresse (`blob:`), à libérer par `URL.revokeObjectURL`. */
export async function inkPhoto(url: string, width: number, height: number, inks: [string, string], cell: number): Promise<string> {
	const canvas = await inkCanvas(url, width, height, inks, cell)
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
	if (!blob) throw new Error('image non produite')
	return URL.createObjectURL(blob)
}
