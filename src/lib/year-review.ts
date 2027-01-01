// Le bilan d'une année, pour un membre : ce qu'on raconte, et avec quels mots. Sans base ni écran : ce module se teste
// seul (tests/year-review.test.mjs). Les chiffres viennent de src/lib/server/year-review.ts. Voir « Bilan de l'année »
// dans docs/features.md.
import type { SessionType } from './types'

/** Le bilan annoncé et proposé dans la navigation. Les choix faits à l'oreille et à l'œil sont côté serveur. */
export const REVIEW_YEAR = 2026

/** Les cartes que BandStash pose dans le fil de chaque groupe, une par année, à cette heure-là. */
export const REVIEW_CARDS = [{ year: 2026, at: '2027-01-01T12:00:00+01:00' }]

export type ReviewPhoto = { id: number; url: string; date: string }

export type YearReview = {
	year: number
	/** `false` : aucune présence notée. On raconte alors l'année de ses groupes, sans lui dire qu'il a zéro. */
	own: boolean
	/** Les dates, mois par mois, dans l'ordre. */
	months: SessionType[][]
	first: string | null
	groups: { id: number; name: string; dates: number; instruments: string[]; extract: string | null }[]
	takes: number
	songs: number
	seconds: number
	song: { title: string; group: string; cover: string | null; takes: number; dates: number; seconds: number } | null
	concerts: { id: number; title: string; date: string; group: string; photo: string | null }[]
	bigDay: {
		date: string
		type: SessionType
		group: string
		takes: number
		/** Une autre date qui en compte autant. */
		tie: string | null
		photo: string | null
		songs: { title: string; takes: number }[]
	} | null
	comments: { total: number; takes: number; anchored: number }
	/** La plus marquante d'abord. */
	photos: ReviewPhoto[]
	highlight: ReviewPhoto | null
	next: { type: SessionType; group: string; date: string } | null
}

export type ReviewScene =
	| 'opening' | 'dates' | 'band' | 'groups' | 'music' | 'song' | 'concerts' | 'day' | 'comments' | 'album' | 'end'

const MIN_SONG_TAKES = 3
const MIN_DAY_TAKES = 8
const MIN_COMMENTS = 10
const MIN_PHOTOS = 4
/** Au-delà, une photo ne serait plus qu'un trait dans son chiffre. */
export const MAX_PHOTOS = 24

/** Une scène qui n'aurait presque rien à dire est sautée : un film plus court vaut mieux que de petits chiffres partout. */
export function reviewScenes(r: YearReview): ReviewScene[] {
	const scenes: [ReviewScene, boolean][] = [
		['opening', true],
		['dates', r.own],
		['band', !r.own],
		['groups', r.own && (r.groups.length > 1 || r.groups.some((g) => g.extract))],
		['music', r.own && r.takes > 0],
		['song', !!r.song && r.song.takes >= MIN_SONG_TAKES],
		['concerts', r.concerts.length > 0],
		['day', !!r.bigDay && r.bigDay.takes >= MIN_DAY_TAKES],
		['comments', r.comments.total >= MIN_COMMENTS],
		['album', r.photos.length >= MIN_PHOTOS],
		['end', true]
	]
	return scenes.filter(([, shown]) => shown).map(([scene]) => scene)
}

/** Rien enregistré ni prévu cette année-là : pas de film. */
export function hasReview(r: YearReview): boolean {
	return r.months.some((m) => m.length > 0)
}

