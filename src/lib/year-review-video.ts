// Le bilan en vidéo verticale, à publier : dessinée et encodée dans le navigateur, sans passer par le serveur. Elle quitte
// BandStash, aux mêmes conditions que l'image : ni nom d'une personne, ni commentaire, et de photos que si le membre les
// demande, en deux encres dans les chiffres de l'année. Aucun son : un extrait de
// reprise n'a pas à sortir du groupe, et les réseaux proposent leur propre musique.
import { muxMp4, type Mp4Sample } from './mp4'
import { inkCanvas } from './two-inks'
import { formatDurationLong } from './types'
import { BANDS, DIGITS, SPINES, TYPE_COLORS, WAVE, fillDigits, groupsTitle, inkAt, playedText, plural, reviewScenes, typeCounts, vinyls, type YearReview } from './year-review'
import { loadSvg, reviewCard } from './year-review-image'

export const VIDEO = { width: 1080, height: 1920, fps: 30 }
const { width: W, height: H, fps: FPS } = VIDEO
// Le profil simple d'abord : ses images sortent dans l'ordre où on les lit, et tout appareil le connaît.
const CODECS = ['avc1.42E028', 'avc1.4D0028']
const FONT = 'system-ui, -apple-system, Roboto, Arial, sans-serif'
const CREAM = '#FFF6EA', PLUM = '#351E38'

type Ctx = CanvasRenderingContext2D
type Scene = { seconds: number; draw: (c: Ctx, t: number) => void }

const config = (codec: string): VideoEncoderConfig =>
	({ codec, width: W, height: H, framerate: FPS, bitrate: 6_000_000, latencyMode: 'realtime', avc: { format: 'avc' } })

/** Le réglage que ce navigateur sait encoder, ou `null`. */
export async function videoConfig(): Promise<VideoEncoderConfig | null> {
	if (typeof VideoEncoder === 'undefined') return null
	for (const codec of CODECS) {
		const answer = await VideoEncoder.isConfigSupported(config(codec)).catch(() => null)
		if (answer?.supported) return config(codec)
	}
	return null
}

// ─── Dessin

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3
/** Un léger dépassement, pour ce qui se pose. */
const land = (x: number) => { const p = clamp(x) - 1; return 1 + 2.2 * p ** 3 + 1.2 * p ** 2 }

/** Ce qui arrive : en fondu, et de `from` pixels plus bas (ou plus haut). */
function enter(c: Ctx, t: number, delay: number, draw: () => void, from = 70) {
	const p = ease((t - delay) / 0.6)
	if (p <= 0) return
	c.save()
	c.globalAlpha *= p
	c.translate(0, (1 - p) * from)
	draw()
	c.restore()
}

function write(c: Ctx, text: string, x: number, y: number, size: number, { fill = CREAM, weight = 800, room = 920, align = 'left' as CanvasTextAlign } = {}) {
	const set = (px: number) => {
		c.font = `${weight} ${px}px ${FONT}`
		if ('letterSpacing' in c) c.letterSpacing = weight >= 800 ? `${(-0.04 * px).toFixed(1)}px` : '0px'
	}
	set(size)
	const wide = c.measureText(text).width
	if (wide > room) set((size * room) / wide)
	c.fillStyle = fill
	c.textAlign = align
	c.fillText(text, x, y)
}

/** Un titre sur deux lignes au plus, coupé entre deux mots, là où les lignes s'équilibrent. */
function twoLines(text: string): string[] {
	if (text.length <= 14 || !text.includes(' ')) return [text]
	const words = text.split(' ')
	const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
	return cuts.sort((a, b) => Math.max(...a.map((l) => l.length)) - Math.max(...b.map((l) => l.length)))[0]
}

const paint = (c: Ctx, color: string, y = 0, height = H - y) => { c.fillStyle = color; c.fillRect(0, y, W, height) }

