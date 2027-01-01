// L'image du bilan à partager : un SVG écrit ici, rendu en PNG dans le navigateur. Elle quitte BandStash : ni photo, ni nom
// d'une personne, ni commentaire. Les noms des groupes et du morceau n'y sont que si le membre les laisse.
import { textEm } from './display-title'
import { LEGAL } from './legal'
import { loadImage } from './two-inks'
import { formatDurationLong } from './types'
import { plural, type YearReview } from './year-review'

export type CardFormat = 'story' | 'post'
export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
	story: { width: 1080, height: 1920 },
	post: { width: 1080, height: 1350 }
}

const FONT = 'system-ui, -apple-system, Roboto, Arial, sans-serif'
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function text(value: string, x: number, y: number, size: number, { weight = 800, fill = '#351E38', anchor = 'start', room = 920 } = {}): string {
	// Un SVG ne passe pas à la ligne : un texte trop long se réduit.
	const fitted = Math.min(size, room / textEm(value))
	return `<text x="${x}" y="${y}" font-family="${FONT}" font-weight="${weight}" font-size="${fitted.toFixed(1)}" letter-spacing="${weight >= 800 ? (-0.04 * fitted).toFixed(1) : 0}" fill="${fill}" text-anchor="${anchor}">${escape(value)}</text>`
}

/** « Brume, The Lambda et L'Air de Réan ». */
function groupNames(r: YearReview): string {
	const names = r.groups.map((g) => g.name)
	return names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? '')
}

function disc(cx: number, cy: number, radius: number, label: string): string {
	const rings = Array.from({ length: 8 }, (_, i) => `<circle cx="200" cy="200" r="${82 + i * 14}" fill="none" stroke="#FFCC87" stroke-width="1.2" opacity=".85"/>`).join('')
	return `<g transform="translate(${cx - radius} ${cy - radius}) scale(${radius / 200})"><circle cx="200" cy="200" r="200" fill="#1B1A19"/>${rings}` +
		`<circle cx="200" cy="200" r="74" fill="#FFCC87"/><path d="M262 159A74 74 0 0 1 200 274Z" fill="#FE8251"/>` +
		`${text(label, 200, 216, 46, { weight: 900, fill: '#2A1830', anchor: 'middle' })}</g>`
}

/** `logo` : le SVG du logo clair, tel que le sert le site. */
export function reviewCard(r: YearReview, format: CardFormat, named: boolean, logo: string): string {
	const { width, height } = CARD_SIZES[format]
	const story = format === 'story'
	// En story, les réseaux posent leurs boutons sur les 250 pixels du haut et du bas : rien d'utile n'y est écrit.
	const top = story ? 360 : 150
	const dates = r.months.flat().length
	const stats: [string, string][] = [
		[String(dates), dates > 1 ? 'dates' : 'date'],
		[formatDurationLong(r.seconds), 'de musique'],
		[String(r.songs), r.songs > 1 ? 'morceaux' : 'morceau'],
		[String(r.takes), r.takes > 1 ? 'prises' : 'prise']
	]
	const grid = top + (story ? 300 : 285)
	const row = story ? 190 : 170
	const cells = stats.map(([value, label], i) => {
		const x = 80 + (i % 2) * 480, y = grid + Math.floor(i / 2) * row
		return text(value, x, y, 112, { room: 430 }) + text(label, x, y + 52, 42, { weight: 500, fill: '#5A4A55' })
	}).join('')
	const names = grid + row * 2 + (story ? 20 : 0)
	const details = named
		? text(groupNames(r), 80, names, 46, { weight: 700 }) +
			(r.song ? text(`${r.own ? 'Mon' : 'Notre'} morceau de l’année : ${r.song.title}, ${plural(r.song.takes, 'prise')}`, 80, names + 62, 38, { weight: 500, fill: '#5A4A55' }) : '')
		: ''
	const crate = height - (story ? 480 : 250)
	const radius = story ? 330 : 250
	const centre = named ? crate - (story ? 60 : 10) : crate - radius * 0.45
	const mark = logo.slice(logo.indexOf('<svg')).replace('<svg ', `<svg x="${width / 2 - 300}" y="${crate + (story ? 74 : 62)}" width="600" height="67" `)

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
		`<rect width="${width}" height="${height}" fill="#FFF6EA"/>` +
		text(r.own ? 'Mon année' : 'Notre année', 80, top, 128) + text(`en musique, ${r.year}`, 80, top + 126, 108) +
		cells + disc(width / 2, centre + radius * 0.62, radius, String(r.year)) +
		`<rect y="${crate}" width="${width}" height="${height - crate}" fill="#351E38"/><rect y="${crate}" width="${width}" height="26" fill="#4D2F51"/>` +
		mark + text(new URL(LEGAL.siteUrl).host, width / 2, crate + (story ? 214 : 194), 50, { weight: 700, fill: '#FFF6EA', anchor: 'middle' }) +
		details + '</svg>'
}

/** Un SVG prêt à être dessiné. */
export async function loadSvg(svg: string, width: number, height: number): Promise<HTMLImageElement> {
	// Sans dimensions écrites dans le fichier, un navigateur peut lui en supposer (300 × 150) et l'aplatir en le dessinant.
	const sized = /<svg[^>]*\swidth=/.test(svg) ? svg : svg.replace('<svg ', `<svg width="${width}" height="${height}" `)
	const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }))
	try {
		return await loadImage(new Image(width, height), url)
	} finally {
		URL.revokeObjectURL(url)
	}
}

/** Le PNG, prêt à partager. */
export async function renderCard(svg: string, format: CardFormat): Promise<Blob> {
	const { width, height } = CARD_SIZES[format]
	const image = await loadSvg(svg, width, height)
	const canvas = document.createElement('canvas')
	canvas.width = width
	canvas.height = height
	const context = canvas.getContext('2d')
	if (!context) throw new Error('canvas indisponible')
	context.drawImage(image, 0, 0, width, height)
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
	if (!blob) throw new Error('image non produite')
	return blob
}