// ─── Les mots ──────────────────────────────────────────────────────────────

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const NUMBERS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix']

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`
const inWords = (n: number) => NUMBERS[n] ?? String(n)
const capital = (text: string) => text.charAt(0).toLocaleUpperCase('fr') + text.slice(1)

/** « 2026-11-11 » → « 11 novembre ». L'espace est insécable. */
export function reviewDay(date: string): string {
	const [, month, day] = date.split('-').map(Number)
	return `${day === 1 ? '1er' : day}\u00a0${MONTHS[month - 1]}`
}

/** « d’avril à novembre », « en octobre ». */
export function monthRange(dates: string[]): string {
	const sorted = dates.map((d) => Number(d.slice(5, 7)) - 1).sort((a, b) => a - b)
	const from = MONTHS[sorted[0]], to = MONTHS[sorted[sorted.length - 1]]
	if (from === to) return `en ${from}`
	return `${/^[ao]/.test(from) ? 'd’' : 'de '}${from} à ${to}`
}

export function datesText(r: YearReview): string {
	const counts = r.months.map((m) => m.length)
	const most = Math.max(...counts)
	// « Le plus rempli » ne se dit que s'il l'est nettement.
	if (most >= 4 && counts.filter((c) => c === most).length === 1) {
		return `${capital(MONTHS[counts.indexOf(most)])} a été ton mois le plus rempli\u00a0: ${most} rendez-vous à lui seul.`
	}
	return r.first ? `La première de l’année\u00a0: le ${reviewDay(r.first)}.` : ''
}

const TYPE_NAMES: Record<SessionType, [string, string]> = {
	repetition: ['répétition', 'répétitions'],
	concert: ['concert', 'concerts'],
	studio: ['studio', 'studios'],
	autre: ['autre date', 'autres dates']
}

export function typeCounts(r: YearReview): { type: SessionType; label: string }[] {
	return (['repetition', 'concert', 'studio', 'autre'] as const)
		.map((type) => ({ type, n: r.months.flat().filter((t) => t === type).length }))
		.filter(({ n }) => n > 0)
		.map(({ type, n }) => ({ type, label: plural(n, ...TYPE_NAMES[type]) }))
}

const PLAYED: Record<string, string> = {
	Chant: 'au chant', 'Chœurs': 'aux chœurs', Guitare: 'à la guitare', 'Guitare électrique': 'à la guitare électrique',
	'Guitare acoustique': 'à la guitare acoustique', Basse: 'à la basse', Contrebasse: 'à la contrebasse', Batterie: 'à la batterie',
	Percussions: 'aux percussions', Piano: 'au piano', Claviers: 'aux claviers', 'Synthé': 'au synthé', Orgue: 'à l’orgue',
	Violon: 'au violon', Alto: 'à l’alto', Violoncelle: 'au violoncelle', Saxophone: 'au saxophone', Trompette: 'à la trompette',
	Trombone: 'au trombone', Clarinette: 'à la clarinette', 'Flûte': 'à la flûte', Harmonica: 'à l’harmonica',
	'Accordéon': 'à l’accordéon', 'Ukulélé': 'au ukulélé', Banjo: 'au banjo', Mandoline: 'à la mandoline', Son: 'au son'
}

/** « à la basse et au violon ». Un instrument hors de la liste proposée se dit tel quel. */
export function playedText(instruments: string[]): string {
	const names = instruments.map((i) => PLAYED[i] ?? i.toLocaleLowerCase('fr'))
	return names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? '')
}

export function groupsTitle(r: YearReview): string {
	const n = r.groups.length
	if (n === 1) return 'Ton groupe'
	const roles = new Set(r.groups.map((g) => playedText(g.instruments)))
	return roles.size === n && !roles.has('')
		? `${capital(inWords(n))} groupes, ${inWords(n)} rôles`
		: `${capital(inWords(n))} groupes`
}

export function groupsText(r: YearReview): string {
	if (r.groups.length === 1) return 'Un extrait de votre année.'
	return new Set(r.groups.map((g) => g.dates)).size > 1
		? 'Plus la bande est haute, plus vous vous êtes vus.'
		: 'Autant de dates avec chacun.'
}

/** Un disque de 33 tours tient autour de 42 minutes. */
const VINYL_S = 42 * 60
export const vinyls = (seconds: number) => Math.round(seconds / VINYL_S)

export function musicText(r: YearReview): string {
	const n = vinyls(r.seconds)
	return `de musique enregistrée pendant tes dates.${n > 1 ? ` De quoi remplir ${n} vinyles.` : ''}`
}

export function songText(r: YearReview, duration: string): string {
	const s = r.song!
	const where = r.groups.length > 1 || !r.own ? `, avec ${s.group}` : ''
	const dates = s.dates > 1 ? ` en ${s.dates} dates` : ''
	return `${r.own ? 'Ton' : 'Votre'} morceau de l’année${where}\u00a0: ${plural(s.takes, 'prise')}${dates}, et ${duration} ${/^1 h/.test(duration) ? 'passée' : 'passées'} dessus.`
}

export function concertsTitle(r: YearReview): string {
	const n = r.concerts.length
	return n === 1 ? 'Un concert' : `${capital(inWords(n))} concerts`
}

export function concertsText(r: YearReview): string {
	const byGroup = new Map<string, number>()
	for (const c of r.concerts) byGroup.set(c.group, (byGroup.get(c.group) ?? 0) + 1)
	if (byGroup.size === 1) return `Avec ${r.concerts[0].group}.`
	const parts = [...byGroup].sort((a, b) => b[1] - a[1]).map(([group, n]) => `${inWords(n)} avec ${group}`)
	return `${capital(parts.join(', '))}.`
}

export function dayText(r: YearReview): string {
	const day = r.bigDay!
	const where = { repetition: ' en répétition', concert: ' en concert', studio: ' en studio', autre: '' }[day.type]
	return `${plural(day.takes, 'prise')}${where} avec ${day.group}.${day.tie ? ` Autant que le ${reviewDay(day.tie)}.` : ''}`
}

export function commentsText(r: YearReview): string {
	const { takes, anchored } = r.comments
	const on = `écrits sous ${plural(takes, 'prise')}.`
	if (!anchored) return on
	return `${on} ${anchored} ${anchored > 1 ? 'visent' : 'vise'} un instant précis du morceau.`
}

export function nextText(r: YearReview): string {
	if (!r.next) return 'Merci pour la musique.'
	const what = { repetition: 'répétition', concert: 'concert', studio: 'studio', autre: 'rendez-vous' }[r.next.type]
	return `Et la suite est déjà prévue\u00a0: ${what} avec ${r.next.group} le\u00a0${reviewDay(r.next.date)}.`
}

// ─── Couleurs et dessins communs au film et à la vidéo ─────────────────────

export const TYPE_COLORS = { repetition: '#FFFDF7', concert: '#F0C364', studio: '#5E2E66', autre: '#F2A98F' }
export const BANDS = ['#AC4660', '#2F7579', '#645FA0', '#87508A', '#8C6150', '#4A6A8C']
export const SPINES = ['#B4532F', '#2F7579', '#351E38', '#87508A', '#FFF6EA', '#4C7A5E', '#AC4660', '#645FA0', '#8C6150', '#4A6A8C', '#E25E36']
export const WAVE = [56, 118, 82, 172, 104, 142, 62]

// ─── L'album ───────────────────────────────────────────────────────────────

/** (ombre, lumière). L'encre suit la place dans le chiffre, pas la photo : deux voisines n'ont jamais la même. */
export const INKS: [string, string][] = [
	['#351E38', '#FF895C'], ['#123A3C', '#8FD0C8'], ['#4A1526', '#F2A0AE'], ['#3A2208', '#F0C364'], ['#26224F', '#B3AEEA']
]
export const inkAt = (digit: number, row: number) => INKS[(row + 2 * digit) % INKS.length]

/**
 * Les chiffres de l'année, dessinés pour ce cadre à la manière du logo : traits pleins, courbes rondes, angles francs. Une police
 * changerait d'un appareil à l'autre. Une année qui demande un autre chiffre demande de le dessiner.
 */
export const DIGITS = {
	width: 165, height: 284, gap: 12,
	shapes: {
		'0': 'M0 82.5A82.5 82.5 0 0 1 165 82.5V201.5A82.5 82.5 0 0 1 0 201.5ZM54 82.5V201.5A28.5 28.5 0 0 0 111 201.5V82.5A28.5 28.5 0 0 0 54 82.5Z',
		'2': 'M0 98V82.5A82.5 82.5 0 0 1 165 82.5C165 122 150 143 126 169L72 228H165V284H0V232L86 138C103 119 111 105 111 82.5A28.5 28.5 0 0 0 54 82.5V98Z',
		'6': 'M165 96V82.5A82.5 82.5 0 0 0 0 82.5V201.5A82.5 82.5 0 0 0 165 201.5V194A78 78 0 0 0 87 116C74 116 63 119 54 124V82.5A28.5 28.5 0 0 1 111 82.5V96ZM54 194A28.5 28.5 0 0 1 111 194V201.5A28.5 28.5 0 0 1 54 201.5Z'
	} as Record<string, string>
}

/** À quel point une bande se voit entière : le pied d'un « 2 » est plein, le milieu d'un « 0 » est troué. */
function slotRoom(digit: string, row: number, rows: number): number {
	const first = row === 0, last = row === rows - 1
	if (digit === '2') return last ? 10 : first ? 6 : 3
	if (digit === '6') return last ? 8 : first ? 7 : 4
	return first || last ? 7 : 4
}

/** Répartit les photos entre les chiffres, de haut en bas, les premières de la liste aux places les plus visibles. */
export function fillDigits<T>(digits: string, photos: T[]): T[][] {
	const kept = photos.slice(0, MAX_PHOTOS)
	const rows = [...digits].map((_, k) => Math.floor(kept.length / digits.length) + (k < kept.length % digits.length ? 1 : 0))
	const slots = rows.flatMap((n, k) => Array.from({ length: n }, (_, row) => ({ k, row, room: slotRoom(digits[k], row, n) })))
	const filled = rows.map((n) => new Array<T>(n))
	slots.sort((a, b) => b.room - a.room || a.k - b.k || a.row - b.row).forEach((slot, i) => { filled[slot.k][slot.row] = kept[i] })
	return filled
}