function disc(c: Ctx, x: number, y: number, radius: number, t: number, { label, colors, rings }: { label: string; colors: [string, string, string]; rings: number }) {
	const shown = Math.min(rings, 40)
	c.save()
	c.translate(x, y)
	c.scale(radius / 200, radius / 200)
	c.beginPath(); c.arc(0, 0, 200, 0, 7); c.fillStyle = '#1B1A19'; c.fill()
	c.strokeStyle = colors[0]
	c.lineWidth = shown > 10 ? 1.8 : 1.2
	for (let i = 0; i < shown; i++) {
		const p = ease((t - 0.4 - (i * 1.6) / shown) / 0.35)
		if (p <= 0) continue
		c.globalAlpha = 0.85 * p
		c.beginPath(); c.arc(0, 0, (82 + (i * 112) / shown) * (0.6 + 0.4 * p), 0, 7); c.stroke()
	}
	c.globalAlpha = 1
	c.rotate((t * Math.PI) / 3)
	c.beginPath(); c.arc(0, 0, 74, 0, 7); c.fillStyle = colors[0]; c.fill()
	c.beginPath(); c.arc(0, 0, 74, -0.58, 1.57); c.closePath(); c.fillStyle = colors[1]; c.fill()
	write(c, label, 0, label.length > 2 ? 17 : 30, label.length > 2 ? 46 : 84, { fill: colors[2], align: 'center', room: 130 })
	c.restore()
}

function stat(c: Ctx, value: string, label: string, x: number, y: number) {
	write(c, value, x, y, 130, { room: 430 })
	write(c, label, x, y + 62, 46, { weight: 500, room: 430 })
}

// ─── Les photos, dans les chiffres de l'année

const DIGIT_SCALE = 1.82
/** Une bande par photo, à la taille où elle se dessine : la trame ne supporte pas d'être redimensionnée. */
type Band = { color: string; photo: HTMLCanvasElement | null }

async function photoBands(r: YearReview, signal: AbortSignal): Promise<Band[][]> {
	return Promise.all(fillDigits(String(r.year), r.photos).map((photos, k) => Promise.all(photos.map(async (photo, row) => {
		const inks = inkAt(k, row)
		const width = Math.round(DIGITS.width * DIGIT_SCALE), height = Math.ceil((DIGITS.height * DIGIT_SCALE) / photos.length) + 1
		// Une photo illisible laisse sa bande unie.
		const made = await inkCanvas(`${photo.url}&size=strip`, width, height, inks, 6).catch(() => null)
		signal.throwIfAborted()
		return { color: inks[1], photo: made }
	}))))
}

