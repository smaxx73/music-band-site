import { validLabel } from '$lib/completeness'
import type { RequestHandler } from './$types'
import { json } from '@sveltejs/kit'
import { copyFile, unlink } from 'fs/promises'
import sql from '$lib/server/db'
import { convertToMp3, getDuration } from '$lib/server/ffmpeg'
import {
	assertTrimmedAudio,
	convertWithCut,
	discardCutParts,
	hashWithTrim,
	keepCutParts,
	readAudioTrim
} from '$lib/server/audio-trim'
import { audioPath, ensureAudioDir } from '$lib/server/storage'
import {
	allowedAudioMime,
	cleanSourceFileName,
	MAX_UPLOAD_SIZE,
	receiveMultipartAudio
} from '$lib/server/upload-stream'
import { notifyRecordings } from '$lib/server/notifications'
import { resolveYouTubeVideo } from '$lib/server/youtube'
import { claim } from '$lib/server/pending-takes'
import type { Recording } from '$lib/types'

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return json({ error: 'Non autorisé' }, { status: 401 })
	if (!locals.user.current_group_id) return json({ error: 'Aucun groupe actif.' }, { status: 403 })

	const groupId = locals.user.current_group_id
	const user = locals.user.display_name
	const userId = locals.user.id

	const token = request.headers.get('x-pending-take')
	const received = token ? claim(token, userId, groupId) : await receiveMultipartAudio(request, {
		allowedMime: await allowedAudioMime(),
		maxSize: MAX_UPLOAD_SIZE
	})
	if (!received) return json({ error: 'Fichier expiré.' }, { status: 410 })
	if (!received.ok) return json({ error: received.error }, { status: received.status })
	if (token) {
		const fields = new URL(request.url).searchParams
		received.fields = Object.fromEntries(fields)
	}

	const { tmpPath: rawTmpPath, hash: sourceHash, fileName, fields } = received
	const sourceFileName = cleanSourceFileName(fileName)
	const mp3TmpPath = rawTmpPath + '.mp3'

	const manual = fields.completeness_manual || null
	if (manual && !validLabel(manual)) {
		await unlink(rawTmpPath).catch(() => {})
		return json({ error: 'Étiquette invalide.' }, { status: 400 })
	}
	const sessionId = parseInt(fields.session_id ?? '')
	const songId = parseInt(fields.song_id ?? '')

	if (!sessionId || isNaN(sessionId)) {
		await unlink(rawTmpPath).catch(() => {})
		return json({ error: 'session_id manquant ou invalide.' }, { status: 400 })
	}
	if (!songId || isNaN(songId)) {
		await unlink(rawTmpPath).catch(() => {})
		return json({ error: 'song_id manquant ou invalide.' }, { status: 400 })
	}
	const { trim, error: trimError } = await readAudioTrim(fields, rawTmpPath)
	if (trimError) {
		await unlink(rawTmpPath).catch(() => {})
		return json({ error: trimError }, { status: 400 })
	}
	const fileHash = hashWithTrim(sourceHash, trim)

	try {
		// Détection de doublon par hash SHA-256
		const [duplicate] = await sql`
			SELECT r.id, r.take, ses.date AS session_date, s.title AS song_title
			FROM recordings r
			JOIN sessions ses ON ses.id = r.session_id
			JOIN songs s ON s.id = r.song_id
			WHERE r.file_hash = ${fileHash} AND ses.group_id = ${groupId}
		`
		if (duplicate) {
			await unlink(rawTmpPath).catch(() => {})
			return json({ error: 'doublon', duplicate }, { status: 409 })
		}

		// Piste audio d'une vidéo YouTube : la vidéo est vérifiée avant la conversion,
		// qui est la partie coûteuse de l'upload.
		let video: { videoId: string; title: string | null } | null = null
		if (fields.youtube_url?.trim()) {
			const resolved = await resolveYouTubeVideo(fields.youtube_url, groupId)
			if (!resolved.ok) {
				await unlink(rawTmpPath).catch(() => {})
				return json(
					{ error: resolved.error, ...(resolved.duplicate ? { duplicate: resolved.duplicate } : {}) },
					{ status: resolved.status }
				)
			}
			video = { videoId: resolved.videoId, title: resolved.title }
		}

		// Conversion ffmpeg : disk → disk, jamais en mémoire Node
		const cut = trim ? await convertWithCut(rawTmpPath, mp3TmpPath, trim) : null
		if (!trim) await convertToMp3(rawTmpPath, mp3TmpPath, { keepSilence: !video })
		await assertTrimmedAudio(mp3TmpPath, trim)
		await unlink(rawTmpPath).catch(() => {})

		// Durée via ffprobe
		const duration = await getDuration(mp3TmpPath)

		// Transaction : calcul du take + insertion
		const recording = (await sql.begin(async (tx) => {
			// Vérifier que session et morceau existent et appartiennent au groupe actif
			const [song] = await tx<{ id: number; title: string }[]>`
				SELECT id, title FROM songs WHERE id = ${songId} AND group_id = ${groupId} FOR UPDATE
			`
			if (!song) throw Object.assign(new Error('song_not_found'), { code: 'song_not_found' })

			const [session] = await tx`SELECT id FROM sessions WHERE id = ${sessionId} AND group_id = ${groupId}`
			if (!session) throw Object.assign(new Error('session_not_found'), { code: 'session_not_found' })

			const [{ take }] = await tx`
				SELECT COALESCE(MAX(take), 0) + 1 AS take
				FROM recordings
				WHERE song_id = ${songId}
			`
			const [rec] = await tx<Recording[]>`
				INSERT INTO recordings (session_id, song_id, take, file_path, source_file_name, duration_s, uploaded_by, uploaded_by_user_id, file_hash, youtube_video_id, youtube_title, completeness_manual)
				VALUES (${sessionId}, ${songId}, ${take}, ${'pending'}, ${sourceFileName}, ${duration}, ${user}, ${userId}, ${fileHash}, ${video?.videoId ?? null}, ${video?.title ?? null}, ${manual})
				RETURNING *
			`
			return { ...rec, song_title: song.title }
		})) as Recording & { song_title: string }

		// /tmp et AUDIO_DIR sont sur des systèmes de fichiers Docker distincts :
		// copier avant de supprimer le fichier temporaire plutôt que d'utiliser rename.
		await ensureAudioDir()
		await copyFile(mp3TmpPath, audioPath(recording.id))
		// Un recadrage se fait vite et se remarque tard : ce qu'il écarte reste, pour le défaire.
		if (cut) await keepCutParts(mp3TmpPath, audioPath(recording.id))
		await unlink(mp3TmpPath).catch(() => {})

		// Mettre à jour file_path
		const filePath = `${recording.id}.mp3`
		await sql`
			UPDATE recordings
			SET file_path = ${filePath}, trim_start_s = ${cut?.startS ?? null}, trim_end_s = ${cut?.endS ?? null},
			    source_file_hash = ${cut ? sourceHash : null}
			WHERE id = ${recording.id}
		`

		const { song_title, ...created } = recording

		// Un envoi par lots passe ici fichier après fichier : chaque prise prolonge la
		// notification des précédentes plutôt que d'en ajouter une à la cloche.
		await notifyRecordings({
			groupId,
			actor: { id: userId, display_name: user },
			sessionId: created.session_id,
			recordingIds: [created.id]
		})

		return json(
			{ ...created, file_path: filePath, trim_start_s: cut?.startS ?? null, trim_end_s: cut?.endS ?? null },
			{ status: 201 }
		)
	} catch (err: unknown) {
		unlink(rawTmpPath).catch(() => {})
		unlink(mp3TmpPath).catch(() => {})
		discardCutParts(mp3TmpPath).catch(() => {})

		const code = (err as { code?: string }).code
		if (code === 'invalid_trim') return json({ error: 'La coupe ne contient pas de son.' }, { status: 400 })
		if (code === 'song_not_found') return json({ error: 'Morceau introuvable.' }, { status: 404 })
		if (code === 'session_not_found') return json({ error: 'Session introuvable.' }, { status: 404 })

		console.error('[upload]', err)
		return json({ error: "Erreur lors de l'upload." }, { status: 500 })
	}
}
