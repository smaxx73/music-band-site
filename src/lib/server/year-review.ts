import { mkdir, rename, stat } from 'fs/promises'
import { randomUUID } from 'crypto'
import { tmpdir } from 'os'
import { join } from 'path'
import sql from './db'
import { imageFrame, renderFiltered } from './ffmpeg'
import { audioPath } from './storage'
import { localDateOnly } from '$lib/date'
import { PLACEHOLDER_SONG_PREFIX } from '$lib/songs'
import { sessionTypeLabel, type SessionType } from '$lib/types'
import type { ReviewPhoto, YearReview } from '$lib/year-review'

// Le bilan d'une année appartient à un membre et traverse tous ses groupes : rien n'y est filtré par le groupe actif, tout
// l'est par ses appartenances (`groupIds`, tirés de la session). D'où ses propres routes pour les photos, les pochettes et
// les extraits, que les routes ordinaires ne servent que dans le groupe actif. Un groupe quitté n'y paraît plus.

type Extract = { group: number; recording: number; start: number; duration: number; gain: number }
type Picks = {
	/** Un passage par groupe, retenu à l'oreille ; `gain` (dB) les met au même volume. */
	extracts: Extract[]
	/** La photo qui ouvre l'album, par préférence : la première où le membre était. */
	highlights: number[]
	/** Sessions dont la photo est parlante, la plus parlante d'abord : elles vont aux places les plus visibles. */
	photos: number[]
}

/** Ce qui se choisit à l'œil et à l'oreille, par id de la prod. Un id absent est ignoré. */
const PICKS: Record<number, Picks> = {
	2026: {
		extracts: [
			{ group: 2, recording: 290, start: 25.47, duration: 19.3, gain: -1.5 }, // Brume, « Your Heart Is As Black As Night »
			{ group: 4, recording: 263, start: 87.35, duration: 18.4, gain: -0.3 }, // The Lambda, « The Puppets' Ball »
			{ group: 5, recording: 18, start: 228.03, duration: 20.9, gain: -2 } // L'Air de Réan, « Jimmy »
		],
		highlights: [52, 7, 18],
		photos: [10, 15, 7, 27, 43, 20, 52, 21, 34, 33, 19, 16, 32, 18, 47, 38, 40, 25, 26, 35]
	}
}

export const reviewExists = (year: number) => year in PICKS

const photoUrl = (sessionId: number, version: number) => `/api/year-review/photos/${sessionId}?v=${version}`

/** Un lieu saisi « chez Max » devient ici un titre. */
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('fr') + text.slice(1)

type SessionRow = {
	id: number
	group_id: number
	group_name: string
	date: string
	type: SessionType
	title: string | null
	location: string | null
	photo_version: number | null
}