function scenes(r: YearReview, named: boolean, bands: Band[][] | null, mark: CanvasImageSource, card: CanvasImageSource): Scene[] {
	const told = reviewScenes(r)
	const signed = (c: Ctx) => c.drawImage(mark, W / 2 - 170, 1650, 340, 38)
	const title = (c: Ctx, t: number, text: string, size: number, fill = CREAM) =>
		enter(c, t, 0, () => write(c, text, 80, 430, size, { fill }))
	const list: (Scene | false)[] = [
		{
			seconds: 2.6,
			draw(c, t) {
				paint(c, PLUM)
				enter(c, t, 0.4, () => disc(c, W / 2, 1210, 430, t, { label: String(r.year), colors: ['#FFCC87', '#FE8251', '#2A1830'], rings: 8 }), -700)
				enter(c, t, 0, () => c.drawImage(mark, 80, 270, 420, 47))
				enter(c, t, 0.15, () => { write(c, r.own ? 'Mon année' : 'Notre année', 80, 480, 158); write(c, 'en musique', 80, 640, 158) })
				paint(c, '#E25E36', 1310)
				paint(c, '#F47A50', 1310, 44)
				c.fillStyle = CREAM
				WAVE.forEach((h, i) => {
					const height = h * 1.9 * ease((t - 0.7 - i * 0.07) / 0.5) * (1 + 0.14 * Math.sin(t * 7 + i * 1.7))
					c.beginPath(); c.roundRect(98 + i * 136, 1580 - height / 2, 70, height, 35); c.fill()
				})
			}
		},
		{
			seconds: 3.6,
			draw(c, t) {
				paint(c, '#B8401C')
				title(c, t, plural(r.months.flat().length, 'date'), 210)
				enter(c, t, 0.25, () => {
					let x = 80, y = 520
					for (const { type, label } of typeCounts(r)) {
						c.font = `600 44px ${FONT}`
						const wide = c.measureText(label).width + 62
						if (x + wide > W - 80) { x = 80; y += 68 }
						c.fillStyle = TYPE_COLORS[type]
						c.beginPath(); c.roundRect(x, y - 36, 42, 42, 8); c.fill()
						write(c, label, x + 58, y, 44, { weight: 600, fill: '#fff' })
						x += wide + 46
					}
				})
				const most = Math.max(...r.months.map((m) => m.length), 1)
				const unit = Math.min(180, 830 / most), step = 920 / 12, total = r.months.flat().length
				let n = 0
				r.months.forEach((types, m) => {
					types.forEach((type, k) => {
						const p = (t - 0.4 - (n++ * 1.6) / total) / 0.35
						if (p <= 0) return
						c.globalAlpha = clamp(p * 3)
						c.fillStyle = TYPE_COLORS[type]
						c.beginPath(); c.roundRect(80 + m * step + 4, 1510 - (k + 1) * unit + 4 - (1 - ease(p)) * 500, step - 8, unit - 8, 9); c.fill()
						c.globalAlpha = 1
					})
					write(c, 'JFMAMJJASOND'[m], 80 + (m + 0.5) * step, 1570, 36, { weight: 700, fill: '#fff', align: 'center' })
				})
				c.fillStyle = '#fff'; c.fillRect(80, 1514, 920, 5)
				signed(c)
			}
		},
		named && r.own && r.groups.length > 1 && {
			seconds: 3.2,
			draw(c, t) {
				paint(c, '#2A1830')
				enter(c, t, 0, () => groupsTitle(r).split(', ').forEach((line, i, all) => write(c, i < all.length - 1 ? `${line},` : line, 80, 380 + i * 118, 112)))
				const shown = r.groups.slice(0, 5)
				const least = 170, room = 980 - least * shown.length, dates = shown.reduce((n, g) => n + g.dates, 0) || 1
				let y = 600
				shown.forEach((g, i) => {
					const height = least + (room * g.dates) / dates, top = y
					enter(c, t, 0.3 + i * 0.3, () => {
						paint(c, BANDS[i % BANDS.length], top, height + 1)
						write(c, g.name, 80, top + height - 88, height > 300 ? 150 : 88, { fill: '#fff' })
						write(c, [plural(g.dates, 'date'), playedText(g.instruments)].filter(Boolean).join(', '), 80, top + height - 30, 42, { weight: 500, fill: '#fff' })
					}, 160)
					y += height
				})
				signed(c)
			}
		},
		r.takes > 0 && {
			seconds: 3.2,
			draw(c, t) {
				paint(c, '#F0C364')
				title(c, t, formatDurationLong(r.seconds), 250, '#3A2208')
				enter(c, t, 0.2, () => write(c, r.own ? 'de musique enregistrée' : 'de musique enregistrée ensemble', 80, 520, 54, { weight: 500, fill: '#3A2208' }))
				const n = Math.min(60, Math.max(1, vinyls(r.seconds))), step = 920 / Math.max(n, 14)
				for (let i = 0; i < n; i++) {
					const h = (560 + ((i * 37) % 5) * 22) * land((t - 0.4 - (i * 1.2) / n) / 0.5) * Number(t > 0.4 + (i * 1.2) / n)
					c.fillStyle = SPINES[(i * 4) % SPINES.length]
					c.beginPath(); c.roundRect(80 + i * step + 2, 1290 - h, step - 5, h, 5); c.fill()
				}
				paint(c, PLUM, 1270)
				paint(c, '#5E3A62', 1270, 32)
				enter(c, t, 1, () => {
					stat(c, String(r.takes), r.takes > 1 ? 'prises' : 'prise', 80, 1470)
					stat(c, String(r.songs), r.songs > 1 ? 'morceaux' : 'morceau', 570, 1470)
				})
				signed(c)
			}
		},
		named && told.includes('song') && {
			seconds: 3.6,
			draw(c, t) {
				const song = r.song!
				const lines = twoLines(song.title)
				paint(c, '#5E2418')
				enter(c, t, 0, () => write(c, r.own ? 'Mon morceau de l’année' : 'Notre morceau de l’année', 80, 320, 50, { weight: 600, fill: '#F7D9CB' }))
				enter(c, t, 0.1, () => lines.forEach((line, i) => write(c, line, 80, 460 + i * 130, lines.length > 1 ? 128 : 170)))
				disc(c, W / 2, 1090, 390, t, { label: song.title.charAt(0).toLocaleUpperCase('fr'), colors: ['#E3A083', '#B4532F', '#4A1A10'], rings: song.takes })
				enter(c, t, 0.9, () => write(c, `${plural(song.takes, 'prise')}${song.dates > 1 ? ` en ${song.dates} dates` : ''}, avec ${song.group}`, W / 2, 1570, 50, { weight: 600, align: 'center' }))
				signed(c)
			}
		},
		!!bands && {
			seconds: 3.8,
			draw(c, t) {
				paint(c, '#1D1020')
				title(c, t, plural(r.photos.length, 'photo'), 190)
				const s = DIGIT_SCALE, wide = DIGITS.width * s, tall = DIGITS.height * s, gap = DIGITS.gap * s
				bands!.forEach((rows, k) => {
					c.save()
					c.translate((W - 2 * wide - gap) / 2 + (k % 2) * (wide + gap), 530 + Math.floor(k / 2) * (tall + gap))
					c.scale(s, s)
					c.clip(new Path2D(DIGITS.shapes[String(r.year)[k]]), 'evenodd')
					c.scale(1 / s, 1 / s)
					rows.forEach((band, row) => {
						const p = ease((t - 0.3 - (row * 4 + k) * 0.07) / 0.5)
						if (p <= 0) return
						const x = Math.round((1 - p) * wide * 1.2) * ((row + k) % 2 ? -1 : 1), y = (row * tall) / rows.length
						c.fillStyle = band.color
						c.fillRect(x, y, wide + 1, tall / rows.length + 1)
						if (band.photo) c.drawImage(band.photo, x, Math.round(y))
					})
					c.restore()
				})
				signed(c)
			}
		},
		{
			seconds: 4.4,
			draw(c, t) {
				paint(c, CREAM)
				c.drawImage(card, 0, (1 - ease(t / 0.7)) * H, W, H)
			}
		}
	]
	return list.filter((s) => s !== false)
}

