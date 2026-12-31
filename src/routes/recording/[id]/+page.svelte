<script lang="ts">
	import { scrollBehavior } from '$lib/motion'
	import TakeChoice from '$lib/components/TakeChoice.svelte'
	import TakeLabel from '$lib/components/TakeLabel.svelte'
	import TakeTempoDialog from '$lib/components/TakeTempoDialog.svelte'
	import SheetText from '$lib/components/SheetText.svelte'
	import TakeChords from '$lib/components/TakeChords.svelte'
	import TakeGrid from '$lib/components/TakeGrid.svelte'
	import TakeSheet from '$lib/components/TakeSheet.svelte'
	import TakeStems from '$lib/components/TakeStems.svelte'
	import { hasHeardChords, type HeardChord } from '$lib/chords'
	import { takeTempoLabel, type SongTempo, type TakeTempo } from '$lib/tempo'
	import type { PageData } from './$types'
	import { onMount, tick, untrack } from 'svelte'
	import { page } from '$app/state'
	import { afterNavigate, goto, invalidateAll } from '$app/navigation'
	import { audioUrl, player } from '$lib/player.svelte'
	import { formatDateTime } from '$lib/date'
	import AudioPlayer from '$lib/components/AudioPlayer.svelte'
	import { initialsOf } from '$lib/components/Avatar.svelte'
	import CommentsPanel from '$lib/components/CommentsPanel.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import SongTile from '$lib/components/SongTile.svelte'
	import { qualityClass } from '$lib/quality'
	import Menu from '$lib/components/Menu.svelte'
	import AddToPlaylistButton from '$lib/components/AddToPlaylistButton.svelte'
	import YouTubePlayer from '$lib/components/YouTubePlayer.svelte'
	import { youtubeWatchUrl, parseTimecode } from '$lib/youtube'
	import type { CommentWithReactions } from '$lib/types'
	import Icon from '$lib/components/Icon.svelte'
	import SongSelect from '$lib/components/SongSelect.svelte'
	import ShareLinkDialog from '$lib/components/ShareLinkDialog.svelte'
	import ShareMenu from '$lib/components/ShareMenu.svelte'
	import { canDeleteGroupContent, canRestoreTrimmedAudio, canSharePublicly } from '$lib/types'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import DeletionRequestDialog from '$lib/components/DeletionRequestDialog.svelte'
	import TrimRestore from '$lib/components/TrimRestore.svelte'
	import { isPlaceholderSongTitle, sortedWithSong, tintClass } from '$lib/songs'
	import type { EnhanceState } from '$lib/audio-enhance'
	import RecordingContextBar from '$lib/components/RecordingContextBar.svelte'
	import RecordingFollowUp from '$lib/components/RecordingFollowUp.svelte'
	import RecordingMiniBar from '$lib/components/RecordingMiniBar.svelte'
	import { DEFAULT_MINIBAR_PREFS, loadMiniBarPrefs, saveMiniBarPrefs, type MiniBarPrefs } from '$lib/recording-minibar'
	import { originPath, sessionContextLabel, sessionHref, shortSessionDate, type RecordingContext } from '$lib/recording-origin'

	let { data }: { data: PageData } = $props()

	type Recording = import('$lib/completeness').TakeInfo & SongTempo & {
		tempo_analysis: TakeTempo | null
		/** `null` tant que la prise n'a pas été analysée. */
		heard_chords: HeardChord[] | null
		id: number; take: number; status: string | null; notes: string | null
		duration_s: number | null; uploaded_by: string; session_id: number; song_id: number
		file_path: string | null; source_file_name: string | null; enhanced_at: string | null
		trim_start_s: number | null; trim_end_s: number | null; uploaded_by_user_id: number | null
		youtube_video_id: string | null; youtube_title: string | null
		song_title: string; song_composer: string | null; song_key: string | null
		/** La feuille du morceau est en mesures : elle peut suivre cette prise. */
		measured_sheet: boolean
		/** Accords décidés, ou assez de prises : elle peut s'y mettre d'elle-même. */
		can_measure: boolean
		song_sheet: import('$lib/types').SheetContent | null; song_music_notes: string | null
		session_date: string; session_location: string | null; song_cover_version: number | null
	}
	type Comment = CommentWithReactions
	type MentionMember = { id: number; nickname: string; display_name: string }

	// $derived inscriptible : la note enregistrée s'affiche tout de suite, et `data`
	// reprend la main à la prochaine navigation.
	let recording = $derived(data.recording as unknown as Recording)
	// Une prise a une piste audio, une vidéo YouTube, ou les deux.
	// L'analyse des prises nouvellement créées peut finir après l'ouverture du lecteur.
	$effect(() => {
		const id = recording.id
		const awaitsMusic = !!recording.file_path && (!recording.tempo_analysis || !recording.heard_chords)
		if (recording.completeness_auto != null && !awaitsMusic) return
		let active = true
		const timer = setInterval(async () => {
			try {
				const response = await fetch(`/api/recordings/${id}`, { cache: 'no-store' })
				if (!response.ok) return
				const result = await response.json()
				if (!active || recording.id !== id) return
				if (result.completeness_auto !== recording.completeness_auto || (result.tempo_analysis && !recording.tempo_analysis)
					|| (result.heard_chords && !recording.heard_chords))
					recording = { ...recording, completeness_auto: result.completeness_auto, coverage_pct: result.coverage_pct,
						tempo_analysis: result.tempo_analysis, heard_chords: result.heard_chords }
			} catch { /* La lecture continue même hors ligne. */ }
		}, 10_000)
		return () => { active = false; clearInterval(timer) }
	})
	let tempoOpen = $state(false)
	const tempoLabel = $derived(takeTempoLabel(recording.tempo_analysis))
	let savingLabel = $state(false)
	let labelError = $state('')
	// Une complétude choisie se lit dans son étiquette : le sélecteur ne reste en vue que tant
	// que personne n'a tranché. Ensuite, le menu ⋮ le rouvre.
	let editingLabel = $state(false)
	let labelChoice = $state<HTMLElement | null>(null)
	const showLabelChoice = $derived(!recording.completeness_manual || editingLabel)

	async function startEditLabel() {
		editingLabel = true
		await tick()
		labelChoice?.querySelector('select')?.focus()
	}

	async function saveLabel(value: string) {
		const id = recording.id
		savingLabel = true
		labelError = ''
		try {
			const res = await fetch(`/api/recordings/${id}`, {
				method: 'PATCH', headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ completeness_manual: value || null })
			})
			if (!res.ok) throw new Error()
			const updated = await res.json()
			if (recording.id === id) {
				recording = { ...recording, completeness_manual: updated.completeness_manual,
					completeness_auto: updated.completeness_auto, coverage_pct: updated.coverage_pct }
				editingLabel = false
			}
		} catch {
			labelError = 'Étiquette non enregistrée.'
		} finally {
			savingLabel = false
		}
	}
	const hasAudio = $derived(!!recording.file_path)
	// Avec les deux, l'audio s'affiche d'abord : c'est lui que jouent la barre du bas et les
	// playlists. $derived inscriptible : l'onglet revient à l'audio en changeant de prise.
	let view = $derived<'audio' | 'video'>(recording.file_path ? 'audio' : 'video')
	const showVideo = $derived(!!recording.youtube_video_id && view === 'video')
	let comments = $derived(data.comments as unknown as Comment[])
	const groupMembers = $derived(data.groupMembers as unknown as MentionMember[])

	type PlayerState = {
		currentTime: number
		duration: number
		isPlaying: boolean
		ready: boolean
	}

	let playerState = $state<PlayerState>({
		currentTime: 0,
		duration: 0,
		isPlaying: false,
		ready: false
	})
	let seekToken = $state(0)
	let seekRequest = $state<{ seconds: number; token: number } | null>(null)
	let highlightToken = $state(0)
	let highlightRequest = $state<{ id: number; token: number } | null>(null)

	function formatTime(s: number) {
		if (!isFinite(s)) return '0:00'
		const m = Math.floor(s / 60)
		const sec = Math.floor(s % 60)
		return `${m}:${String(sec).padStart(2, '0')}`
	}

	function seekTo(seconds: number) {
		seekToken += 1
		seekRequest = { seconds, token: seekToken }
	}

	const context = $derived(data.context as RecordingContext)

	// Revenir à la page d'origine par l'historique quand on en vient : elle retrouve sa
	// position de défilement, au lieu de repartir du haut d'une session de vingt prises.
	// Après « suivant », la page précédente est une autre prise : le lien sert alors tel quel.
	let cameFromOrigin = $state(false)
	afterNavigate(({ from }) => {
		cameFromOrigin = !!from && from.url.pathname === originPath(context)
	})

	function backToOrigin(event: MouseEvent) {
		if (!cameFromOrigin || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		history.back()
	}

	const playerTrack = $derived({
		id: recording.id,
		src: audioUrl(recording.id),
		peaks: data.peaks as number[],
		duration: (recording.duration_s ?? (data as { peaksDuration?: number | null }).peaksDuration) ?? undefined
	})
	const sharedTrackMatches = $derived(player.isRecording(recording.id))
	/** « Corriger » reprend là où l'on en est, même si le lecteur partagé porte une autre prise. */
	const playFrom = $derived(Math.floor(playerState.currentTime))
	const playHref = $derived(`/songs/${recording.song_id}/jouer?prise=${recording.id}${playFrom ? `&t=${playFrom}` : ''}`)

	function sharedRecordingTrack(r: Recording) {
		return {
			recordingId: r.id,
			songId: r.song_id,
			songTitle: r.song_title,
			take: r.take,
			sessionDate: String(r.session_date),
			durationS: r.duration_s,
			coverVersion: r.song_cover_version
		}
	}

	// Une navigation vers un commentaire ne remplace jamais la prise déjà chargée. Si le
	// lecteur est libre, cette page peut l'initialiser sans lancer la lecture.
	$effect(() => {
		const r = recording
		if (!r.file_path) return
		untrack(() => {
			if (!player.track) player.load(sharedRecordingTrack(r))
		})
	})

	// La waveform ne masque la barre du bas que lorsqu'elle pilote la même prise.
	$effect(() => {
		if (!hasAudio || !sharedTrackMatches) return
		player.attachView()
		return () => player.detachView()
	})

	function playThisRecording(at: number) {
		player.load(sharedRecordingTrack(recording), true)
		if (at > 0) player.seek(at)
	}

	/** « Écouter » d'ici : y aller et lancer la lecture, là où `seekTo` ne fait que déplacer. */
	function listenFrom(at: number) {
		if (!sharedTrackMatches) return playThisRecording(at)
		player.seek(at)
		player.play()
	}

	// Un seul lecteur actif à l'écran. Revenir à l'audio n'a rien à arrêter : le lecteur
	// vidéo est retiré de la page, et détruit avec lui.
	function selectView(next: 'audio' | 'video') {
		if (next === 'video' && sharedTrackMatches) player.pause()
		view = next
	}

	// Note de la prise : les vues session et morceau l'affichent, mais renvoient ici
	// pour l'écrire — on écrit sur une prise là où on l'écoute, comme un commentaire.
	// `#notes` ouvre directement la saisie.
	let notesDraft = $state<string | null>(null)
	let notesSaving = $state(false)
	let notesError = $state<string | null>(null)
	let notesField = $state<HTMLTextAreaElement | null>(null)
	let notesBlock = $state<HTMLElement | null>(null)

	async function startEditNotes() {
		notesDraft = recording.notes ?? ''
		notesError = null
		await tick()
		notesField?.focus()
	}

	function cancelEditNotes() {
		notesDraft = null
		notesError = null
	}

	async function saveNotes() {
		const value = (notesDraft ?? '').trim()
		notesSaving = true
		notesError = null
		try {
			const res = await fetch(`/api/recordings/${recording.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ notes: value || null })
			})
			const json = await res.json()
			if (!res.ok) { notesError = json.error ?? 'Erreur.'; return }
			recording = { ...recording, notes: json.notes }
			notesDraft = null
		} catch {
			notesError = 'Erreur réseau.'
		} finally {
			notesSaving = false
		}
	}

	// --- Morceau de la prise ---
	//
	// Classée à la hâte, une prise tombe sous un morceau « À nommer — … », ou sous le
	// mauvais morceau. C'est ici qu'on s'en aperçoit, en l'écoutant : le corriger se
	// fait donc ici aussi, sans détour par /songs.
	let songs = $derived(data.songs as { id: number; title: string }[])
	const placeholderSong = $derived(isPlaceholderSongTitle(recording.song_title))

	let renameDraft = $state('')
	let renaming = $state(false)
	let renameError = $state<string | null>(null)
	// Le titre saisi est déjà celui d'un autre morceau : on propose d'y rattacher la prise.
	let renameClash = $state<{ id: number; title: string } | null>(null)

	let moveOpen = $state(false)
	let moveTarget = $state('')
	let moving = $state(false)
	let moveError = $state<string | null>(null)

	async function renameSong(e: SubmitEvent) {
		e.preventDefault()
		const title = renameDraft.trim()
		if (!title || renaming) return
		renameError = null
		renameClash = null
		const clash = songs.find(
			(s) => s.id !== recording.song_id && s.title.toLocaleLowerCase('fr') === title.toLocaleLowerCase('fr')
		)
		if (clash) { renameClash = clash; return }
		renaming = true
		try {
			const res = await fetch(`/api/songs/${recording.song_id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ title })
			})
			const json = await res.json()
			if (!res.ok) { renameError = json.error ?? 'Erreur.'; return }
			renameDraft = ''
			await invalidateAll()
		} catch {
			renameError = 'Erreur réseau.'
		} finally {
			renaming = false
		}
	}

	async function moveTo(songId: string) {
		if (!songId || moving) return
		moving = true
		moveError = null
		try {
			const res = await fetch(`/api/recordings/${recording.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ song_id: Number(songId) })
			})
			const json = await res.json()
			if (!res.ok) { moveError = json.error ?? 'Erreur.'; return }
			moveOpen = false
			moveTarget = ''
			renameClash = null
			// Numéro de prise, prises voisines, fil d'Ariane : tout dépend du morceau.
			await invalidateAll()
		} catch {
			moveError = 'Erreur réseau.'
		} finally {
			moving = false
		}
	}

	// --- Menu ⋮ de l'en-tête ---
	//
	// Ce qui se fait rarement sur une prise, ou ce qui ne tient pas au téléphone : l'en-tête
	// ne garde en vue que le partage (et la playlist, quand la place le permet). Sa
	// composition ne dépend pas de la largeur, sauf la playlist, qui a son bouton à côté.
	let actionsOpen = $state(false)
	let playlistOpen = $state(false)

	function actionFromMenu(action: () => void) {
		actionsOpen = false
		action()
	}

	// --- Feuille, grille et accords ---
	//
	// Dépliés sous le lecteur, hors de sa partie collée : ils se lisent en écoutant, mais
	// ne doivent pas suivre le défilement à sa place. Repliés par défaut, comme avant.
	let sheetOpen = $state(false)
	let chordsOpen = $state(false)
	const hasSheet = $derived(!!recording.song_sheet || !!recording.song_music_notes?.trim())
	// Repérés dans la piste audio : sur la vidéo, leurs instants ne tomberaient pas juste.
	const heardChords = $derived(!showVideo && hasHeardChords(recording.heard_chords) ? recording.heard_chords : null)
	// La grille se cale sur la piste audio, comme eux.
	const canGrid = $derived(hasAudio && !showVideo)
	const hasChords = $derived(!!heardChords || canGrid)
	let gridShown = $state(false)
	let gridOpened = $state(false)
	$effect(() => { if (chordsOpen) gridOpened = true })
	const showStrip = $derived(!!heardChords && !(canGrid && gridShown))

	// Pistes séparées : voix, batterie, basse, autres instruments.
	let stemsOpen = $state(false)
	let stemsOpened = $state(false)
	let stemsChanged = $state(false)
	/** Monte quand la grille est à relire : pistes séparées ou effacées ici, analyse demandée depuis la feuille. */
	let gridStale = $state(0)
	/** Monte quand la grille a changé : la feuille se recale dessus. */
	let gridAt = $state(0)
	/** La feuille suit la piste audio, pas la vidéo, dont le temps n'est pas le même. */
	const sheetFollows = $derived(recording.measured_sheet && canGrid)
	$effect(() => { if (stemsOpen) stemsOpened = true })

	// --- Amélioration du son ---
	//
	// Proposée là où l'on arrive juste après un envoi ou un enregistrement. La mesure
	// coûte quelques secondes à la première visite (gardée ensuite) : elle se charge
	// après la page, sans la retenir, et rien ne s'affiche tant qu'elle n'a rien à dire.
	let enhance = $state<EnhanceState | null>(null)
	let enhanceFailed = $state(false)
	let enhanceOpen = $state(false)
	// La fenêtre, son mode expert et ses graphiques pèsent la moitié du code de la page, pour
	// un geste rare : ils ne se téléchargent qu'à la première ouverture.
	let EnhanceDialog = $state<typeof import('$lib/components/AudioEnhanceDialog.svelte').default | null>(null)
	let enhanceLoadFailed = $state(false)
	async function openEnhance() {
		enhanceLoadFailed = false
		try {
			EnhanceDialog ??= (await import('$lib/components/AudioEnhanceDialog.svelte')).default
			enhanceOpen = true
		} catch {
			// Réseau coupé, ou version remplacée entre-temps : le bandeau de mise à jour le dira.
			enhanceLoadFailed = true
		}
	}
	// Remonte le lecteur quand le fichier de la prise change : nouvelle forme d'onde.
	let audioGeneration = $state(0)
	const firstEnhanceIssue = $derived(enhance?.diagnosis?.issues.find((issue) => issue.fixable) ?? null)
	// Que la prise soit améliorée, la page le sait dès son chargement : seule la fenêtre,
	// ou un retour à l'original, en dit plus.
	const isEnhanced = $derived(enhance ? !!enhance.enhanced : !!recording.enhanced_at)

	// Suivi par l'id seul : `recording` est recréé à chaque `invalidateAll`, et refermer
	// la fenêtre juste après « Garder la version améliorée » ne doit pas en découler.
	const recordingId = $derived(recording.id)
	let measureGeneration = $state(0)
	$effect(() => {
		const id = recordingId
		const audio = hasAudio
		void measureGeneration
		enhance = null
		enhanceFailed = false
		enhanceOpen = false
		// La mesure décode tout le fichier la première fois. Une prise déjà améliorée n'a
		// rien à suggérer : c'est la fenêtre « Comparer » qui la demandera, si on l'ouvre.
		if (!audio || untrack(() => recording.enhanced_at)) return
		const controller = new AbortController()
		fetch(`/api/recordings/${id}/enhance`, { signal: controller.signal })
			.then((res) => (res.ok ? (res.json() as Promise<EnhanceState>) : null))
			.then((state) => {
				if (state) enhance = state
				else enhanceFailed = true
			})
			.catch((err: unknown) => {
				if ((err as { name?: string }).name !== 'AbortError') enhanceFailed = true
			})
		return () => controller.abort()
	})

	async function onEnhanceChange(state: EnhanceState) {
		enhance = state
		player.reload(recording.id)
		// La forme d'onde vient du chargement de la page, recalculée sur le nouveau fichier.
		await invalidateAll()
		audioGeneration += 1
	}

	// Ce que dit la ligne du son, sous le lecteur. Rien tant que la mesure se charge :
	// elle n'a encore rien à proposer.
	const soundLine = $derived.by<'enhanced' | 'suggest' | 'offer' | 'failed' | null>(() => {
		if (!hasAudio) return null
		if (isEnhanced) return 'enhanced'
		if (enhanceFailed) return 'failed'
		if (!enhance) return null
		if (enhance.diagnosis?.recommended && firstEnhanceIssue) return 'suggest'
		if (enhance.diagnosis?.enhanceable) return 'offer'
		return enhance.analysis ? null : 'failed'
	})

	// Le recadrage défait, ce n'est plus le même son : mesure, forme d'onde et repères changent.
	const showTrim = $derived(
		hasAudio && recording.trim_start_s !== null && canRestoreTrimmedAudio(data.user, data.user?.current_group_id, recording.uploaded_by_user_id)
	)
	async function onTrimRestored() {
		player.reload(recording.id, recording.trim_start_s ?? 0)
		await invalidateAll()
		audioGeneration += 1
		measureGeneration += 1
	}

	// --- Liens entrants et lien à partager ---
	//
	// Ce qu'on partage d'une prise, c'est presque toujours un passage (« écoute à 1:23 »)
	// ou un commentaire précis. Les deux s'adressent donc dans l'URL : `?t=` pour la
	// position, `#comment-<id>` pour le commentaire. La mécanique existait déjà à
	// l'intérieur de la page — marqueurs de la waveform, mise en évidence — il ne lui
	// manquait que d'être atteignable de l'extérieur.
	onMount(() => {
		const t = parseTimecode(page.url.searchParams.get('t'))
		// Le lecteur n'est pas encore prêt : il rejoue la demande dès qu'il l'est.
		if (t !== null) seekTo(t)

		if (location.hash === '#analyse' && canGrid) {
			chordsOpen = true
			void tick().then(() => document.getElementById('song-grid')?.scrollIntoView({ block: 'center' }))
		}
		if (location.hash !== '#notes') return
		notesBlock?.scrollIntoView({ block: 'center' })
		startEditNotes()
	})

	// À chaque navigation, pas seulement au montage : une notification de commentaire
	// cliquée sur la prise déjà ouverte y revient avec une autre ancre.
	afterNavigate(() => {
		const targeted = location.hash.match(/^#comment-(\d+)$/)
		if (!targeted) return
		highlightToken += 1
		highlightRequest = { id: Number(targeted[1]), token: highlightToken }
	})

	// Copier le lien plutôt que d'aller le chercher dans la barre d'adresse : sur
	// téléphone, c'est la manœuvre qui décourage de partager. Le repère suit le
	// lecteur : partager depuis 1:23 partage 1:23.
	const shareTime = $derived(
		playerState.currentTime > 1 ? Math.floor(playerState.currentTime) : null
	)

	// Lien d'écoute public : tout membre peut faire entendre une prise hors du groupe.
	// Le compteur reste visible de tous — une prise écoutable au dehors ne doit pas
	// l'être à l'insu des autres membres.
	let shareOpen = $state(false)
	let shareCount = $derived(data.shareCount as number)
	const canShare = $derived(
		hasAudio && !!data.user?.current_group_id && canSharePublicly(data.user, { groupId: data.user.current_group_id })
	)

	// Le lecteur reste à portée pendant qu'on lit les commentaires : la forme d'onde et ses
	// repères sont l'index de la discussion. Mais la carte entière, collée, prenait jusqu'à
	// 45 % de la fenêtre : une fois qu'elle a quitté l'écran, c'est une barre de 56 px qui
	// se colle à sa place, sous la barre du haut et les bandeaux.
	let playerCard = $state<HTMLElement | null>(null)
	let miniDock = $state<HTMLElement | null>(null)
	let showMini = $state(false)

	// Collée en haut, elle peut cacher ce qu'on lit dessous : chacun la place en bas, ou la
	// replie en pastille. Lu après le rendu serveur, qui ne connaît pas ce navigateur.
	let miniPrefs = $state<MiniBarPrefs>({ ...DEFAULT_MINIBAR_PREFS })
	onMount(() => { miniPrefs = loadMiniBarPrefs() })

	function setMiniPrefs(next: Partial<MiniBarPrefs>) {
		miniPrefs = { ...miniPrefs, ...next }
		saveMiniBarPrefs(miniPrefs)
	}

	function updateMini() {
		if (!playerCard || !miniDock) return
		const card = playerCard.getBoundingClientRect()
		const top = parseFloat(getComputedStyle(miniDock).top) || 0
		// Moins de 40 % de la carte encore visible : la forme d'onde est passée sous la barre.
		showMini = card.bottom - top < card.height * 0.4
	}

	$effect(() => {
		if (!playerCard || !miniDock) return
		let frame = 0
		const schedule = () => {
			if (frame) return
			frame = requestAnimationFrame(() => {
				frame = 0
				updateMini()
			})
		}
		updateMini()
		window.addEventListener('scroll', schedule, { passive: true })
		window.addEventListener('resize', schedule)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener('scroll', schedule)
			window.removeEventListener('resize', schedule)
		}
	})

	let videoToggleToken = $state(0)
	let videoToggleRequest = $state<{ token: number } | null>(null)

	function toggleFromMini() {
		if (showVideo) {
			videoToggleToken += 1
			videoToggleRequest = { token: videoToggleToken }
		} else if (sharedTrackMatches) {
			player.toggle()
		} else {
			// Pas encore dans la barre du bas : comme le ▶ de la carte, la prise y passe.
			playThisRecording(playerState.currentTime)
		}
	}

	function selectMarker(markerId: number | string) {
		highlightToken += 1
		highlightRequest = { id: Number(markerId), token: highlightToken }
	}

	function expandPlayer() {
		const top = parseFloat(getComputedStyle(miniDock ?? document.body).top) || 0
		const y = (playerCard?.getBoundingClientRect().top ?? 0) + window.scrollY - top - 12
		window.scrollTo({ top: Math.max(0, y), behavior: scrollBehavior() })
	}

	// --- Suppression ---
	//
	// Réservée au déposant et aux admins du groupe ; les autres la demandent, et la
	// demande leur arrive en notification, qui mène ici (`#supprimer`). En bas de page,
	// après les commentaires : rien de destructeur à portée du lecteur.
	type ReceivedDeletionRequest = { actor_name: string; reason: string | null; created_at: string }
	const canDelete = $derived(
		canDeleteGroupContent(data.user, data.user?.current_group_id, recording.uploaded_by_user_id)
	)
	const deletionRequests = $derived(data.deletionRequests as ReceivedDeletionRequest[])
	let deletionRequestedAt = $derived(data.deletionRequestedAt as string | null)
	let deleteConfirmOpen = $state(false)
	let deletingRecording = $state(false)
	let deleteError = $state<string | null>(null)
	let requestOpen = $state(false)
	let requestSent = $state(false)

	// Ce qui cesse de marcher hors du groupe se dit : qui a reçu le lien ne sera pas prévenu.
	const deleteMessage = $derived(
		`La prise ${recording.take} de « ${recording.song_title} » sera supprimée avec son fichier audio, ses commentaires et sa place dans les playlists.` +
			(shareCount > 1
				? ` Les ${shareCount} liens d'écoute publics cesseront de fonctionner.`
				: shareCount === 1
					? " Le lien d'écoute public cessera de fonctionner."
					: '') +
			' Les autres prises du morceau gardent leur numéro. Cette action est irréversible.'
	)

	async function deleteThisRecording() {
		deletingRecording = true
		deleteError = null
		try {
			const res = await fetch(`/api/recordings/${recording.id}`, { method: 'DELETE' })
			const body = await res.json()
			if (!res.ok) {
				deleteError = body.error ?? 'Erreur.'
				deleteConfirmOpen = false
				return
			}
			// Le fichier n'existe plus : la barre du bas ne doit pas continuer à le réclamer.
			if (player.isRecording(recording.id)) player.close()
			deleteConfirmOpen = false
			await goto(`/sessions/${recording.session_id}`, { replaceState: true })
		} catch {
			deleteError = 'Erreur réseau.'
			deleteConfirmOpen = false
		} finally {
			deletingRecording = false
		}
	}

	// Repère du commentaire en cours d'écriture, montré sur le lecteur avant l'envoi.
	let draftAnchor = $state<number | null>(null)

	const commentMarkers = $derived([
		...comments
			.filter((comment) => comment.timestamp_s !== null && comment.timestamp_s !== undefined)
			.map((comment) => ({
				id: comment.id,
				time: comment.timestamp_s as number,
				initial: initialsOf(comment.author).slice(0, 1),
				label: `${formatTime(comment.timestamp_s as number)} — ${comment.author}`
			})),
		...(draftAnchor !== null
			? [{ id: 'draft', time: draftAnchor, label: `Ton commentaire, à ${formatTime(draftAnchor)}`, draft: true }]
			: [])
	])
</script>

<svelte:head>
	<title>{recording.song_title} — Prise {recording.take}</title>
</svelte:head>

<!-- Un commentaire visé ne doit pas finir sous la barre réduite du lecteur (56 px), quand
     elle est en haut. -->
<main class="page page-wide" style="--comment-scroll-margin: {miniPrefs.position === 'top' ? 80 : 16}px">
	<!-- Le fil d'Ariane ne menait qu'à la session ; on arrive aussi par le morceau. -->
	<RecordingContextBar {context} onBack={backToOrigin} />

	<!-- En-tête : une ligne de métadonnées, le reste dans le menu ⋮. Ce qui passe avant
	     le lecteur repousse d'autant les commentaires. -->
	<div class="header-wrap">
		<div class="header" class:has-cover={recording.song_cover_version !== null}>
			<div class="backdrop" aria-hidden="true">
				{#if recording.song_cover_version !== null}
					<SongTile song={{ id: recording.song_id, title: recording.song_title, cover_version: recording.song_cover_version }} />
				{:else}
					<div class="wash {tintClass(recording.song_id)}"></div>
				{/if}
			</div>
			<a href="/songs/{recording.song_id}" class="header-cover" tabindex="-1" aria-hidden="true">
				<SongCover songId={recording.song_id} title={recording.song_title} coverVersion={recording.song_cover_version} />
			</a>
			<div class="header-main">
				<h1>
					<a href="/songs/{recording.song_id}" class="song-link">{recording.song_title}</a>
					<span class="take-chip">Prise {recording.take}</span>
					<TakeLabel take={recording} />
					{#if recording.song_key}<span class="key">{recording.song_key}</span>{/if}
					{#if tempoLabel}<button type="button" class="key tempo-key" title="Tempo mesuré sur cette prise" onclick={() => (tempoOpen = true)}>{tempoLabel}</button>{/if}
					{#if recording.status}<span class="badge badge-quality-{qualityClass(recording.status)}" title="Qualité : se règle sur la page de la session">{recording.status}</span>{/if}
				</h1>
				{#if showLabelChoice}
					<!-- Rouvert par le menu et laissé tel quel, il se referme en perdant le focus. -->
					<div bind:this={labelChoice} onfocusout={() => { if (!savingLabel) editingLabel = false }}>
						<TakeChoice bind:value={() => recording.completeness_manual ?? '', (value) => void saveLabel(value)}
							auto={recording.completeness_auto} coverage={recording.coverage_pct} disabled={savingLabel} />
					</div>
				{/if}
				{#if labelError}<span role="alert">{labelError}</span>{/if}
				<div class="meta">
					<span class="meta-text">
						<a href={sessionHref(context)} class="session-link" title={sessionContextLabel(context.session)}>{shortSessionDate(String(recording.session_date))}</a>{#if recording.session_location}<span class="meta-wide">{` · ${recording.session_location}`}</span>{/if}{` · ${recording.uploaded_by}`}
					</span>
					{#if data.listenerCount > 0}
						{@const listeners = `Écoutée par ${data.listenerCount} membre${data.listenerCount > 1 ? 's' : ''}`}
						<span class="meta-item" role="img" aria-label={listeners} title={listeners}>
							<Icon name="headphones" size="0.85rem" />{data.listenerCount}
						</span>
					{/if}
					{#if hasAudio}
						<!-- `file_path` ("{id}.mp3") ne sert de repli que pour les prises d'avant la
						     migration 023, déposées quand le nom d'origine n'était pas conservé. -->
						<span class="meta-item meta-file meta-wide" class:fallback={!recording.source_file_name} title={recording.source_file_name ?? recording.file_path}>
							<Icon name="waveform" size="0.85rem" /><span class="meta-ellipsis">{recording.source_file_name ?? recording.file_path}</span>
						</span>
					{:else if recording.youtube_video_id}
						<a class="meta-item meta-file" href={youtubeWatchUrl(recording.youtube_video_id)} target="_blank" rel="noopener noreferrer">
							<Icon name="video" size="0.85rem" /><span class="meta-ellipsis">{recording.youtube_title ?? 'Vidéo YouTube'}</span>
						</a>
					{/if}
				</div>

				<!-- Note de la prise : c'est ici qu'elle s'écrit, les listes ne font que la lire. -->
				<div class="take-notes" id="notes" bind:this={notesBlock}>
					{#if notesDraft !== null}
						<textarea
							class="notes-field"
							rows="2"
							placeholder="Note sur cette prise…"
							bind:value={notesDraft}
							bind:this={notesField}
							disabled={notesSaving}
							onkeydown={(e) => {
								if (e.key === 'Escape') cancelEditNotes()
								else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveNotes()
							}}
						></textarea>
						<div class="notes-actions">
							<button class="btn btn-primary btn-sm" onclick={saveNotes} disabled={notesSaving}>
								{notesSaving ? 'Sauvegarde…' : 'Valider'}
							</button>
							<button class="btn btn-ghost btn-sm" onclick={cancelEditNotes} disabled={notesSaving}>Annuler</button>
							<span class="notes-hint">Ctrl/⌘+Entrée pour valider</span>
						</div>
					{:else if recording.notes}
						<button class="notes-display" onclick={startEditNotes} title="Cliquer pour modifier">
							<Icon name="pencil" size="0.85rem" /> {recording.notes}
						</button>
					{:else}
						<button class="notes-add" onclick={startEditNotes}>
							<Icon name="pencil" size="0.8rem" /> Ajouter une note
						</button>
					{/if}
					{#if notesError}<p class="notes-error">{notesError}</p>{/if}
				</div>
			</div>
			<div class="header-actions">
				<ShareMenu
					class="share-menu-slot"
					recordingId={recording.id}
					time={shareTime}
					downloadUrl={hasAudio ? `/audio/${recording.id}.mp3?download` : null}
					canSharePublic={canShare}
					{shareCount}
					label="Partager"
					buttonClass="btn btn-secondary btn-sm btn-collapse"
					onOpenPublic={() => (shareOpen = true)}
				/>
				{#if hasAudio}
					<!-- Une seule instance : c'est elle qui porte la modale, que l'entrée du menu ouvre. -->
					<AddToPlaylistButton
						recordingId={recording.id}
						{hasAudio}
						bind:open={playlistOpen}
						label="Playlist"
						buttonClass="btn btn-secondary btn-sm btn-collapse header-wide-only"
					/>
				{/if}
				<Menu bind:open={actionsOpen}>
					{#snippet trigger(menu)}
						<button
							{...menu}
							class="btn btn-secondary btn-sm btn-icon btn-collapse"
							title="Autres actions"
							aria-label="Autres actions sur la prise"
						>
							<Icon name="more" />
						</button>
					{/snippet}
					{#if hasAudio}
						<button class="menu-item header-narrow-only" role="menuitem" onclick={() => actionFromMenu(() => (playlistOpen = true))}>
							<Icon name="playlist-add" /> Ajouter à une playlist
						</button>
					{/if}
					<button class="menu-item" role="menuitem" onclick={() => actionFromMenu(startEditNotes)}>
						<Icon name="pencil" /> {recording.notes ? 'Modifier la note' : 'Ajouter une note'}
					</button>
					<button class="menu-item" role="menuitem" onclick={() => actionFromMenu(startEditLabel)}>
						<Icon name="check" /> Modifier la complétude
					</button>
					{#if hasAudio}
						<button class="menu-item" role="menuitem" onclick={() => actionFromMenu(() => (tempoOpen = true))}>
							<Icon name="waveform" /> Tempo de la prise
						</button>
					{/if}
					<button class="menu-item" role="menuitem" onclick={() => actionFromMenu(() => (moveOpen = true))}>
						<Icon name="music" /> Changer de morceau
					</button>
					{#if recording.youtube_video_id}
						<a class="menu-item" role="menuitem" href={youtubeWatchUrl(recording.youtube_video_id)} target="_blank" rel="noopener noreferrer">
							<Icon name="external" /> Voir sur YouTube
						</a>
					{/if}
				</Menu>
			</div>
		</div>
	</div>

	<!-- Lecteur -->
	<div class="player-card" bind:this={playerCard}>
		{#if hasAudio && recording.youtube_video_id}
			<div class="view-tabs" role="tablist" aria-label="Lecteur">
				<button role="tab" class="view-tab" class:active={view === 'audio'} aria-selected={view === 'audio'} onclick={() => selectView('audio')}><Icon name="waveform" size="0.9rem" /> Audio</button>
				<button role="tab" class="view-tab" class:active={view === 'video'} aria-selected={view === 'video'} onclick={() => selectView('video')}><Icon name="video" size="0.9rem" /> Vidéo</button>
			</div>
		{/if}
		{#if showVideo && recording.youtube_video_id}
			{#key recording.id}
				<YouTubePlayer
					videoId={recording.youtube_video_id}
					knownDuration={recording.duration_s}
					markers={commentMarkers}
					seekRequest={seekRequest}
					toggleRequest={videoToggleRequest}
					onStateChange={(state) => {
						playerState = state
					}}
					onMarkerSelect={selectMarker}
				/>
			{/key}
		{:else}
			{#key `${sharedTrackMatches}-${audioGeneration}`}
				<AudioPlayer
					track={playerTrack}
					media={sharedTrackMatches ? player.media : null}
					markers={commentMarkers}
					seekRequest={seekRequest}
					onPlayRequest={sharedTrackMatches ? null : playThisRecording}
					onStateChange={(state) => {
						playerState = state
					}}
					onMarkerSelect={selectMarker}
				/>
			{/key}
		{/if}

		<!-- Ce qui touche au son de la prise, et de quoi jouer avec : dans la carte du
		     lecteur, sur une ligne, plutôt qu'en lignes séparées entre lui et l'en-tête. -->
		{#if showTrim || soundLine || hasSheet || hasChords}
			<div class="player-strip" class:suggest={soundLine === 'suggest'}>
				{#if showTrim && recording.trim_start_s !== null && recording.trim_end_s !== null}
					<div class="strip-trim">
						<TrimRestore
							endpoint={`/api/recordings/${recording.id}/trim`}
							startS={recording.trim_start_s}
							endS={recording.trim_end_s}
							blocked={isEnhanced ? "Pour le rétablir, reviens d'abord à l'original du son amélioré." : null}
							onrestored={onTrimRestored}
						/>
					</div>
				{/if}
				{#if soundLine}
					<p class="strip-sound">
						<Icon name="sliders" size="0.85rem" />
						{#if soundLine === 'enhanced'}
							<span>Son amélioré ·</span>{' '}
							<button class="btn-link" onclick={openEnhance}>Comparer avec l'original</button>
						{:else if soundLine === 'suggest' && firstEnhanceIssue}
							<span>{firstEnhanceIssue.label}.</span>{' '}
							<button class="btn-link" onclick={openEnhance}>Améliorer le son</button>
						{:else if soundLine === 'offer'}
							<button class="btn-link btn-link-muted" onclick={openEnhance}>Améliorer le son</button>
						{:else}
							<span>Le serveur n’a pas pu analyser cette prise. L’amélioration du son est indisponible.</span>
						{/if}
					</p>
				{/if}
				{#if hasSheet || hasChords}
					<span class="strip-toggles">
						{#if hasSheet}
							<button class="strip-toggle" class:active={sheetOpen} aria-expanded={sheetOpen} aria-controls="song-sheet" onclick={() => (sheetOpen = !sheetOpen)}>
								<Icon name="sheet" size="0.8rem" /> {recording.song_sheet ? 'Feuille' : 'Notes de jeu'}
							</button>
						{/if}
						{#if canGrid}
							<button class="strip-toggle" class:active={stemsOpen || stemsChanged} aria-expanded={stemsOpen} aria-controls="take-stems" onclick={() => (stemsOpen = !stemsOpen)}>
								<Icon name="sliders" size="0.8rem" /> Pistes{#if stemsChanged && !stemsOpen}{' '}· réglées{/if}
							</button>
						{/if}
						{#if hasChords}
							<button class="strip-toggle" class:active={chordsOpen} aria-expanded={chordsOpen} aria-controls="song-grid song-chords" onclick={() => (chordsOpen = !chordsOpen)}>
								<Icon name="music" size="0.8rem" /> {canGrid ? 'Analyse de la prise' : 'Accords'}
							</button>
						{/if}
					</span>
				{/if}
			</div>
		{/if}
	</div>

	<!-- Morceau provisoire ou mal choisi : se corrige là où on écoute la prise. -->
	{#if placeholderSong}
		<div class="song-fix">
			<p class="song-fix-title"><Icon name="pencil" size="0.85rem" /> Morceau à nommer</p>
			<form class="song-fix-row" onsubmit={renameSong}>
				<input
					class="form-input"
					type="text"
					bind:value={renameDraft}
					placeholder="Titre du morceau"
					aria-label="Titre du morceau"
					maxlength="200"
					disabled={renaming}
				/>
				<button type="submit" class="btn btn-primary btn-sm" disabled={renaming || !renameDraft.trim()}>
					{renaming ? 'Renommage…' : 'Renommer'}
				</button>
			</form>
			{#if renameClash}
				<p class="song-fix-hint">
					« {renameClash.title} » existe déjà.
					<button class="btn-link" onclick={() => moveTo(String(renameClash!.id))} disabled={moving}>
						Rattacher la prise à ce morceau
					</button>
				</p>
			{/if}
			{#if renameError}<p class="notes-error">{renameError}</p>{/if}
			{#if !moveOpen}
				<button class="btn-link" onclick={() => (moveOpen = true)}>
					C'est un morceau déjà au référentiel ?
				</button>
			{/if}
		</div>
	{/if}
	{#if moveOpen}
		<div class="song-fix">
			<SongSelect
				{songs}
				bind:value={moveTarget}
				oncreate={(song) => (songs = sortedWithSong(songs, song))}
				label="Rattacher la prise à"
				disabled={moving}
				focusOnMount
			/>
			<p class="song-fix-hint">Elle prendra le numéro de prise suivant de ce morceau.</p>
			<div class="song-fix-row">
				<button
					class="btn btn-primary btn-sm"
					onclick={() => moveTo(moveTarget)}
					disabled={moving || !moveTarget || Number(moveTarget) === recording.song_id}
				>
					{moving ? 'Déplacement…' : 'Déplacer la prise'}
				</button>
				<button class="btn btn-ghost btn-sm" onclick={() => { moveOpen = false; moveError = null }} disabled={moving}>
					Annuler
				</button>
			</div>
			{#if moveError}<p class="notes-error">{moveError}</p>{/if}
		</div>
	{/if}

	{#snippet miniBar()}
		<div class="mini-dock-bar" class:collapsed={miniPrefs.collapsed}>
			<RecordingMiniBar
				title="{recording.song_title} · Prise {recording.take}"
				currentTime={playerState.currentTime}
				duration={playerState.duration || (recording.duration_s ?? 0)}
				isPlaying={playerState.isPlaying}
				ready={playerState.ready}
				peaks={showVideo ? [] : (data.peaks as number[])}
				markers={commentMarkers}
				onToggle={toggleFromMini}
				onSeek={seekTo}
				onMarkerSelect={selectMarker}
				onExpand={expandPlayer}
				position={miniPrefs.position}
				collapsed={miniPrefs.collapsed}
				onMove={() => setMiniPrefs({ position: miniPrefs.position === 'top' ? 'bottom' : 'top' })}
				onCollapse={(collapsed) => setMiniPrefs({ collapsed })}
			/>
		</div>
	{/snippet}

	<!-- Hauteur nulle dans la page : la barre ne prend de place qu'une fois collée. Le
	     support du haut reste monté même barre en bas : c'est lui qui mesure le seuil. -->
	<div class="mini-dock" bind:this={miniDock}>
		{#if showMini && miniPrefs.position === 'top'}
			{@render miniBar()}
		{/if}
	</div>

	<!-- Dans l'ordre de leurs boutons : la feuille, les pistes, l'analyse. -->
	{#if sheetOpen && hasSheet}
		<div class="song-texts">
			<section class="song-text wide reveal" id="song-sheet" aria-label="Feuille de répétition du morceau">
				<div class="song-text-head">
					<h2>{recording.song_sheet ? 'Feuille de répétition' : 'Notes de jeu'} · <a href="/songs/{recording.song_id}#feuille">{recording.song_title}</a></h2>
					{#if sheetFollows}<a class="strip-toggle" href="{playHref}&corriger" title="Corriger un accord ou décaler des paroles, dans « Jouer », au même endroit"><Icon name="pencil" size="0.8rem" /> Corriger</a>{/if}
				</div>
				{#if sheetFollows && recording.song_sheet}
					{#key `${recording.id}-${recording.trim_start_s}`}
						<TakeSheet recordingId={recording.id} songId={recording.song_id} sheet={recording.song_sheet} notes={recording.song_music_notes}
							time={playerState.currentTime} {gridAt} onseek={seekTo} onanalysed={() => { gridAt += 1; gridStale += 1 }} />
					{/key}
				{:else}
					<div class="song-text-body">
						{#if canGrid && recording.song_sheet}
							<p class="sheet-hint">Cette feuille n’est pas écrite en mesures : elle ne suit pas la lecture.{#if recording.can_measure}{' '}<a href="/songs/{recording.song_id}/partition?modifier&grille">La mettre en mesures</a>{/if}</p>
						{/if}
						<SheetText songId={recording.song_id} sheet={recording.song_sheet} notes={recording.song_music_notes} />
					</div>
				{/if}
			</section>
		</div>
	{/if}

	<!-- Replié, le panneau garde ses réglages ; sur la vidéo, il n'a plus rien à jouer. -->
	{#if hasAudio && stemsOpened && !showVideo}
		<div class="song-grid" id="take-stems" hidden={!stemsOpen}>
			{#key `${recording.id}-${recording.trim_start_s}`}
				<TakeStems recordingId={recording.id} media={sharedTrackMatches ? player.media : null}
					onchanged={(changed) => (stemsChanged = changed)} onready={() => (gridStale += 1)} />
			{/key}
		</div>
	{/if}

	<!-- Ouverte une fois, la grille reste montée : replier le panneau ou passer à la vidéo ne doit
	     pas jeter un brouillon. -->
	{#if hasAudio && gridOpened}
		<div class="song-grid" id="song-grid" hidden={!chordsOpen || !canGrid}>
			{#key `${recording.id}-${recording.trim_start_s}`}
				<TakeGrid recordingId={recording.id} time={playerState.currentTime} refresh={gridStale} follows={sheetFollows} onchanged={() => (gridAt += 1)}
					playing={sharedTrackMatches && player.isPlaying}
					duration={playerState.duration || (recording.duration_s ?? 0)}
					bpm={recording.tempo_analysis && recording.tempo_analysis.kind !== 'unknown' ? recording.tempo_analysis.bpm : null}
					onseek={seekTo} onlisten={listenFrom} onpresent={(present) => (gridShown = present)} />
			{/key}
		</div>
	{/if}

	{#if chordsOpen && showStrip && heardChords}
		<div class="song-texts">
			<section class="song-text wide reveal" id="song-chords" aria-label="Accords entendus dans cette prise">
				<h2>Accords entendus dans cette prise <span class="text-hint">· repérés automatiquement, à vérifier à l'oreille</span></h2>
				{#key recording.id}
					<TakeChords chords={heardChords} time={playerState.currentTime}
						duration={playerState.duration || (recording.duration_s ?? 0)} onseek={seekTo} />
				{/key}
			</section>
		</div>
	{/if}

	<CommentsPanel
		thread={{ kind: 'recording', id: recording.id }}
		comments={comments}
		members={groupMembers}
		currentTime={playerState.currentTime}
		playerReady={playerState.ready}
		highlightRequest={highlightRequest}
		onSeek={seekTo}
		onDraftAnchorChange={(seconds) => (draftAnchor = seconds)}
		onCommentsChange={(updatedComments) => {
			comments = updatedComments
		}}
	/>

	<RecordingFollowUp {context} onBack={backToOrigin} />

	<section class="delete-zone" id="supprimer">
		{#if canDelete}
			{#each deletionRequests as request, i (i)}
				<p class="deletion-request">
					<Icon name="trash" size="0.85rem" />
					<span>
						<strong>{request.actor_name}</strong> demande sa suppression
						<span class="muted">· {formatDateTime(request.created_at)}</span>
						{#if request.reason}<span class="reason">« {request.reason} »</span>{/if}
					</span>
				</p>
			{/each}
			<button class="btn-link btn-link-muted delete-link" onclick={() => (deleteConfirmOpen = true)} disabled={deletingRecording}>
				<Icon name="trash" size="0.85rem" /> Supprimer la prise
			</button>
		{:else}
			{#if requestSent}
				<p class="muted">Demande envoyée. Ceux qui peuvent supprimer la prise ont été prévenus.</p>
			{:else if deletionRequestedAt}
				<p class="muted">Tu as demandé sa suppression ({formatDateTime(deletionRequestedAt)}).</p>
			{/if}
			<button class="btn-link btn-link-muted delete-link" onclick={() => (requestOpen = true)}>
				<Icon name="trash" size="0.85rem" /> {deletionRequestedAt ? 'Redemander la suppression' : 'Demander la suppression'}
			</button>
		{/if}
		{#if deleteError}<p class="notes-error">{deleteError}</p>{/if}
	</section>

	<ConfirmDialog
		open={deleteConfirmOpen}
		level="danger"
		title="Supprimer cette prise ?"
		message={deleteMessage}
		confirmLabel="Supprimer la prise"
		busy={deletingRecording}
		onConfirm={deleteThisRecording}
		onCancel={() => (deleteConfirmOpen = false)}
	/>

	{#if requestOpen}
		<DeletionRequestDialog
			recordingId={recording.id}
			label="{recording.song_title} — prise {recording.take}"
			onClose={() => (requestOpen = false)}
			onSent={(at) => {
				deletionRequestedAt = at
				requestSent = true
			}}
		/>
	{/if}

	{#if enhanceOpen && EnhanceDialog}
		<EnhanceDialog
			recordingId={recording.id}
			initial={enhance}
			onClose={() => (enhanceOpen = false)}
			onChange={onEnhanceChange}
		/>
	{/if}

	{#if tempoOpen}
		<TakeTempoDialog
			tempo={recording.tempo_analysis}
			song={recording}
			songId={recording.song_id}
			songTitle={recording.song_title}
			onClose={() => (tempoOpen = false)}
			onSeek={seekTo}
			onSaved={invalidateAll}
		/>
	{/if}

	{#if shareOpen}
		<ShareLinkDialog
			target={{ kind: 'recording', id: recording.id }}
			onClose={() => (shareOpen = false)}
			onCountChange={(count) => (shareCount = count)}
		/>
	{/if}

	<!-- En bas, collée au-dessus de la barre d'onglets et de la barre du bas : posée en fin
	     de page, elle s'y colle tant que la fin n'est pas atteinte, puis reprend sa place. -->
	<div class="mini-dock mini-dock-bottom">
		{#if showMini && miniPrefs.position === 'bottom'}
			{@render miniBar()}
		{/if}
	</div>
</main>

<style>
	/* L'en-tête se règle sur la largeur de sa colonne, pas sur celle de la fenêtre :
	   barre latérale ou rail en retirent une part variable. */
	.header-wrap { container-type: inline-size; }
	/* Le bandeau du morceau, au plus court : ce qui passe avant le lecteur repousse les
	   commentaires. Il ne fait qu'un avec la carte du lecteur, posée dessous. Pas de
	   `.sleeve-banner`, qui couperait les menus : seul le fond est rogné. */
	.header {
		position: relative; z-index: 6; isolation: isolate; display: flex; align-items: flex-start; gap: var(--space-4);
		padding: .9rem 1.25rem; border-radius: 1rem 1rem 0 0; background: var(--sleeve-bg); color: var(--sleeve-text);
	}
	.header :focus-visible { outline-color: var(--sleeve-focus); }
	.backdrop { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; }
	/* La teinte du morceau à droite, ou sa pochette floutée sur tout le fond. */
	.wash { position: absolute; inset: 0; background: linear-gradient(90deg, var(--sleeve-bg) 30%, var(--tint-deep) 70%, var(--tint)); }
	.backdrop :global(.tile) { position: absolute; inset: -30%; width: auto; height: auto; filter: blur(30px) saturate(1.2); }
	.has-cover .backdrop::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, color-mix(in srgb, var(--sleeve-bg-deep) 88%, transparent), color-mix(in srgb, var(--sleeve-bg-deep) 62%, transparent)); }
	.header :global(.header-actions .btn-secondary) { background: var(--sleeve-glass); border-color: var(--sleeve-edge); color: inherit; }
	.header :global(.header-actions .btn-secondary:hover) { background: var(--sleeve-glass-hover); }
	.header .badge { font-size: var(--text-xs); }

	.header-cover {
		text-decoration: none;
		width: 64px;
		height: 64px;
		flex: none;
		display: flex;
	}

	.header-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.2rem; }
	.header-actions { display: flex; align-items: center; gap: 0.4rem; flex: none; }

	h1 {
		font-size: var(--text-xl);
		line-height: 1.2;
		margin: 0;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
	}

	.song-link {
		color: inherit;
		text-decoration: none;
		overflow-wrap: anywhere;
	}
	.song-link:hover { text-decoration: underline; }

	.session-link { color: inherit; text-decoration: none; }
	.session-link:hover { text-decoration: underline; }

	.take-chip,
	.key {
		font-size: var(--text-xs);
		font-weight: 600;
		border-radius: var(--radius-pill);
		padding: 0.1rem 0.5rem;
		white-space: nowrap;
	}
	.take-chip { background: var(--sleeve-action); color: var(--sleeve-action-text); }
	.key { background: var(--sleeve-glass); border: 1px solid var(--sleeve-edge); }
	/* La pastille garde sa taille ; sa cible tactile déborde. */
	.tempo-key { position: relative; font-family: inherit; line-height: inherit; color: inherit; cursor: pointer; }
	.tempo-key::after { content: ''; position: absolute; inset: -0.5rem -0.2rem; }
	.tempo-key:hover { background: var(--sleeve-edge); }

	/* Une ligne : la date (vers la session), le lieu, le déposant, les écoutes, le fichier.
	   Le nom du fichier cède le premier, tronqué, en entier au survol. */
	.meta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.15rem var(--space-3);
		min-width: 0;
		font-size: var(--text-sm);
		color: color-mix(in srgb, var(--sleeve-text) 86%, transparent);
	}
	.meta-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
	.meta-item { display: inline-flex; align-items: center; gap: 0.3rem; white-space: nowrap; }
	.meta-file { flex: 0 1 auto; min-width: 0; max-width: 100%; }
	.meta-file.fallback { opacity: .8; font-style: italic; }
	a.meta-item { color: inherit; }
	.meta-ellipsis { overflow: hidden; text-overflow: ellipsis; }

	/* La playlist a son bouton quand la place le permet, son entrée de menu sinon. */
	.header-narrow-only { display: none; }

	@container (max-width: 600px) {
		.meta-wide,
		.header-actions :global(.header-wide-only),
		.header-actions :global(.btn-label) { display: none; }
		.header-narrow-only { display: flex; }
		.header-actions :global(.btn) { min-width: 2.5rem; min-height: 2.5rem; }
	}

	@container (max-width: 440px) {
		.header { gap: var(--space-3); padding: .8rem .9rem; }
		.header-cover { width: 52px; height: 52px; }
		h1 { font-size: var(--text-lg); }
		.meta { font-size: var(--text-xs); }
	}

	.song-fix {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.4rem;
		margin-bottom: var(--space-5);
		padding: 0.6rem 0.75rem;
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-md);
	}

	.song-fix :global(.song-select) { align-self: stretch; }

	.song-fix-title {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 600;
	}

	.song-fix-row { display: flex; gap: 0.4rem; flex-wrap: wrap; align-self: stretch; }
	.song-fix-row input { flex: 1 1 12rem; min-width: 0; }

	.song-fix-hint { margin: 0; font-size: var(--text-xs); color: var(--color-text-muted); }

	/* Les actions de correction du morceau restent à la taille des métadonnées. */
	.btn-link { font-size: var(--text-xs); }

	/* Note de la prise : discrète tant qu'il n'y en a pas, lisible dès qu'il y en a une. */
	.take-notes { margin-top: 0.1rem; }

	.notes-display,
	.notes-add {
		display: block;
		max-width: 100%;
		background: none;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		padding: 0.25rem 0.4rem;
		margin-left: -0.4rem;
		font-family: inherit;
		font-size: var(--text-sm);
		color: inherit;
		text-align: left;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		cursor: pointer;
	}

	.notes-display:hover,
	.notes-add:hover { border-color: var(--sleeve-edge); background: var(--sleeve-glass); }

	/* Sans note, une invitation discrète, à la taille des métadonnées. */
	.notes-add {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		align-self: flex-start;
		padding: 0.1rem 0.4rem;
		font-size: var(--text-xs);
		color: color-mix(in srgb, var(--sleeve-text) 80%, transparent);
	}

	@media (max-width: 640px) { .notes-add { min-height: 34px; } }

	.notes-field {
		width: 100%;
		max-width: 34rem;
		font-family: inherit;
		font-size: var(--text-sm);
		padding: 0.4rem 0.5rem;
		border: 1px solid var(--color-border-input);
		border-radius: var(--radius-md);
		resize: vertical;
	}

	.notes-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.3rem;
	}

	.take-notes .btn-primary { background: var(--sleeve-action); border-color: var(--sleeve-action); color: var(--sleeve-action-text); }
	.take-notes .btn-ghost { color: inherit; border-color: var(--sleeve-edge); }
	.notes-hint { font-size: var(--text-xs); opacity: .8; }
	.notes-error { margin: 0.3rem 0 0; font-size: var(--text-xs); color: var(--color-error); }
	.take-notes .notes-error { color: var(--sleeve-kicker); }

	/* Suppression : en bas de page, discrète. Les demandes reçues, elles, se voient. */
	.delete-zone {
		display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem;
		margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid var(--color-border-light);
		font-size: var(--text-sm);
		scroll-margin-top: var(--comment-scroll-margin);
	}
	.delete-zone p { margin: 0; }
	.delete-zone .muted { color: var(--color-text-muted); }
	.delete-link { display: inline-flex; align-items: center; gap: 0.35rem; font-size: var(--text-sm); }
	.deletion-request {
		display: flex; align-items: flex-start; gap: 0.45rem; align-self: stretch;
		padding: 0.55rem 0.8rem;
		background: var(--color-warning-bg); border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-lg); color: var(--color-warning-text);
	}
	.deletion-request :global(svg) { margin-top: 0.2rem; }
	.deletion-request .reason { display: block; overflow-wrap: anywhere; }

	/* Prise audio + vidéo : un seul lecteur à l'écran à la fois */
	.view-tabs { display: flex; gap: 0.35rem; margin-bottom: 0.8rem; }

	.view-tab {
		background: none;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-pill);
		padding: 0.25rem 0.8rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
		cursor: pointer;
	}

	.view-tab.active {
		border-color: var(--color-accent);
		background: var(--color-accent-light);
		color: var(--color-accent-dark);
		font-weight: 600;
	}

	/* Lecteur */
	.player-card {
		--card-px: 1.25rem;
		--card-py: 1rem;
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-top: 0;
		border-radius: 0 0 1rem 1rem;
		padding: var(--card-py) var(--card-px);
		margin-bottom: var(--space-5);
	}

	/* Bandeau du bas de la carte : le son de la prise à gauche, paroles et accords à
	   droite. Il rejoint les bords de la carte. */
	.player-strip {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		margin: var(--space-3) calc(-1 * var(--card-px)) calc(-1 * var(--card-py));
		padding: 0.4rem var(--card-px);
		border-top: 1px solid var(--color-border-light);
		border-radius: 0 0 1rem 1rem;
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	/* Un défaut que l'amélioration corrige : le bandeau le signale, comme le faisait la
	   carte d'avertissement sous le lecteur. */
	.player-strip.suggest {
		background: var(--color-warning-bg);
		border-top-color: var(--color-warning-border);
		color: var(--color-warning-text);
	}

	.strip-trim { flex: 1 1 100%; }
	.strip-trim :global(.trim-restore p) { font-size: var(--text-xs); }

	/* Le texte coule après l'icône plutôt que de passer dessous au téléphone. */
	.strip-sound { margin: 0; }
	.strip-sound > :global(.icon) { vertical-align: -0.15em; margin-right: 0.2rem; }
	.player-strip.suggest .btn-link { color: inherit; font-weight: 600; }

	.strip-toggles { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.35rem; margin-left: auto; }

	a.strip-toggle { text-decoration: none; }
	.strip-toggle {
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.2rem 0.65rem;
		border: 1px solid var(--color-border-input);
		border-radius: var(--radius-pill);
		background: var(--color-bg);
		font: inherit;
		font-size: var(--text-xs);
		color: var(--color-text);
		cursor: pointer;
	}
	.strip-toggle:hover { background: var(--color-bg-subtle); }
	.strip-toggle.active {
		border-color: var(--color-accent);
		background: var(--color-accent-light);
		color: var(--color-accent-dark);
	}

	/* Feuille et accords dépliés : sous la carte, hors de sa partie collée. */
	.song-texts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin: 0 0 var(--space-5);
	}

	.song-grid { margin: 0 0 var(--space-3); }

	.song-text {
		flex: 1 1 16rem;
		min-width: 0;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-md);
		background: var(--color-bg-subtle);
	}

	.song-text.wide { flex-basis: 100%; }

	.text-hint { font-weight: 400; }

	.song-text h2 {
		margin: 0;
		padding: 0.4rem 0.6rem;
		border-bottom: 1px solid var(--color-border-light);
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-text-secondary);
	}

	.song-text-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.5rem; padding-right: 0.6rem; border-bottom: 1px solid var(--color-border-light); }
	.song-text-head h2 { flex: 1 1 14rem; min-width: 0; border-bottom: 0; }
	.song-text-head .strip-toggle { margin-block: 0.25rem; }

	.sheet-hint { margin: 0 0 .75rem; color: var(--color-text-secondary); }
	.song-text-body {
		font-size: var(--text-sm);
		padding: 0.6rem;
		max-height: 24rem;
		overflow-y: auto;
	}

	/* Collée sous la barre du haut, elle-même collée en haut de la fenêtre, et sous les
	   bandeaux d'information quand il y en a (`--banners-h`, posée par le layout). Le
	   support n'a pas de hauteur : la barre déborde dessous, sans rien pousser. */
	.mini-dock {
		position: sticky;
		top: calc(var(--top-bar-h) + var(--banners-h, 0px));
		height: 0;
		z-index: 5;
	}

	/* Le fond de page au-dessus de la barre : rien ne dépasse entre elle et la barre du haut. */
	.mini-dock-bar {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		padding-top: var(--space-2);
		background: var(--color-bg);
	}

	/* En bas, elle prend sa place en fin de page plutôt que de déborder : arrivé au bout,
	   elle ne cache pas la fin. Ajoutée après tout le contenu, elle ne déplace rien. */
	.mini-dock-bottom {
		top: auto;
		bottom: calc(var(--footer-actions-h) + var(--mini-player-h));
		height: auto;
	}

	/* Le fond de page dessous : rien ne dépasse entre elle et le bas de la fenêtre. */
	.mini-dock-bottom .mini-dock-bar {
		position: relative;
		padding-top: 0;
		padding-bottom: var(--space-2);
	}

	/* Repliée, seule la pastille occupe l'écran, calée à droite : ni bande de fond, ni
	   zone invisible qui intercepterait les clics sur la page. */
	.mini-dock-bar.collapsed {
		display: flex;
		justify-content: flex-end;
		background: none;
		pointer-events: none;
	}

	.mini-dock-bar.collapsed > :global(*) { pointer-events: auto; }

	/* ─── Responsive ───────────────────── */
	@media (max-width: 640px) {
		.player-card { --card-px: 0.8rem; --card-py: 0.85rem; }
		.strip-toggle { min-height: 2.125rem; }
	}
</style>