export async function yearReview(userId: number, groupIds: number[], year: number, today = localDateOnly()): Promise<YearReview> {
	const from = `${year}-01-01`, to = `${year}-12-31`

	// Les dates de ses groupes, et s'il y était : seule une présence notée compte, pas une réponse « Présent ».
	const events = await sql<{ id: number; group_id: number; date: string; type: SessionType; attended: boolean }[]>`
		SELECT e.id, e.group_id, e.date, e.type, coalesce(p.attended, false) AS attended
		FROM calendar_events e
		LEFT JOIN activity_participants p ON p.event_id = e.id AND p.user_id = ${userId}
		WHERE e.group_id = ANY(${groupIds}) AND e.type != 'indisponibilite'
		  AND e.date BETWEEN ${from} AND ${to} AND e.date <= ${today}
		ORDER BY e.date, e.start_time NULLS LAST, e.id
	`
	const own = events.some((e) => e.attended)
	const dates = events.filter((e) => !own || e.attended)
	const eventIds = dates.map((e) => e.id)

	const [sessions, groups, totals, songs, comments, [next]] = await Promise.all([
		sql<SessionRow[]>`
			SELECT s.id, s.group_id, g.name AS group_name, s.date, s.type, s.title, s.location,
			       floor(EXTRACT(EPOCH FROM sp.updated_at) * 1000)::float8 AS photo_version
			FROM sessions s
			JOIN groups g ON g.id = s.group_id
			LEFT JOIN session_photos sp ON sp.session_id = s.id
			WHERE s.event_id = ANY(${eventIds})
			ORDER BY s.date, s.id
		`,
		sql<{ id: number; name: string; instruments: string[] }[]>`
			SELECT g.id, g.name, ug.instruments
			FROM user_groups ug JOIN groups g ON g.id = ug.group_id
			WHERE ug.user_id = ${userId} AND g.id = ANY(${groupIds})
		`,
		sql<{ session_id: number; takes: number; seconds: number }[]>`
			SELECT s.id AS session_id, count(*)::int AS takes, coalesce(sum(r.duration_s), 0)::int AS seconds
			FROM recordings r JOIN sessions s ON s.id = r.session_id
			WHERE s.event_id = ANY(${eventIds})
			GROUP BY s.id
		`,
		sql<{ id: number; title: string; group_name: string; session_id: number; takes: number; seconds: number; cover_version: number | null }[]>`
			SELECT so.id, so.title, g.name AS group_name, s.id AS session_id, count(*)::int AS takes,
			       coalesce(sum(r.duration_s), 0)::int AS seconds,
			       floor(EXTRACT(EPOCH FROM sc.updated_at) * 1000)::float8 AS cover_version
			FROM recordings r
			JOIN sessions s ON s.id = r.session_id
			JOIN songs so ON so.id = r.song_id
			JOIN groups g ON g.id = so.group_id
			LEFT JOIN song_covers sc ON sc.song_id = so.id
			WHERE s.event_id = ANY(${eventIds})
			GROUP BY so.id, g.name, s.id, sc.updated_at
		`,
		// Le nombre seul : ce qu'il a écrit n'est jamais cité. Sous des prises, puisque c'est d'elles qu'on parle.
		sql<{ total: number; takes: number; anchored: number }[]>`
			SELECT count(*)::int AS total, count(DISTINCT c.recording_id)::int AS takes, count(c.timestamp_s)::int AS anchored
			FROM comments c
			JOIN recordings r ON r.id = c.recording_id
			JOIN sessions s ON s.id = r.session_id
			WHERE c.author_user_id = ${userId} AND s.group_id = ANY(${groupIds})
			  AND c.created_at AT TIME ZONE 'Europe/Paris' >= ${from}::date
			  AND c.created_at AT TIME ZONE 'Europe/Paris' < ${to}::date + 1
		`,
		// Le prochain concert, sinon la prochaine date.
		sql<{ type: SessionType; group_name: string; date: string }[]>`
			SELECT e.type, g.name AS group_name, e.date
			FROM calendar_events e JOIN groups g ON g.id = e.group_id
			WHERE e.group_id = ANY(${groupIds}) AND e.type != 'indisponibilite' AND e.date >= ${today} AND e.date > ${to}
			ORDER BY (e.type = 'concert') DESC, e.date LIMIT 1
		`
	])

	const picks = PICKS[year]
	const extracts = await extractTitles(picks?.extracts ?? [], groupIds)

	// ─── Le morceau le plus enregistré. « À nommer » n'en est pas un.
	const bySong = new Map<number, { title: string; group: string; cover: string | null; takes: number; dates: number; seconds: number }>()
	for (const row of songs) {
		const song = bySong.get(row.id) ?? {
			title: row.title, group: row.group_name, takes: 0, dates: 0, seconds: 0,
			cover: row.cover_version === null ? null : `/api/year-review/covers/${row.id}?v=${row.cover_version}`
		}
		song.takes += row.takes
		song.dates++
		song.seconds += row.seconds
		bySong.set(row.id, song)
	}
	const song = [...bySong.values()]
		.filter((s) => !s.title.startsWith(PLACEHOLDER_SONG_PREFIX))
		.sort((a, b) => b.takes - a.takes || b.seconds - a.seconds)[0] ?? null

	// ─── La date la plus chargée en prises. À égalité, celle qui a une photo ; l'autre est citée.
	const takesOf = new Map(totals.map((t) => [t.session_id, t.takes]))
	const busiest = sessions
		.filter((s) => takesOf.has(s.id))
		.sort((a, b) => takesOf.get(b.id)! - takesOf.get(a.id)! || Number(b.photo_version !== null) - Number(a.photo_version !== null))
	const day = busiest[0]

	const withPhoto = sessions.filter((s) => s.photo_version !== null)
	const toPhoto = (s: SessionRow): ReviewPhoto => ({ id: s.id, url: photoUrl(s.id, s.photo_version!), date: s.date })
	const rank = (id: number) => { const at = picks?.photos.indexOf(id) ?? -1; return at < 0 ? Infinity : at }
	const highlight = (picks?.highlights ?? []).map((id) => withPhoto.find((s) => s.id === id)).find((s) => !!s)
		?? withPhoto.find((s) => s.type === 'concert')

	return {
		year,
		own,
		months: Array.from({ length: 12 }, (_, m) => dates.filter((e) => Number(e.date.slice(5, 7)) === m + 1).map((e) => e.type)),
		first: dates[0]?.date ?? null,
		groups: groups
			.map((g) => ({
				id: g.id, name: g.name, instruments: g.instruments.slice(0, 2),
				dates: dates.filter((e) => e.group_id === g.id).length,
				extract: extracts.get(g.id) ?? null
			}))
			.filter((g) => g.dates > 0)
			.sort((a, b) => b.dates - a.dates),
		takes: totals.reduce((n, t) => n + t.takes, 0),
		songs: bySong.size,
		seconds: totals.reduce((n, t) => n + t.seconds, 0),
		song,
		concerts: sessions.filter((s) => s.type === 'concert').map((s) => ({
			id: s.id, title: capitalize(s.title ?? s.location ?? sessionTypeLabel('concert')), date: s.date, group: s.group_name,
			photo: s.photo_version === null ? null : photoUrl(s.id, s.photo_version)
		})),
		bigDay: day ? {
			date: day.date, type: day.type, group: day.group_name, takes: takesOf.get(day.id)!,
			tie: busiest[1] && takesOf.get(busiest[1].id) === takesOf.get(day.id) ? busiest[1].date : null,
			photo: day.photo_version === null ? null : photoUrl(day.id, day.photo_version),
			songs: songs.filter((s) => s.session_id === day.id)
				.sort((a, b) => b.takes - a.takes || a.title.localeCompare(b.title, 'fr'))
				.map(({ title, takes }) => ({ title, takes }))
		} : null,
		comments: comments[0],
		photos: [...withPhoto].sort((a, b) => rank(a.id) - rank(b.id) || a.date.localeCompare(b.date)).map(toPhoto),
		highlight: highlight ? toPhoto(highlight) : null,
		next: next ? { type: next.type, group: next.group_name, date: next.date } : null
	}
}