// ─── Encodage

/** Le fichier à partager. `onProgress` reçoit la part faite, de 0 à 1 ; `signal` arrête tout. */
export async function renderVideo(r: YearReview, { named, photos }: { named: boolean; photos: boolean }, logo: string, encoding: VideoEncoderConfig, signal: AbortSignal, onProgress: (done: number) => void): Promise<Blob> {
	const withPhotos = photos && reviewScenes(r).includes('album')
	const [bands, mark, card] = await Promise.all([withPhotos ? photoBands(r, signal) : null, loadSvg(logo, 840, 94), loadSvg(reviewCard(r, 'story', named, logo), W, H)])
	const film = scenes(r, named, bands, mark, card)
	const total = Math.round(film.reduce((n, s) => n + s.seconds, 0) * FPS)
	const canvas = document.createElement('canvas')
	canvas.width = W
	canvas.height = H
	const c = canvas.getContext('2d', { alpha: false })
	if (!c) throw new Error('canvas indisponible')

	const samples: Mp4Sample[] = []
	let avcc: Uint8Array | null = null
	let color: VideoColorSpaceInit | undefined
	let failure: unknown = null
	let last = -1
	const encoder = new VideoEncoder({
		output(chunk, meta) {
			const description = meta?.decoderConfig?.description
			if (description) avcc ??= new Uint8Array(ArrayBuffer.isView(description) ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description.slice(0))
			color ??= meta?.decoderConfig?.colorSpace
			if (chunk.timestamp <= last) failure ??= new Error('images dans le désordre')
			last = chunk.timestamp
			const data = new Uint8Array(chunk.byteLength)
			chunk.copyTo(data)
			samples.push({ data, key: chunk.type === 'key' })
		},
		error: (err) => { failure ??= err }
	})
	try {
		encoder.configure(encoding)
		let scene = 0, start = 0
		for (let i = 0; i < total; i++) {
			while (scene < film.length - 1 && i / FPS >= start + film[scene].seconds) start += film[scene++].seconds
			c.globalAlpha = 1
			film[scene].draw(c, i / FPS - start)
			const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) })
			encoder.encode(frame, { keyFrame: i % (2 * FPS) === 0 })
			frame.close()
			// Laisse l'encodeur suivre, et l'écran vivre.
			do await new Promise((done) => setTimeout(done)); while (encoder.encodeQueueSize > 6 && !failure && !signal.aborted)
			signal.throwIfAborted()
			if (failure) throw failure
			if (i % 10 === 0) onProgress(i / total)
		}
		await encoder.flush()
		if (failure) throw failure
		if (!avcc || samples.length !== total) throw new Error('vidéo incomplète')
		return new Blob([muxMp4({ samples, avcc, color, width: W, height: H, fps: FPS })], { type: 'video/mp4' })
	} finally {
		if (encoder.state !== 'closed') encoder.close()
	}
}