// ─── Photos et pochettes ───────────────────────────────────────────────────

/** Une bande de chiffre fait 171 px de large au plus : la photo entière pèserait pour rien, vingt fois. */
const STRIP = { width: 540, height: 203 }

/** La photo d'une session d'un de ses groupes, `null` sinon. */
export async function reviewPhoto(groupIds: number[], sessionId: number, strip: boolean): Promise<Buffer | null> {
	const [photo] = await sql<{ image: Buffer }[]>`
		SELECT sp.image FROM session_photos sp JOIN sessions s ON s.id = sp.session_id
		WHERE sp.session_id = ${sessionId} AND s.group_id = ANY(${groupIds})
	`
	if (!photo) return null
	return strip ? imageFrame(photo.image, STRIP.width, STRIP.height, 'cover') : photo.image
}

export async function reviewCover(groupIds: number[], songId: number): Promise<Buffer | null> {
	const [cover] = await sql<{ image: Buffer }[]>`
		SELECT sc.image FROM song_covers sc JOIN songs s ON s.id = sc.song_id
		WHERE sc.song_id = ${songId} AND s.group_id = ANY(${groupIds})
	`
	return cover?.image ?? null
}

// ─── Extraits ──────────────────────────────────────────────────────────────

/** Les extraits qui peuvent vraiment se jouer : la prise existe encore, est bien à ce groupe et a une piste audio. */
async function extractTitles(extracts: Extract[], groupIds: number[]): Promise<Map<number, string>> {
	const mine = extracts.filter((e) => groupIds.includes(e.group))
	if (mine.length === 0) return new Map()
	const rows = await sql<{ id: number; group_id: number; title: string }[]>`
		SELECT r.id, s.group_id, so.title
		FROM recordings r JOIN sessions s ON s.id = r.session_id JOIN songs so ON so.id = r.song_id
		WHERE r.id = ANY(${mine.map((e) => e.recording)}) AND r.file_path IS NOT NULL
	`
	return new Map(mine.flatMap((e) => {
		const row = rows.find((r) => r.id === e.recording && r.group_id === e.group)
		return row ? [[e.group, row.title] as const] : []
	}))
}

const EXTRACT_DIR = join(tmpdir(), 'band-year-review')
const FADE_IN_S = 0.12
const FADE_OUT_S = 1.2
const rendering = new Map<string, Promise<void>>()

/**
 * Le fichier de l'extrait d'un de ses groupes, taillé à la première demande puis gardé dans le répertoire temporaire :
 * jamais dans `AUDIO_DIR`, ce n'est pas une prise. `null` si ce groupe n'est pas le sien ou n'en a pas.
 */
export async function reviewExtract(groupIds: number[], year: number, groupId: number): Promise<string | null> {
	const pick = PICKS[year]?.extracts.find((e) => e.group === groupId)
	if (!pick || !(await extractTitles([pick], groupIds)).has(groupId)) return null

	const source = audioPath(pick.recording)
	const info = await stat(source).catch(() => null)
	if (!info) return null
	// Le son de la prise a changé (amélioré, recadrage défait) : un autre nom, donc un autre rendu.
	const target = join(EXTRACT_DIR, `${year}-${pick.recording}-${Math.round(info.mtimeMs)}.mp3`)
	if (await stat(target).catch(() => null)) return target

	// Deux membres à la fois : un seul rendu.
	let job = rendering.get(target)
	if (!job) {
		job = (async () => {
			await mkdir(EXTRACT_DIR, { recursive: true })
			const draft = `${target}.${randomUUID()}.tmp`
			await renderFiltered(source, draft, [
				`atrim=start=${pick.start}:duration=${pick.duration}`,
				'asetpts=PTS-STARTPTS',
				`volume=${pick.gain}dB`,
				`afade=t=in:d=${FADE_IN_S}`,
				`afade=t=out:st=${(pick.duration - FADE_OUT_S).toFixed(2)}:d=${FADE_OUT_S}`
			])
			await rename(draft, target)
		})().finally(() => rendering.delete(target))
		rendering.set(target, job)
	}
	await job
	return target
}
