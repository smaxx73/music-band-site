<script lang="ts">
	import { scrollBehavior } from '$lib/motion'
	import { onMount, tick, untrack, type Snippet } from 'svelte'
	import { afterNavigate, beforeNavigate, goto, invalidateAll } from '$app/navigation'
	import { chartSections, chordProTitle, chordRows, collapseEmpty, isMeasured, lineBars, lyricLines, parseChordPro, withoutBars, type SheetView } from '$lib/chordpro'
	import type { SheetLoss } from '$lib/practice'
	import { gridToChordPro, readMeasuredSheet } from '$lib/measured-sheet'
	import { correctChord, type ChordFix } from '$lib/chord-correction'
	import { showSongGrid } from '$lib/song-grid'
	import type { SongReference, SongTakesState } from '$lib/recording-grid-state'
	import { moveAbcPitch } from '$lib/abc-editor'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import GuitarShapes from '$lib/components/GuitarShapes.svelte'
	import MetronomeControl from '$lib/components/Metronome.svelte'
	import SheetVersions from '$lib/components/SheetVersions.svelte'
	import Menu from '$lib/components/Menu.svelte'
	import { Metronome } from '$lib/metronome.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import type { ConfirmRequest } from '$lib/confirm-submit.svelte'
	import { lossMessage, sheetGap } from '$lib/sheet-versions'
	import { formatTimecode } from '$lib/youtube'
	import { formatDateTimeFull, formatModifiedAt } from '$lib/date'

	type BlockType = 'chordpro' | 'notation'
	type Block = { id: number; type: BlockType; label: string }
	type Token = { chord: string | null; text: string }
	type ImportedScore = {
		file?: File
		file_name: string
		format: 'musicxml' | 'mxl'
		warning: string | null
	}
	type Version = Pick<Sheet, 'revision' | 'title' | 'manifest' | 'contents' | 'updated_at' | 'updated_by'>
	type Sheet = {
		id: number
		revision: number
		last_block_id: number
		title: string
		manifest: Block[]
		contents: Record<string, string>
		updated_at: Date | string
		updated_by: string | null
		can_delete: boolean
		originals: { block_id: number; file_name: string; format: 'musicxml' | 'mxl'; warning: string | null }[]
	}

	let {
		songId = null,
		songTitle = 'Nouvelle feuille de répétition',
		songLyrics = null,
		songMusicNotes = null,
		songDuration = null,
		songTempo = null,
		initialSheet = null,
		embedded = false,
		audioTakes = 0,
		withGrid = false,
		breadcrumb
	}: {
		songId?: number | null
		songTitle?: string
		/** Paroles et accords de la fiche du morceau : une feuille neuve en part. */
		songLyrics?: string | null
		songMusicNotes?: string | null
		/** Durée de référence du morceau, en secondes : le pupitre défile à son rythme. */
		songDuration?: number | null
		/** Tempo de référence du morceau (BPM) : la feuille propose un clic à ce tempo. */
		songTempo?: number | null
		/** Feuille du morceau déjà enregistrée, chargée avec la page. */
		initialSheet?: Sheet | null
		/** Dans l'onglet « Feuille » du morceau, pour la lire. Sinon, pour un morceau, c'est l'atelier. */
		embedded?: boolean
		/** Combien de prises la feuille pourrait suivre. */
		audioTakes?: number
		/** Ouvrir l'atelier sur la grille du morceau, écrite en mesures. */
		withGrid?: boolean
		breadcrumb?: Snippet
	} = $props()

	// La liste décrit seulement la composition. Les sources restent dans un magasin
	// séparé : c'est la forme que prendront les futurs fichiers et enregistrements.
	const sampleBlocks: Block[] = [
		{ id: 1, type: 'chordpro', label: 'Couplet' },
		{ id: 2, type: 'notation', label: 'Intro' },
		{ id: 3, type: 'chordpro', label: 'Refrain' }
	]
	const sampleContent: Record<number, string> = {
		1: `{comment: Couplet}
[D]Quand le jour se [G]lève, je [D]cherche encore ta [A]voix
[D]Dans le bruit des [G]rues, elle me [D]ramène vers [A]toi`,
		2: `X:1
T:Intro
M:4/4
L:1/8
Q:1/4=112
K:D
"D" F2 A2 d2 A2 | "G" B2 A2 F2 E2 | "D" D4 "A" A4 |]`,
		3: `{start_of_chorus: Refrain}
[G]On chante plus [D]fort, [A]pour ne rien ou[G]blier
[G]On joue jusqu'au [D]soir, [A]sans jamais s'ar[G]rêter
{end_of_chorus}`
	}

	// Les paroles et les accords saisis dans la fiche du morceau (/songs) deviennent des
	// blocs : une feuille neuve en part au lieu de les faire retaper. Le texte libre est
	// déjà du ChordPro valide — sans crochets, il s'affiche tel quel.
	function songFieldBlocks(firstId: number): { blocks: Block[]; contents: Record<number, string> } {
		const fields = [
			{ label: 'Paroles', source: songLyrics?.trim() },
			{ label: 'Accords / infos musicales', source: songMusicNotes?.trim() }
		].filter((field): field is { label: string; source: string } => Boolean(field.source))
		return {
			blocks: fields.map((field, index) => ({ id: firstId + index, type: 'chordpro', label: field.label })),
			contents: Object.fromEntries(fields.map((field, index) => [firstId + index, field.source]))
		}
	}

	function startingSheet(): { blocks: Block[]; contents: Record<number, string> } {
		if (!songId) return { blocks: structuredClone(sampleBlocks), contents: structuredClone(sampleContent) }
		const fromSong = songFieldBlocks(1)
		if (fromSong.blocks.length) return fromSong
		return { blocks: [{ id: 1, type: 'chordpro', label: 'Paroles et accords' }], contents: { 1: '' } }
	}

	// La page est recréée pour un autre morceau ({#key}) : l'état initial ne suit pas les props.
	const initial = untrack(() => initialSheet
		? {
				blocks: initialSheet.manifest,
				contents: initialSheet.contents as Record<number, string>,
				assets: Object.fromEntries(initialSheet.originals.map((original) => [original.block_id, original])) as Record<number, ImportedScore>
			}
		: { ...startingSheet(), assets: {} as Record<number, ImportedScore> })

	const sharps = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
	const flats = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
	const noteIndex: Record<string, number> = { C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, F: 5, 'E#': 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 }

	// Une feuille se lit d'abord : on vient la suivre en répétition bien plus souvent que la
	// corriger. Celle d'un morceau se lit sur sa page, et l'atelier a son adresse. Une feuille
	// libre, elle, passe de l'un à l'autre sur place.
	let mode = $state<'read' | 'edit'>(untrack(() => embedded ? 'read' : 'edit'))
	let root = $state<HTMLElement>()
	let playOpen = $state(false)
	// Transposition de lecture : ne touche pas la feuille, sert à qui joue avec un capo.
	let readTranspose = $state(0)
	// Part de la feuille affichée en lecture : le chanteur n'a que faire des accords, le
	// guitariste des paroles. Réglage du lecteur, gardé dans son navigateur.
	let sheetView = $state<SheetView>('all')
	// Colonnes de la lecture, du pupitre et du papier : jusqu'à 4, selon l'écran et la distance.
	let sheetColumns = $state(1)

	// Pupitre : la feuille seule, en plein écran, posée à un mètre sur une tablette.
	// Taille et vitesse sont des paliers : on règle d'un toucher, mains sur l'instrument.
	const STAGE_SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3]
	// Pixels par seconde à la taille 1 : le défilement grossit avec le texte, pour que
	// zoomer ne change pas le nombre de lignes lues à la minute.
	const STAGE_SPEEDS = [6, 9, 12, 16, 21, 27, 35, 45]
	const STAGE_PREFS_KEY = 'sheet-stage'
	const MAX_COLUMNS = 4
	let stage = $state(false)
	let stageEl = $state<HTMLElement>()
	let stageScroller = $state<HTMLElement>()
	let scaleIndex = $state(1)
	let speedIndex = $state(2)
	// Vitesse déduite de la durée du morceau : la feuille arrive en bas quand il finit.
	let autoSpeed = $state(false)
	// Une feuille blanche éblouit sur une scène ou dans une salle sombre. Suit le réglage
	// du système tant qu'on n'a pas choisi.
	let stageDark = $state(false)
	let scrolling = $state(false)
	// Plusieurs colonnes au pupitre : la feuille se lit de gauche à droite, colonne après
	// colonne, sur la hauteur de l'écran. Défiler verticalement ferait fuir le début de la
	// colonne suivante pendant qu'on lit encore la première.
	const stagePaged = $derived(stage && sheetColumns > 1)
	let stageColumn = $state(1)
	let stageColumnTotal = $state(1)
	let stageWakeLockOk = $state(true)
	let stageWakeLock: WakeLockSentinel | null = null
	// Un doigt posé sur la feuille la retient : le défilement ne lutte pas contre lui.
	let stageHeld = false
	const stageScale = $derived(STAGE_SCALES[scaleIndex])
	// Un seul clic pour la lecture et le pupitre : ouvrir le pupitre ne le coupe pas.
	const metronome = untrack(() => songTempo ? new Metronome(songTempo) : null)
	let documentId = $state<number | null>(untrack(() => initialSheet?.id ?? null))
	let documentTitle = $state(untrack(() => initialSheet?.title ?? songTitle))
	/** La version qu'on modifie : le serveur refuse d'en écraser une plus récente. */
	let documentRevision = $state(untrack(() => initialSheet?.revision ?? 0))
	let lastBlockId = $state(untrack(() => initialSheet?.last_block_id ?? 0))
	/** Jamais le numéro d'un bloc retiré : une version précédente peut le rendre, avec son original. */
	const newBlockId = () => Math.max(lastBlockId, 0, ...blocks.map((block) => block.id)) + 1
	/** Ce qu'un autre a enregistré pendant qu'on modifiait. */
	let conflict = $state.raw<Sheet | null>(null)
	let versionsOpen = $state(false)
	/** Une version précédente, à l'écran à la place de la feuille du groupe. */
	let viewing = $state.raw<Version | null>(null)
	// Dernier enregistrement : dit si la feuille a bougé depuis la dernière répétition.
	let documentUpdatedAt = $state<Date | string | null>(untrack(() => initialSheet?.updated_at ?? null))
	// Et par qui : tout membre du groupe la modifie. Inconnu pour une feuille antérieure à
	// la migration 049, ou si son compte a disparu.
	let documentUpdatedBy = $state<string | null>(untrack(() => initialSheet?.updated_by ?? null))
	// « aujourd'hui à 14:05 par Julie », après « Modifiée » (lecture) ou « Enregistrée » (atelier).
	const signed = (at: Date | string, by: string | null) => `${formatModifiedAt(at)}${by ? ` par ${by}` : ''}`
	const updatedLabel = $derived(viewing ? signed(viewing.updated_at, viewing.updated_by)
		: documentId && documentUpdatedAt ? signed(documentUpdatedAt, documentUpdatedBy) : null)
	let documents = $state<{ id: number; title: string }[]>([])
	// Décidé par le serveur (canDeleteScoreDocument) : auteur ou admin du groupe.
	let canDelete = $state(untrack(() => initialSheet?.can_delete === true))
	// État enregistré des originaux, pour qu'« Annuler » rende aussi ceux d'un bloc retiré.
	let savedAssets: Record<number, ImportedScore> = initial.assets
	let deleting = $state(false)
	let pendingConfirm = $state<(ConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null)
	let saveError = $state<string | null>(null)
	let saving = $state(false)
	let loading = $state(false)
	let savedSnapshot = $state('')
	let chordFileInput = $state<HTMLInputElement>()
	let selectedNoteIndex = $state<number | null>(null)
	let blocks = $state<Block[]>(initial.blocks)
	let blockContent = $state<Record<number, string>>(initial.contents)
	let notationAssets = $state<Record<number, ImportedScore>>(initial.assets)
	let selectedId = $state(initial.blocks[0]?.id ?? 1)
	let transpose = $state(0)
	let previewMode = $state<'rendered' | 'text'>('rendered')
	let editor = $state<HTMLTextAreaElement>()
	let renderAbc = $state<((target: HTMLElement, source: string, options?: Record<string, unknown>) => unknown) | null>(null)
	let abcTargets = new Map<number, HTMLElement>()
	let abcErrorMap = new Map<number, string>()
	let abcErrors = $state<Record<number, string>>({})
	let notationLoadError = $state<string | null>(null)
	let importError = $state<string | null>(null)
	let importInProgress = $state(false)
	let scoreFileInput = $state<HTMLInputElement>()

	const selected = $derived(blocks.find((block) => block.id === selectedId) ?? blocks[0])
	const selectedSource = $derived(selected ? blockContent[selected.id] ?? '' : '')
	const chords = $derived(selected?.type === 'chordpro' ? getChords(selectedSource) : [])
	const notationTokens = $derived(selected?.type === 'notation' ? getNotationTokens(selectedSource) : [])
	const dirty = $derived(mode === 'edit' && (snapshot() !== savedSnapshot || Object.values(notationAssets).some((asset) => asset.file)))
	// Sans accord entre crochets, il n'y a rien à séparer : un réglage resté d'une autre
	// feuille ne doit rien masquer ici.
	const hasChords = $derived(blocks.some((block) => block.type === 'chordpro' && getChords(blockContent[block.id] ?? '').length > 0))
	const effectiveView = $derived<SheetView>(hasChords ? sheetView : 'all')
	// Écrite en mesures, la feuille peut suivre une prise (page « Travailler »).
	const measured = $derived(readMeasuredSheet(blocks.filter((block) => block.type === 'chordpro').map((block) => ({ label: block.label, source: blockContent[block.id] ?? '' }))))
	const selectedMeasured = $derived(selected?.type === 'chordpro' ? readMeasuredSheet([{ label: selected.label, source: selectedSource }]) : null)
	/** Une variante `Bm(2)` n'a de sens que pour son schéma : à la lecture, c'est un Bm. */
	const chartSource = (id: number) => Object.entries(measured?.shapes.names ?? {}).reduce((source, [symbol, name]) => source.replaceAll(`[${symbol}]`, `[${name}]`), blockContent[id] ?? '')
	const canTranspose = $derived(blocks.some((block) => block.type === 'notation' || getChords(blockContent[block.id] ?? '').length > 0))
	// À l'écran, les sélecteurs disent comment la feuille est lue ; sur papier, rien ne le
	// dirait : une feuille transposée imprimée passerait pour la tonalité d'origine.
	const printSettings = $derived([
		readTranspose ? `Transposée de ${readTranspose > 0 ? '+' : '−'}${Math.abs(readTranspose)} demi-ton${Math.abs(readTranspose) > 1 ? 's' : ''}` : null,
		effectiveView === 'lyrics' ? 'Paroles seules' : effectiveView === 'chords' ? 'Accords seuls' : null
	].filter(Boolean).join(' · '))

	// Ne jamais laisser l'import asynchrone du moteur de gravure interrompre
	// l'hydratation Svelte : l'éditeur de blocs reste utilisable même si ABC échoue.
	onMount(() => {
		markSaved()
		void loadAbc()
		// La feuille d'un morceau arrive avec la page ; seules les feuilles libres se listent.
		if (!songId) void loadDocuments()
		loadStagePrefs()
		if (songId && !embedded) {
			void catchUp()
			if (withGrid) void insertGrid()
		}
		// Sortir du plein écran par le navigateur (Échap, geste) referme le pupitre.
		const onFullscreenChange = () => { if (stage && !document.fullscreenElement) leaveStage() }
		// Le verrou d'écran tombe quand l'onglet passe en arrière-plan : on le reprend au retour.
		const onVisibility = () => { if (stage && document.visibilityState === 'visible') void acquireStageWakeLock() }
		document.addEventListener('fullscreenchange', onFullscreenChange)
		document.addEventListener('visibilitychange', onVisibility)
		return () => {
			document.removeEventListener('fullscreenchange', onFullscreenChange)
			document.removeEventListener('visibilitychange', onVisibility)
			if (stage) closeStage()
			metronome?.destroy()
		}
	})

	// Un lien, « précédent » ou l'onglet qui se ferme : rien ne s'enregistre tout seul.
	let leaving = false
	beforeNavigate((navigation) => {
		if (!dirty || leaving) return
		navigation.cancel()
		// Onglet fermé : c'est le navigateur qui pose la question.
		if (navigation.willUnload) return
		const target = navigation.to?.url
		void ask({ ...discardRequest, message: 'Tu quittes l’atelier : les changements non enregistrés de cette feuille seront perdus.', cancelLabel: 'Continuer à modifier' }).then((ok) => {
			if (!ok || !target) return
			leaving = true
			void goto(target)
		})
	})

	let fromSong = false
	afterNavigate(({ from }) => { fromSong = from?.url.pathname === `/songs/${songId}` })

	/** Sort de l'atelier vers la feuille, à lire. Par l'historique si l'on en vient : « précédent » n'y ramène pas. */
	function toReading() {
		if (!songId) { mode = 'read'; return }
		leaving = true
		if (fromSong) history.back()
		else void goto(`/songs/${songId}#feuille`, { replaceState: true })
	}

	// L'atelier ne montre pas le clic : il ne doit pas y battre sans moyen de l'arrêter.
	$effect(() => {
		if (mode === 'edit') untrack(() => metronome?.stop())
	})

	$effect(() => {
		if (!scrolling) return
		let frame = 0
		let last = 0
		let carry = 0
		const step = (time: number) => {
			const scroller = stageScroller
			if (!scroller) return
			// Borné : après une suspension de l'onglet, la feuille ne saute pas d'un écran.
			const elapsed = last ? Math.min(time - last, 100) / 1000 : 0
			last = time
			if (stageHeld) carry = 0
			else {
				// scrollTop s'arrondit : on cumule les fractions pour garder une vitesse juste.
				carry += scrollRate(scroller) * elapsed
				const whole = Math.floor(carry)
				if (whole) {
					if (stagePaged) scroller.scrollLeft += whole
					else scroller.scrollTop += whole
					carry -= whole
				}
			}
			if (atStageEnd(scroller)) { scrolling = false; return }
			frame = requestAnimationFrame(step)
		}
		frame = requestAnimationFrame(step)
		return () => cancelAnimationFrame(frame)
	})

	$effect(() => {
		blocks
		blockContent
		renderAbc
		mode
		readTranspose
		if (!renderAbc) return
		for (const block of blocks.filter((item) => item.type === 'notation')) {
			const target = abcTargets.get(block.id)
			if (target) drawAbc(target, block.id, blockContent[block.id] ?? '')
		}
	})

	async function loadAbc() {
		try {
			const abcjs = await import('abcjs')
			renderAbc = abcjs.renderAbc
		} catch {
			notationLoadError = 'Le moteur de gravure n’a pas pu se charger ; les blocs de texte restent éditables.'
		}
	}

	function chooseScoreFile() {
		importError = null
		scoreFileInput?.click()
	}

	async function importScore(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0]
		// Permet d'importer deux fois le même fichier après l'avoir modifié.
		if (scoreFileInput) scoreFileInput.value = ''
		if (!file) return

		const extension = file.name.toLowerCase().split('.').pop()
		if (!['musicxml', 'xml', 'mxl'].includes(extension ?? '')) {
			importError = 'Choisis un fichier MusicXML (.musicxml ou .xml) ou compressé (.mxl).'
			return
		}
		if (file.size > 10 * 1024 * 1024) {
			importError = 'Le fichier dépasse la limite du prototype (10 Mo).'
			return
		}

		importInProgress = true
		importError = null
		try {
			const xml = await readMusicXml(file, extension === 'mxl')
			const { convertMusicXmlToAbc } = await import('@educandu/abc-tools')
			const { result, warningMessage } = convertMusicXmlToAbc(xml, { d: 4 })
			const id = newBlockId()
			const insertionIndex = Math.max(0, blocks.findIndex((block) => block.id === selectedId) + 1)
			const label = file.name.replace(/\.(musicxml|xml|mxl)$/i, '') || 'Mini-partition'
			const block: Block = { id, type: 'notation', label }
			blocks = [...blocks.slice(0, insertionIndex), block, ...blocks.slice(insertionIndex)]
			blockContent = { ...blockContent, [id]: result }
			notationAssets = {
				...notationAssets,
				[id]: { file, file_name: file.name, format: extension === 'mxl' ? 'mxl' : 'musicxml', warning: warningMessage || null }
			}
			selectedId = id
			transpose = 0
		} catch (error) {
			importError = error instanceof Error ? `Conversion impossible : ${error.message}` : 'Conversion MusicXML impossible.'
		} finally {
			importInProgress = false
		}
	}

	async function readMusicXml(file: File, compressed: boolean): Promise<string> {
		const bytes = new Uint8Array(await file.arrayBuffer())
		if (!compressed) return decodeXml(bytes)

		// Chargé ici, comme abc-tools : seul l'import d'un MXL s'en sert, pas la lecture au pupitre.
		const { strFromU8, unzipSync } = await import('fflate')
		let archive: Record<string, Uint8Array>
		try {
			archive = unzipSync(bytes)
		} catch {
			throw new Error('le fichier MXL n’est pas une archive ZIP valide')
		}
		const totalSize = Object.values(archive).reduce((total, data) => total + data.byteLength, 0)
		if (totalSize > 50 * 1024 * 1024) throw new Error('le contenu décompressé dépasse 50 Mo')
		const container = archive['META-INF/container.xml']
		if (!container) throw new Error('le conteneur MusicXML META-INF/container.xml est manquant')
		const containerXml = new DOMParser().parseFromString(strFromU8(container), 'application/xml')
		const scorePath = containerXml.querySelector('rootfile')?.getAttribute('full-path')
		if (!scorePath || !archive[scorePath]) throw new Error('la partition MusicXML est introuvable dans le fichier MXL')
		return decodeXml(archive[scorePath])
	}

	function decodeXml(bytes: Uint8Array) {
		if (bytes[0] === 0xff && bytes[1] === 0xfe || bytes[0] === 0x3c && bytes[1] === 0) return new TextDecoder('utf-16le').decode(bytes)
		if (bytes[0] === 0xfe && bytes[1] === 0xff || bytes[0] === 0 && bytes[1] === 0x3c) return new TextDecoder('utf-16be').decode(bytes)
		return new TextDecoder('utf-8').decode(bytes)
	}

	function originalUrl(blockId: number, download = false) {
		return documentId ? `/api/score-documents/${documentId}/originals/${blockId}${download ? '?download' : ''}` : '#'
	}

	function snapshot() { return JSON.stringify({ title: documentTitle, manifest: blocks, contents: blockContent }) }

	async function apiJson(response: Response) {
		const body = await response.json()
		if (!response.ok) throw new Error(body.error || 'Une erreur est survenue.')
		return body
	}

	function ask(request: ConfirmRequest): Promise<boolean> {
		return new Promise((resolve) => { pendingConfirm = { ...request, resolve } })
	}

	function answer(ok: boolean) {
		const pending = pendingConfirm
		pendingConfirm = null
		pending?.resolve(ok)
	}

	const discardRequest: ConfirmRequest = {
		level: 'warning',
		title: 'Abandonner les modifications ?',
		message: 'Les changements non enregistrés de cette feuille seront perdus.',
		confirmLabel: 'Abandonner les modifications'
	}

	function markSaved() {
		savedSnapshot = snapshot()
		savedAssets = notationAssets
	}

	function resetToStart() {
		const start = startingSheet()
		documentRevision = 0; lastBlockId = 0; conflict = null; viewing = null
		documentId = null; canDelete = false; documentTitle = songTitle; documentUpdatedAt = null; documentUpdatedBy = null
		blocks = start.blocks; blockContent = start.contents; notationAssets = {}
		selectedId = start.blocks[0]?.id ?? 1; selectedNoteIndex = null; transpose = 0
	}

	async function loadDocuments() {
		loading = true
		try {
			const data = await apiJson(await fetch('/api/score-documents'))
			documents = data.documents
			if (documents.length) await openDocument(documents[0].id)
			else markSaved()
		} catch (error) { saveError = error instanceof Error ? error.message : 'Chargement impossible.' }
		finally { loading = false }
	}

	async function fetchDocument(id: number): Promise<Sheet> {
		const { document, originals } = await apiJson(await fetch(`/api/score-documents/${id}`))
		return { ...document, originals }
	}

	/** Montre la feuille telle que le serveur la garde. */
	function adopt(sheet: Sheet) {
		documentId = sheet.id
		documentRevision = sheet.revision
		lastBlockId = sheet.last_block_id
		documentTitle = sheet.title
		documentUpdatedAt = sheet.updated_at
		documentUpdatedBy = sheet.updated_by ?? null
		canDelete = sheet.can_delete === true
		blocks = sheet.manifest
		blockContent = sheet.contents
		notationAssets = Object.fromEntries(sheet.originals.map((original) => [original.block_id, original]))
		selectedId = blocks[0]?.id ?? 0; selectedNoteIndex = null; transpose = 0
		conflict = null; viewing = null
		markSaved()
	}

	async function openDocument(id: number) {
		if (dirty && !(await ask(discardRequest))) return
		loading = true; saveError = null
		try {
			adopt(await fetchDocument(id))
			mode = 'read'
		} catch (error) { saveError = error instanceof Error ? error.message : 'Ouverture impossible.' }
		finally { loading = false }
	}

	async function newDocument() {
		if (dirty && !(await ask(discardRequest))) return
		resetToStart()
		markSaved(); saveError = null
		mode = 'edit'
	}

	function startEditing() {
		saveError = null
		selectedId = blocks.find((block) => block.id === selectedId)?.id ?? blocks[0]?.id ?? 1
		selectedNoteIndex = null; transpose = 0; previewMode = 'rendered'
		mode = 'edit'
		void catchUp()
	}

	// La page a pu rester ouverte des heures : on part de la dernière version, pas de celle d'alors.
	async function catchUp() {
		const id = documentId
		if (!id) return
		try {
			const latest = await fetchDocument(id)
			if (mode !== 'edit' || documentId !== id || saving || latest.revision === documentRevision) return
			if (dirty) conflict = latest
			else adopt(latest)
		} catch { /* Hors ligne : l'enregistrement le dira. */ }
	}

	// « Annuler » rend la feuille telle qu'enregistrée : rien n'est appliqué avant
	// « Enregistrer », comme à l'édition d'une session.
	async function cancelEditing() {
		if (dirty && !(await ask(discardRequest))) return
		if (songId) { toReading(); return }
		if (documentId) showSaved()
		else resetToStart()
		// Ce qu'un autre a enregistré entre-temps est désormais la feuille du groupe.
		const latest = conflict
		if (latest) void openDocument(latest.id)
		saveError = null
		mode = 'read'
	}

	function showSaved() {
		const saved = JSON.parse(savedSnapshot) as { title: string; manifest: Block[]; contents: Record<number, string> }
		documentTitle = saved.title; blocks = saved.manifest; blockContent = saved.contents
		notationAssets = savedAssets
		selectedId = blocks[0]?.id ?? 1; selectedNoteIndex = null; transpose = 0
	}

	async function saveDocument(accept = false): Promise<boolean> {
		if (saving) return false
		saving = true; saveError = null
		let loss: SheetLoss | null = null
		try {
			const payload = { title: documentTitle, song_id: songId, manifest: blocks, contents: blockContent }
			const method = documentId ? 'PATCH' : 'POST'
			const answered = await fetch(documentId ? `/api/score-documents/${documentId}` : '/api/score-documents', {
				method, headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(documentId ? { ...payload, expected_revision: documentRevision, accept } : payload)
			})
			if (answered.status === 409) {
				const refused = await answered.json()
				if (refused.reason === 'practice') loss = refused.loss
				else if (refused.document) conflict = refused.document
				else throw new Error(refused.error)
				return false
			}
			const response = await apiJson(answered)
			// Une feuille qu'on vient de créer est à soi.
			if (method === 'POST') canDelete = true
			documentId = response.document.id
			documentRevision = response.document.revision
			lastBlockId = response.document.last_block_id
			documentUpdatedAt = response.document.updated_at
			documentUpdatedBy = response.document.updated_by ?? null
			for (const [key, asset] of Object.entries(notationAssets)) {
				if (!asset.file) continue
				const data = new FormData()
				data.set('file', asset.file)
				if (asset.warning) data.set('warning', asset.warning)
				await apiJson(await fetch(originalUrl(Number(key)), { method: 'POST', body: data }))
				notationAssets = { ...notationAssets, [key]: { ...asset, file: undefined } }
			}
			documents = [{ id: response.document.id, title: documentTitle }, ...documents.filter((item) => item.id !== documentId)]
			markSaved()
			return true
		} catch (error) {
			saveError = error instanceof Error ? error.message : 'Sauvegarde impossible.'
			return false
		} finally {
			saving = false
			lost = loss
		}
	}

	/** Ce que le dernier enregistrement refusé ferait perdre à « Travailler ». */
	let lost: SheetLoss | null = null

	/** Enregistre ; si « Travailler » y perd, le demande d'abord. */
	async function saveAsked(): Promise<boolean> {
		if (await saveDocument()) return true
		if (!lost) return false
		const sure = await ask({
			level: 'warning', title: 'Enregistrer quand même ?', message: `${lossMessage(lost)} La feuille actuelle restera dans les versions précédentes.`,
			confirmLabel: 'Enregistrer quand même', cancelLabel: viewing ? 'Annuler' : 'Continuer à corriger'
		})
		return sure && saveDocument(true)
	}

	async function saveAndRead() {
		if (await saveAsked()) toReading()
	}

	// --- À deux sur la même feuille ---

	const conflictGap = $derived(conflict ? sheetGap({ manifest: blocks, contents: blockContent }, conflict) : 0)

	function keepMine() {
		if (!conflict) return
		// Sa version est à présent celle qu'on remplace : elle rejoint les précédentes.
		documentId = conflict.id; documentRevision = conflict.revision; lastBlockId = Math.max(lastBlockId, conflict.last_block_id)
		conflict = null
		void saveAndRead()
	}

	async function takeTheirs() {
		if (!conflict) return
		const id = conflict.id
		if (dirty && !(await ask({ ...discardRequest, title: 'Prendre sa version ?', message: 'Tes changements ne sont enregistrés nulle part : ils seront perdus.', confirmLabel: 'Prendre sa version' }))) return
		try { adopt(await fetchDocument(id)); saveError = null; toReading() }
		catch (error) { saveError = error instanceof Error ? error.message : 'Ouverture impossible.' }
	}

	// --- Versions précédentes ---

	const viewingGap = $derived.by(() => {
		if (!viewing) return 0
		const now = JSON.parse(savedSnapshot) as Pick<Sheet, 'manifest' | 'contents'>
		return sheetGap(viewing, now)
	})

	async function readVersion(revision: number) {
		versionsOpen = false; saveError = null
		try {
			const { version } = await apiJson(await fetch(`/api/score-documents/${documentId}/revisions/${revision}`)) as { version: Version }
			viewing = version
			documentTitle = version.title; blocks = version.manifest; blockContent = version.contents
			selectedId = blocks[0]?.id ?? 1
			root?.scrollIntoView({ behavior: scrollBehavior() })
		} catch (error) { saveError = error instanceof Error ? error.message : 'Version illisible.' }
	}

	function closeVersion() {
		viewing = null; saveError = null
		showSaved()
	}

	/** La version relue redevient la feuille du groupe ; celle qu'elle remplace rejoint les précédentes. */
	async function restoreVersion() {
		if (!documentId) return
		const sure = await ask({
			level: 'info', title: 'Rétablir cette version ?', confirmLabel: 'Rétablir',
			message: 'Elle redevient la feuille de tout le groupe. L’actuelle restera dans les versions précédentes.'
		})
		if (!sure) return
		const done = await saveAsked()
		if (!done && !conflict) return
		// Les originaux des partitions, eux, se relisent. Refusée : quelqu'un vient d'enregistrer.
		const refused = !!conflict
		await openDocument(documentId)
		if (refused) saveError = 'Quelqu’un vient de modifier la feuille : la voici. L’ancienne version n’a pas été rétablie.'
		// La page garde la feuille d'avant : changer d'onglet la remontrerait.
		if (embedded) await invalidateAll()
	}

	async function deleteDocument() {
		if (!documentId || deleting) return
		const confirmed = await ask({
			level: 'danger',
			title: 'Supprimer cette feuille ?',
			message: `« ${documentTitle} » sera supprimée avec tous ses blocs, les partitions importées et ses versions précédentes${songId ? ', pour tout le groupe. Les paroles et accords de la fiche du morceau restent' : ''}. Cette action est irréversible.`,
			confirmLabel: 'Supprimer la feuille'
		})
		if (!confirmed) return
		deleting = true
		try {
			await apiJson(await fetch(`/api/score-documents/${documentId}`, { method: 'DELETE' }))
			documents = documents.filter((item) => item.id !== documentId)
			resetToStart()
			markSaved()
			if (songId) { toReading(); return }
			mode = 'edit'
			if (documents.length) await openDocument(documents[0].id)
		} catch (error) { saveError = error instanceof Error ? error.message : 'Suppression impossible.' }
		finally { deleting = false }
	}

	// Reprendre la fiche dans une feuille déjà commencée : les deux ne se synchronisent
	// pas, et la fiche a pu être complétée depuis.
	function insertSongFields() {
		const id = newBlockId()
		const fromSong = songFieldBlocks(id)
		if (!fromSong.blocks.length) return
		const index = Math.max(0, blocks.findIndex((block) => block.id === selectedId) + 1)
		blocks = [...blocks.slice(0, index), ...fromSong.blocks, ...blocks.slice(index)]
		blockContent = { ...blockContent, ...fromSong.contents }
		selectedId = id; selectedNoteIndex = null; transpose = 0
	}

	// La grille du morceau, écrite en mesures : il ne reste que les paroles à poser. La référence du
	// groupe d'abord, sinon ce que ses prises ont en commun.
	let gridBusy = $state(false)
	let gridError = $state<string | null>(null)
	async function insertGrid() {
		gridBusy = true; gridError = null
		try {
			const reference: SongReference | null = await apiJson(await fetch(`/api/songs/${songId}/grid`))
			const grid = reference ? showSongGrid(reference.grid)
				: ((await apiJson(await fetch(`/api/songs/${songId}/takes-grid`))) as SongTakesState).common?.grid
			if (!grid) { gridError = 'Ce morceau n’a pas encore de grille. Sur sa page, onglet « Feuille », « Grille d’après les prises » en tire une.'; return }
			const id = newBlockId()
			// Une feuille neuve s'ouvre sur un bloc vide : la grille prend sa place.
			const kept = documentId ? blocks : blocks.filter((block) => blockContent[block.id]?.trim())
			const index = Math.max(0, kept.findIndex((block) => block.id === selectedId) + 1)
			blocks = [...kept.slice(0, index), { id, type: 'chordpro', label: 'Feuille en mesures' }, ...kept.slice(index)]
			blockContent = { ...blockContent, [id]: gridToChordPro(grid) }
			selectedId = id; selectedNoteIndex = null; transpose = 0
		} catch (error) { gridError = error instanceof Error ? error.message : 'Grille illisible.' }
		finally { gridBusy = false }
	}

	async function importChordPro(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0]
		if (chordFileInput) chordFileInput.value = ''
		if (!file) return
		if (file.size > 1024 * 1024) { importError = 'Le fichier ChordPro dépasse 1 Mo.'; return }
		const source = (await file.text()).replace(/^\uFEFF/, '')
		const id = newBlockId()
		const index = Math.max(0, blocks.findIndex((block) => block.id === selectedId) + 1)
		const label = chordProTitle(source) || file.name.replace(/\.(cho|chordpro|pro|txt)$/i, '') || 'Paroles et accords'
		blocks = [...blocks.slice(0, index), { id, type: 'chordpro', label }, ...blocks.slice(index)]
		blockContent = { ...blockContent, [id]: source }
		selectedId = id; transpose = 0; importError = null
	}

	function abcTarget(node: HTMLElement, block: Block) {
		abcTargets.set(block.id, node)
		if (renderAbc) drawAbc(node, block.id, blockContent[block.id] ?? '')
		// Passer de la lecture à l'édition remonte un nouveau conteneur pour le même bloc :
		// l'ancien ne doit pas emporter l'entrée du nouveau en partant.
		return { destroy: () => { if (abcTargets.get(block.id) === node) abcTargets.delete(block.id) } }
	}

	function contentRepeatsBlockLabel(block: Block, source: string): boolean {
		if (!block.label.trim()) return false
		const title = block.type === 'chordpro'
			? parseChordPro(source).find((line) => line.kind !== 'empty')
			: source.match(/^T:\s*(.+?)\s*$/m)?.[1]
		const heading = typeof title === 'string' ? title : title?.kind === 'section' ? title.label : null
		const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr')
		return heading !== null && normalize(heading) === normalize(block.label)
	}

	function drawAbc(target: HTMLElement, blockId: number, source: string) {
		if (!renderAbc) return
		try {
			abcErrorMap.delete(blockId); abcErrors = Object.fromEntries(abcErrorMap)
			target.replaceChildren()
			renderAbc(target, source, {
				responsive: 'resize', oneSvgPerLine: true, add_classes: true, staffwidth: 650, paddingtop: 8, paddingbottom: 8,
				// En lecture, la partition suit la transposition des accords ; l'aperçu
				// d'édition montre toujours la source telle qu'elle est.
				visualTranspose: mode === 'read' ? readTranspose : 0,
				// La gravure prend la couleur du texte : elle suit le thème sombre du pupitre
				// sans être redessinée.
				foregroundColor: 'currentColor'
			})
			const firstSystem = target.firstElementChild
			const block = blocks.find((item) => item.id === blockId)
			if (firstSystem && block && !contentRepeatsBlockLabel(block, source)) {
				const caption = document.createElement('div')
				caption.className = 'print-score-caption'
				caption.textContent = block.label || 'Mini-partition'
				firstSystem.prepend(caption)
			}
		} catch {
			abcErrorMap.set(blockId, 'Cette mini-partition ABC ne peut pas être lue.')
			abcErrors = Object.fromEntries(abcErrorMap)
		}
	}

	function add(type: 'chordpro' | 'notation') {
		const id = newBlockId()
		const index = Math.max(0, blocks.findIndex((block) => block.id === selectedId) + 1)
		const block: Block = type === 'chordpro'
			? { id, type, label: 'Nouvelle section' }
			: { id, type, label: 'Nouvelle mini-partition' }
		const source = type === 'chordpro'
			? `{comment: Nouvelle section}\n[Dm]Écris ici les paroles et les [Bb]accords.`
			: `X:1\nT:Mini-partition\nM:4/4\nL:1/8\nK:C\n"C" C2 D2 E2 G2 |]`
		blocks = [...blocks.slice(0, index), block, ...blocks.slice(index)]
		blockContent = { ...blockContent, [id]: source }
		selectedId = id; selectedNoteIndex = null; transpose = 0
	}

	function updateBlock(change: Pick<Block, 'label'>) {
		blocks = blocks.map((block) => block.id === selectedId ? { ...block, ...change } : block)
	}

	function updateSource(source: string) { blockContent = { ...blockContent, [selectedId]: source } }

	function move(direction: -1 | 1) {
		const index = blocks.findIndex((block) => block.id === selectedId)
		const destination = index + direction
		if (destination < 0 || destination >= blocks.length) return
		const next = [...blocks]; [next[index], next[destination]] = [next[destination], next[index]]; blocks = next
	}

	function remove() {
		if (blocks.length === 1) return
		const index = blocks.findIndex((block) => block.id === selectedId)
		blocks = blocks.filter((block) => block.id !== selectedId)
		const nextContent = { ...blockContent }; delete nextContent[selectedId]; blockContent = nextContent
		const nextAssets = { ...notationAssets }; delete nextAssets[selectedId]; notationAssets = nextAssets
		selectedId = blocks[Math.max(0, index - 1)].id; transpose = 0
	}

	async function printDocument() {
		// L'impression est toujours basée sur la vue lisible, jamais sur les sources brutes.
		previewMode = 'rendered'
		if (!renderAbc && !notationLoadError) await loadAbc()
		await tick()
		window.print()
	}

	function loadStagePrefs() {
		try {
			stageDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
			const prefs = JSON.parse(localStorage.getItem(STAGE_PREFS_KEY) ?? '{}') as { scale?: unknown; speed?: unknown; dark?: unknown; view?: unknown; columns?: unknown }
			if (typeof prefs.dark === 'boolean') stageDark = prefs.dark
			if (Number.isInteger(prefs.columns) && (prefs.columns as number) >= 1 && (prefs.columns as number) <= MAX_COLUMNS) sheetColumns = prefs.columns as number
			if (prefs.view === 'lyrics' || prefs.view === 'chords') sheetView = prefs.view
			if (Number.isInteger(prefs.scale) && STAGE_SCALES[prefs.scale as number] !== undefined) scaleIndex = prefs.scale as number
			if (Number.isInteger(prefs.speed) && STAGE_SPEEDS[prefs.speed as number] !== undefined) speedIndex = prefs.speed as number
		} catch { /* navigation privée : les réglages par défaut suffisent */ }
	}

	// La distance au pupitre est celle du musicien, pas de la feuille : un réglage pour toutes.
	function saveStagePrefs() {
		try { localStorage.setItem(STAGE_PREFS_KEY, JSON.stringify({ scale: scaleIndex, speed: speedIndex, dark: stageDark, view: sheetView, columns: sheetColumns })) } catch { /* idem */ }
	}

	async function acquireStageWakeLock() {
		if (!('wakeLock' in navigator)) { stageWakeLockOk = false; return }
		try {
			stageWakeLock = await navigator.wakeLock.request('screen')
			stageWakeLockOk = true
		} catch { stageWakeLockOk = false }
	}

	let pageScroll = 0
	async function openStage() {
		playOpen = false
		pageScroll = window.scrollY
		stage = true
		scrolling = false
		// Par défaut à chaque ouverture : une vitesse choisie à la main vaut pour une
		// interprétation, la durée de référence pour le morceau.
		autoSpeed = Boolean(songDuration)
		await tick()
		stageScroller?.focus({ preventScroll: true })
		void acquireStageWakeLock()
		// Sans plein écran (iPhone), le pupitre couvre quand même toute la fenêtre.
		try { await stageEl?.requestFullscreen?.() } catch { /* refusé : la superposition suffit */ }
	}

	function closeStage() {
		stage = false
		scrolling = false
		stageWakeLock?.release().catch(() => {})
		stageWakeLock = null
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
	}

	/** Le pupitre prend la place de la feuille : la page raccourcit, et perdrait l'endroit où l'on était. */
	async function leaveStage() {
		closeStage()
		await tick()
		window.scrollTo({ top: pageScroll, behavior: 'instant' })
	}

	function changeColumns(value: string) {
		const n = Number(value)
		sheetColumns = Number.isInteger(n) && n >= 1 && n <= MAX_COLUMNS ? n : 1
		// Un autre axe de lecture : la position d'avant ne veut plus rien dire.
		scrolling = false
		stageScroller?.scrollTo({ left: 0, top: 0 })
		saveStagePrefs()
	}

	function changeView(view: string) {
		sheetView = view === 'lyrics' || view === 'chords' ? view : 'all'
		saveStagePrefs()
	}

	// Un bloc à qui la vue n'a rien laissé à lire disparaît, titre compris : en paroles,
	// les mini-partitions (presque toujours instrumentales) et les grilles d'accords.
	function shownInView(block: Block, view: SheetView) {
		if (view === 'all') return true
		if (block.type === 'notation') return view === 'chords'
		const source = blockContent[block.id] ?? ''
		return view === 'lyrics' ? lyricLines(source).some((line) => line.kind === 'lyrics') : chordRows(source).some((row) => row.kind === 'chords')
	}

	function toggleDark() {
		stageDark = !stageDark
		saveStagePrefs()
	}

	function zoom(direction: -1 | 1) {
		scaleIndex = Math.min(STAGE_SCALES.length - 1, Math.max(0, scaleIndex + direction))
		saveStagePrefs()
	}

	// Mesures des colonnes du pupitre : largeur d'un pas (colonne + gouttière), place du
	// premier pixel de texte, hauteur d'une colonne, nombre de colonnes que la feuille remplit.
	function columnMetrics(scroller: HTMLElement) {
		const sheet = scroller.firstElementChild as HTMLElement | null
		if (!sheet) return null
		const style = getComputedStyle(sheet)
		const gap = parseFloat(style.columnGap) || 0
		const padLeft = parseFloat(style.paddingLeft) || 0
		const inner = sheet.clientWidth - padLeft - (parseFloat(style.paddingRight) || 0)
		const stride = (inner - (sheetColumns - 1) * gap) / sheetColumns + gap
		const height = sheet.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0)
		if (stride <= 0 || height <= 0) return null
		const total = Math.max(sheetColumns, Math.round((scroller.scrollWidth - padLeft + gap) / stride))
		return { stride, height, total }
	}

	function measureColumns() {
		const scroller = stageScroller
		const metrics = scroller && stagePaged ? columnMetrics(scroller) : null
		if (!scroller || !metrics) return
		stageColumnTotal = metrics.total
		stageColumn = Math.min(metrics.total, Math.round(scroller.scrollLeft / metrics.stride) + 1)
	}

	// Les colonnes se remplissent à l'ouverture, au zoom, au changement de vue ou de ton.
	$effect(() => {
		stage; sheetColumns; scaleIndex; effectiveView; readTranspose
		void tick().then(measureColumns)
	})

	function atStageEnd(scroller: HTMLElement) {
		return stagePaged
			? scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1
			: scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
	}

	// Le palier manuel est une vitesse de lecture à la verticale (px/s à la taille 1). En
	// colonnes, il devient le temps qu'on met à lire une colonne : la même vitesse, appliquée
	// à la hauteur d'une colonne — zoomer ne change pas le nombre de lignes lues à la minute.
	function manualRate(scroller: HTMLElement, speed: number) {
		const metrics = stagePaged ? columnMetrics(scroller) : null
		return metrics ? (speed * stageScale * metrics.stride) / metrics.height : speed * stageScale
	}

	// Pixels par seconde, sur l'axe de lecture. En automatique, toute la feuille défile sur la
	// durée du morceau ; relue à chaque image, elle suit une gravure ABC arrivée en retard ou
	// un zoom. En colonnes, une colonne quitte l'écran quand le temps de la lire est écoulé
	// (durée / nombre de colonnes) : les dernières restent à l'écran pour être lues.
	function scrollRate(scroller: HTMLElement) {
		if (autoSpeed && songDuration) {
			const metrics = stagePaged ? columnMetrics(scroller) : null
			if (metrics) return (metrics.stride * metrics.total) / songDuration
			return Math.max(0, scroller.scrollHeight - scroller.clientHeight) / songDuration
		}
		return manualRate(scroller, STAGE_SPEEDS[speedIndex])
	}

	function changeSpeed(direction: -1 | 1) {
		if (autoSpeed && stageScroller) {
			// Quitter l'automatique pour le palier juste au-dessus ou au-dessous de lui : le
			// groupe joue un peu plus vite ou plus lentement que la référence.
			const rate = scrollRate(stageScroller)
			const levels = STAGE_SPEEDS.map((speed) => manualRate(stageScroller!, speed))
			const index = direction === 1 ? levels.findIndex((level) => level > rate) : levels.findLastIndex((level) => level < rate)
			speedIndex = index === -1 ? (direction === 1 ? levels.length - 1 : 0) : index
			autoSpeed = false
		} else {
			speedIndex = Math.min(STAGE_SPEEDS.length - 1, Math.max(0, speedIndex + direction))
		}
		saveStagePrefs()
	}

	function toggleScroll() {
		const scroller = stageScroller
		// Relancé en bas de la feuille, le défilement repart du début : c'est le morceau suivant.
		if (!scrolling && scroller && atStageEnd(scroller)) {
			if (stagePaged) scroller.scrollLeft = 0
			else scroller.scrollTop = 0
		}
		scrolling = !scrolling
	}

	// Écouteurs passifs : retenir le défilement ne doit pas retarder le geste du doigt.
	function holdOnTouch(node: HTMLElement) {
		const hold = () => { stageHeld = true }
		const release = () => { stageHeld = false }
		node.addEventListener('touchstart', hold, { passive: true })
		node.addEventListener('touchend', release)
		node.addEventListener('touchcancel', release)
		return {
			destroy: () => {
				node.removeEventListener('touchstart', hold)
				node.removeEventListener('touchend', release)
				node.removeEventListener('touchcancel', release)
				stageHeld = false
			}
		}
	}

	// Une page ne recouvre pas tout l'écran : la dernière ligne lue reste en haut.
	// En colonnes, la page est l'écran moins une colonne : la dernière colonne lue reste à gauche.
	function turnPage(direction: -1 | 1) {
		const scroller = stageScroller
		if (!scroller) return
		const metrics = stagePaged ? columnMetrics(scroller) : null
		if (metrics) scroller.scrollBy({ left: direction * Math.max(1, sheetColumns - 1) * metrics.stride, behavior: scrollBehavior() })
		else scroller.scrollBy({ top: direction * scroller.clientHeight * 0.85, behavior: scrollBehavior() })
	}

	// Les pédales de tourne-page Bluetooth envoient des flèches ou PageDown/PageUp.
	function onStageKeydown(event: KeyboardEvent) {
		if (!stage || event.altKey || event.ctrlKey || event.metaKey) return
		if (event.key === 'Escape') { event.preventDefault(); void leaveStage(); return }
		const target = event.target as HTMLElement
		if (target.closest('select, input, textarea')) return
		if (event.key === ' ') {
			if (target.closest('button')) return
			event.preventDefault(); toggleScroll()
		} else if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); turnPage(1) }
		else if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); turnPage(-1) }
		else if (event.key === '+' || event.key === '=') zoom(1)
		else if (event.key === '-') zoom(-1)
	}

	function plainTextDocument() {
		return blocks
			.map((block, index) => `--- ${index + 1}. ${block.label || 'Sans titre'} — ${block.type === 'chordpro' ? 'ChordPro' : 'ABC'} ---\n${blockContent[block.id] ?? ''}`)
			.join('\n\n')
	}


	function tokens(source: string): Token[] {
		const result: Token[] = []; let position = 0; let chord: string | null = null
		for (const match of source.matchAll(/\[([^\]]+)\]/g)) {
			const text = source.slice(position, match.index)
			if (text || chord) result.push({ chord, text })
			chord = match[1]; position = (match.index ?? 0) + match[0].length
		}
		const tail = source.slice(position)
		if (tail || chord) result.push({ chord, text: tail })
		return result.length ? result : [{ chord: null, text: source }]
	}

	function getChords(source: string) { return [...new Set([...source.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]).filter((chord) => !chord.startsWith('*')))] }

	function transposed(chord: string, semitones = transpose) {
		if (!semitones || chord === 'N.C.' || chord === 'NC') return chord
		const flat = chord.includes('b') && !chord.includes('#')
		return chord.replace(/(^|\/)([A-G])([#b]?)/g, (whole, prefix: string, root: string, accidental: string) => {
			const index = noteIndex[`${root}${accidental}`]
			return index === undefined ? whole : `${prefix}${(flat ? flats : sharps)[(index + semitones + 120) % 12]}`
		})
	}

	function getNotationTokens(source: string) {
		const keyLine = source.search(/^K:.*$/m)
		const newline = source.indexOf('\n', keyLine)
		const start = keyLine < 0 ? 0 : newline < 0 ? source.length : newline + 1
		const body = source.slice(start)
		// Les accords entre guillemets, paroles, commentaires et champs ABC ne sont pas des notes.
		const pattern = /"[^"]*"|\[[^\]]+\]|%[^\n]*|^(?:[A-Za-z]:|%%)[^\n]*|(?<note>(?:\^\^|__|[\^_=])?[A-Ga-g][,']*(?:\d+\/\d+|\d+|\/\d+|\/+)?|[zx](?:\d+\/\d+|\d+|\/\d+|\/+)?|:\||\|:|\|\]|\|\||\|)/gm
		return [...body.matchAll(pattern)]
			.filter((match) => match.groups?.note)
			.map((match) => ({ text: match[0], start: start + (match.index ?? 0), end: start + (match.index ?? 0) + match[0].length }))
	}

	function headerValue(key: string) { return selectedSource.match(new RegExp(`^${key}:(.*)$`, 'm'))?.[1]?.trim() ?? '' }
	function setHeader(key: string, value: string) {
		const pattern = new RegExp(`^${key}:.*$`, 'm')
		updateSource(pattern.test(selectedSource) ? selectedSource.replace(pattern, `${key}:${value}`) : `${key}:${value}\n${selectedSource}`)
	}
	function editNote(value: string) {
		const token = selectedNoteIndex === null ? null : notationTokens[selectedNoteIndex]
		if (token) {
			updateSource(`${selectedSource.slice(0, token.start)}${value}${selectedSource.slice(token.end)}`)
		} else {
			const finalBar = selectedSource.match(/\s*\|\]\s*$/)
			const body = finalBar ? selectedSource.slice(0, finalBar.index) : selectedSource
			const separator = body.endsWith(' ') || body.endsWith('\n') ? '' : ' '
			updateSource(`${body}${separator}${value}${finalBar ? ` ${finalBar[0].trim()}` : ''}`)
			selectedNoteIndex = null
		}
	}
	function selectedNoteParts() {
		const token = selectedNoteIndex === null ? '' : notationTokens[selectedNoteIndex]?.text ?? ''
		const match = token.match(/^(\^\^|__|[\^_=])?([A-Ga-gzx])([,']*)(.*)$/)
		return match ? { accidental: match[1] ?? '', pitch: match[2], octave: match[3], duration: match[4] } : null
	}
	function changeNotePart(part: 'accidental' | 'pitch' | 'octave' | 'duration', value: string) {
		const current = selectedNoteParts()
		if (!current) return
		editNote(`${part === 'accidental' ? value : current.accidental}${part === 'pitch' ? value : current.pitch}${part === 'octave' ? value : current.octave}${part === 'duration' ? value : current.duration}`)
	}
	function appendNote(value: string) { selectedNoteIndex = null; editNote(value) }
	function onNoteKeydown(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			const direction = event.key === 'ArrowRight' ? 1 : -1
			let index = selectedNoteIndex ?? (direction === 1 ? -1 : notationTokens.length)
			while (index + direction >= 0 && index + direction < notationTokens.length) {
				index += direction
				if (moveAbcPitch(notationTokens[index].text, 1) !== null) {
					event.preventDefault()
					selectedNoteIndex = index
					const list = event.currentTarget as HTMLDivElement
					list.querySelectorAll<HTMLButtonElement>('button')[index]?.focus()
					return
				}
			}
			event.preventDefault()
			return
		}
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
		const token = selectedNoteIndex === null ? null : notationTokens[selectedNoteIndex]
		const moved = token ? moveAbcPitch(token.text, event.key === 'ArrowUp' ? 1 : -1) : null
		if (!moved) return
		event.preventDefault()
		editNote(moved)
	}
	function removeNote() {
		const token = selectedNoteIndex === null ? null : notationTokens[selectedNoteIndex]
		if (!token) return
		updateSource(`${selectedSource.slice(0, token.start)}${selectedSource.slice(token.end)}`)
		selectedNoteIndex = null
	}

	function applyTranspose() {
		if (!selected || selected.type !== 'chordpro' || !transpose) return
		updateSource(selectedSource.replace(/\[([^\]]+)\]/g, (_all, chord: string) => `[${chord.startsWith('*') ? chord : transposed(measured?.shapes.names[chord] ?? chord)}]`))
		transpose = 0
	}

	/**
	 * Remplace `from`–`to` par `text` dans la source, puis sélectionne `caret` (relatif au
	 * texte inséré). `insertText` passe par l'historique du navigateur : Ctrl+Z défait un
	 * raccourci comme une frappe, là où réécrire la valeur effacerait tout l'historique.
	 */
	function insertInEditor(text: string, from: number, to: number, caret: [number, number] = [text.length, text.length]) {
		if (!editor) return
		editor.focus()
		editor.setSelectionRange(from, to)
		if (!document.execCommand('insertText', false, text)) {
			editor.setRangeText(text, from, to, 'end')
			updateSource(editor.value)
		}
		editor.setSelectionRange(from + caret[0], from + caret[1])
	}

	function insertChord(chord: string) {
		if (!editor) return
		insertInEditor(`[${chord}]`, editor.selectionStart, editor.selectionEnd)
	}

	/** Corrige partout un accord de la feuille : son nom, sa position. */
	function fixChord(symbol: string, fix: ChordFix) {
		if (!measured) return
		const written = blocks.filter((block) => block.type === 'chordpro')
		const before = written.map((block) => blockContent[block.id] ?? '')
		correctChord(before, measured, symbol, fix)?.forEach((after, i) => {
			const { id } = written[i]
			if (after === before[i]) return
			if (id !== selectedId || !editor) { blockContent = { ...blockContent, [id]: after }; return }
			// Par le champ, pour que Ctrl+Z le défasse, mais sans y emmener la page ni ouvrir le clavier. Il
			// réécrit les fins de ligne : c'est dans son texte qu'on cherche ce qui change.
			const [from, to] = [editor.value, after.replace(/\r\n?/g, '\n')]
			let head = 0
			while (head < from.length && from[head] === to[head]) head++
			let tail = 0
			while (tail < Math.min(from.length, to.length) - head && from.at(-1 - tail) === to.at(-1 - tail)) tail++
			const { scrollY } = window
			insertInEditor(to.slice(head, to.length - tail), head, from.length - tail)
			editor.blur()
			window.scrollTo({ top: scrollY, behavior: 'instant' })
		})
	}

	// Les directives qui se tapent mal, au téléphone surtout, où accolades et crochets
	// sont sous deux niveaux de clavier. Seulement celles que le rendu distingue.
	const SECTION_SNIPPETS = [
		{ name: 'verse', label: 'Couplet' },
		{ name: 'chorus', label: 'Refrain' },
		{ name: 'bridge', label: 'Pont' }
	] as const

	// Une directive tient une ligne entière : posée au curseur, elle couperait une ligne de
	// paroles en deux, ou une autre directive. Début de ligne s'il y est, fin sinon.
	function lineBoundary(value: string, at: number) {
		if (at === 0 || value[at - 1] === '\n') return at
		const end = value.indexOf('\n', at)
		return end === -1 ? value.length : end
	}

	// Les lignes sélectionnées sont entourées en entier ; sans sélection, une section vide
	// s'ouvre sur sa propre ligne, curseur dedans.
	function wrapSection(name: (typeof SECTION_SNIPPETS)[number]['name']) {
		if (!editor) return
		const value = editor.value
		const open = `{start_of_${name}}`, close = `{end_of_${name}}`
		const { selectionStart, selectionEnd } = editor
		if (selectionStart !== selectionEnd) {
			const from = value.lastIndexOf('\n', selectionStart - 1) + 1
			// Une sélection qui finit en début de ligne n'emporte pas la ligne suivante.
			const lastLineEnd = value.indexOf('\n', value[selectionEnd - 1] === '\n' ? selectionEnd - 1 : selectionEnd)
			const to = lastLineEnd === -1 ? value.length : lastLineEnd
			insertInEditor(`${open}\n${value.slice(from, to)}\n${close}`, from, to)
			return
		}
		const at = lineBoundary(value, selectionStart)
		const before = at > 0 && value[at - 1] !== '\n' ? '\n' : ''
		const after = at < value.length && value[at] !== '\n' ? '\n' : ''
		const caret = before.length + open.length + 1
		insertInEditor(`${before}${open}\n\n${close}${after}`, at, at, [caret, caret])
	}

	// Une directive d'une ligne (titre de section, rappel du refrain), posée sur sa propre
	// ligne ; `placeholder` est sélectionné, pour être remplacé à la frappe.
	function insertDirective(directive: string, placeholder = '') {
		if (!editor) return
		const value = editor.value
		const at = lineBoundary(value, editor.selectionStart)
		const before = at > 0 && value[at - 1] !== '\n' ? '\n' : ''
		const after = at < value.length && value[at] !== '\n' ? '\n' : ''
		const text = placeholder ? `${before}{${directive}: ${placeholder}}${after}` : `${before}{${directive}}${after}`
		const start = placeholder ? before.length + directive.length + 3 : text.length - after.length
		insertInEditor(text, at, at, [start, start + placeholder.length])
	}

	// Sans sélection, des crochets vides, curseur entre les deux ; avec, l'accord sélectionné.
	function insertChordBrackets() {
		if (!editor) return
		const { selectionStart, selectionEnd, value } = editor
		const chord = value.slice(selectionStart, selectionEnd)
		insertInEditor(`[${chord}]`, selectionStart, selectionEnd, chord ? undefined : [1, 1])
	}
</script>

{#snippet viewSelect()}
	<label class="read-transpose" title="Pour la lecture et l’impression : la feuille enregistrée ne change pas">
		Afficher <select value={sheetView} onchange={(event) => changeView(event.currentTarget.value)}><option value="all">Tout</option><option value="lyrics">Paroles</option><option value="chords">Accords</option></select>
	</label>
{/snippet}

<!-- Un maximum, pas une promesse : la largeur d'une colonne a un plancher (voir `.multi`), un
     téléphone en garde donc une ou deux quel que soit le choix. -->
{#snippet columnsSelect()}
	<label class="read-transpose" title="Pour la lecture, le pupitre et l’impression : la feuille enregistrée ne change pas">
		Colonnes <select value={sheetColumns} onchange={(event) => changeColumns(event.currentTarget.value)}>{#each [1, 2, 3, 4] as n}<option value={n}>{n}</option>{/each}</select>
	</label>
{/snippet}

{#snippet transposeOptions()}
	{#each [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] as step}<option value={step}>{step > 0 ? `+${step}` : step < 0 ? `−${-step}` : '0'}</option>{/each}
{/snippet}

<!-- Une ligne de mesures ; vide, la mesure garde l'accord d'avant. -->
{#snippet barRow(bars: string[][], semitones: number)}
	{#each bars as bar}<span class="bar-cell">{#each bar as chord}<span>{transposed(chord, semitones)}</span>{:else}<span class="held" aria-label="même accord">%</span>{/each}</span>{/each}
{/snippet}

<!-- Les blocs mis en forme, communs à la lecture et à l'aperçu d'édition. -->
{#snippet renderedBlocks(reading: boolean)}
	{@const view = reading ? effectiveView : 'all'}
	{#each blocks.filter((block) => shownInView(block, view)) as block (block.id)}
		<section class="rendered" class:notation={block.type === 'notation'}>
			{#if !contentRepeatsBlockLabel(block, blockContent[block.id] ?? '')}<div class="caption"><strong>{block.label || 'Sans titre'}</strong></div>{/if}
			{#if block.type === 'chordpro' && view === 'lyrics'}
				<div class="chart">
					{#each chartSections(lyricLines(chartSource(block.id))) as section}
						<div class="chart-section">
							{#if section.heading !== null}<h3>{section.heading}</h3>{/if}
							{#each section.lines as line}
								{#if line.kind === 'lyrics'}<p class="chart-line lyrics-line">{line.text}</p>
								{:else}<div class="space"></div>{/if}
							{/each}
						</div>
					{/each}
				</div>
			{:else if block.type === 'chordpro' && view === 'chords'}
				<div class="chart">
					{#each chartSections(chordRows(chartSource(block.id))) as section}
						<div class="chart-section">
							{#if section.heading !== null}<h3>{section.heading}</h3>{/if}
							{#each section.lines as row}
								{#if row.kind === 'chords'}<p class="chord-row">{#if row.bars}{@render barRow(row.bars, readTranspose)}{:else}{#each row.chords as chord}<span class="chord-cell">{transposed(chord, readTranspose)}</span>{/each}{/if}{#if row.repeat > 1}<span class="chord-repeat" aria-label="{row.repeat} fois">×{row.repeat}</span>{/if}</p>
								{:else}<div class="space"></div>{/if}
							{/each}
						</div>
					{/each}
				</div>
			{:else if block.type === 'chordpro'}
				{@const inBars = isMeasured(blockContent[block.id] ?? '')}
				{@const chartLines = parseChordPro(chartSource(block.id))}
				<div class="chart" class:in-bars={inBars}>
					{#each chartSections(inBars ? collapseEmpty(chartLines) : chartLines) as section}
						<div class="chart-section">
							{#if section.heading !== null}<h3>{section.heading}</h3>{/if}
							{#each section.lines as line}
								{#if line.kind === 'line' && inBars && line.source.includes('|') && !line.source.replace(/\[[^\]]*\]|[|\s]/g, '')}
									<!-- Des mesures sans paroles : une rangée d'accords, barres comprises. -->
									<p class="chord-row">{@render barRow(lineBars(line.source) ?? [], reading ? readTranspose : block.id === selectedId ? transpose : 0)}</p>
								{:else if line.kind === 'line'}
									{@const lineTokens = tokens(line.source).map((token) => (inBars ? { ...token, text: withoutBars(token.text) } : token)).filter((token, k) => k || token.chord || token.text.trim())}
									<!-- Sur papier, une ligne sans accord ne garde pas sa rangée d'accords vide (@media print). -->
									<p class="chart-line" class:unchorded={!lineTokens.some((token) => token.chord)}>{#each lineTokens as token}<span class="token"><span class="chord">{token.chord ? transposed(token.chord, reading ? readTranspose : block.id === selectedId ? transpose : 0) : ' '}</span><span class="lyric">{token.text || ' '}</span></span>{/each}</p>
								{:else}<div class="space"></div>{/if}
							{/each}
						</div>
					{/each}
				</div>
			{:else}
				{#if abcErrors[block.id]}<p class="abc-error">{abcErrors[block.id]}</p>{/if}
				<p class="score-scroll-hint">Glisse horizontalement pour lire la partition.</p>
				<div class="abc-output" use:abcTarget={block}></div>
			{/if}
		</section>
	{/each}
{/snippet}

<svelte:window onkeydown={onStageKeydown} />

{#if stage}
	<!-- Remplace la page de lecture plutôt que de s'y superposer : un bloc ABC n'a qu'un
	     conteneur de gravure à la fois (abcTargets). -->
	<div class="stage" class:stage-dark={stageDark} bind:this={stageEl} style:--stage-scale={stageScale} role="dialog" aria-modal="true" aria-label="Pupitre — {documentTitle}">
		<div class="stage-bar">
			<button class="btn btn-ghost btn-sm" onclick={leaveStage} title="Échap"><Icon name="close" /> Quitter</button>
			<strong class="stage-title">{documentTitle}</strong>
			<div class="stage-controls">
				<div class="stage-group" role="group" aria-label="Taille du texte">
					<button class="btn btn-secondary btn-sm" onclick={() => zoom(-1)} disabled={scaleIndex === 0} aria-label="Réduire le texte" title="Réduire le texte (−)">A−</button>
					<button class="btn btn-secondary btn-sm" onclick={() => zoom(1)} disabled={scaleIndex === STAGE_SCALES.length - 1} aria-label="Agrandir le texte" title="Agrandir le texte (+)">A+</button>
					<button class="btn btn-secondary btn-sm stage-toggle" onclick={toggleDark} aria-pressed={stageDark} title="Texte clair sur fond sombre">Sombre</button>
				</div>
				{#if hasChords}{@render viewSelect()}{/if}{@render columnsSelect()}
				{#if canTranspose}
					<label class="read-transpose">Transposer <select bind:value={readTranspose}>{@render transposeOptions()}</select></label>
				{/if}
				{#if metronome}<MetronomeControl {metronome} small />{/if}
				<div class="stage-group" role="group" aria-label="Défilement automatique">
					<button class="btn btn-primary btn-sm stage-play" onclick={toggleScroll} aria-pressed={scrolling} title="Espace"><Icon name={scrolling ? 'pause' : 'play'} /> {scrolling ? 'Pause' : 'Défiler'}</button>
					{#if songDuration}
						<button class="btn btn-secondary btn-sm stage-auto" onclick={() => { autoSpeed = true }} aria-pressed={autoSpeed} title="Défiler sur la durée de référence du morceau ({formatTimecode(songDuration)})">Auto</button>
					{/if}
					<button class="btn btn-secondary btn-sm" onclick={() => changeSpeed(-1)} disabled={!autoSpeed && speedIndex === 0} aria-label="Défiler plus lentement" title="Plus lent">−</button>
					<span class="stage-speed" aria-live="polite">{#if autoSpeed && songDuration}<span title="Toute la feuille défile en {formatTimecode(songDuration)}, la durée de référence du morceau">{formatTimecode(songDuration)}</span>{:else}Vitesse {speedIndex + 1}{/if}</span>
					<button class="btn btn-secondary btn-sm" onclick={() => changeSpeed(1)} disabled={!autoSpeed && speedIndex === STAGE_SPEEDS.length - 1} aria-label="Défiler plus vite" title="Plus vite">+</button>
					{#if stagePaged}<span class="stage-speed" aria-live="off" title="Colonnes visibles, sur le total de la feuille">Col. {stageColumn}{sheetColumns > 1 ? `–${Math.min(stageColumn + sheetColumns - 1, stageColumnTotal)}` : ''} / {stageColumnTotal}</span>{/if}
				</div>
			</div>
		</div>
		{#if !stageWakeLockOk}<p class="stage-note">Ce navigateur ne permet pas de garder l’écran allumé : il peut se mettre en veille pendant la lecture.</p>{/if}
		<div
			class="stage-scroll"
			class:paged={stagePaged}
			onscroll={measureColumns}
			bind:this={stageScroller}
			tabindex="-1"
			use:holdOnTouch
		>
			<div class="stage-sheet" class:multi={sheetColumns > 1} class:paged={stagePaged} style:--sheet-cols={sheetColumns}>{@render renderedBlocks(true)}</div>
		</div>
	</div>
{:else if mode === 'read'}
	<svelte:element this={embedded ? 'section' : 'main'} class={['sheet', { 'page page-wide': !embedded }]} aria-label={embedded ? 'Feuille de répétition' : undefined} bind:this={root}>
		{@render breadcrumb?.()}
		{#if embedded}
			{#if documentId}
				<div class="sheet-band">
					<div class="sheet-head">
						<p class="sheet-updated" title={documentUpdatedAt ? formatDateTimeFull(viewing?.updated_at ?? documentUpdatedAt) : undefined}>{#if updatedLabel}{viewing ? 'Version enregistrée' : 'Modifiée'} {updatedLabel}{/if}</p>
						<div class="sheet-actions">
							{#if audioTakes && !viewing}
								<Menu bind:open={playOpen} --menu-min-width="17rem">
									{#snippet trigger(menu)}
										<button {...menu} type="button" class="btn btn-primary"><Icon name="play" /> Jouer <Icon name="chevron-down" size="0.9rem" /></button>
									{/snippet}
									<a class="menu-item" role="menuitem" href="/songs/{songId}/travail">
										<Icon name="headphones" />
										<span class="menu-item-text"><span class="menu-item-title">Avec une prise</span>
											<span class="menu-item-hint">{measured?.beats.length ? 'Paroles et accords suivent l’enregistrement' : 'Il faut d’abord l’écrire en mesures'}</span></span>
									</a>
									<button type="button" class="menu-item" role="menuitem" onclick={openStage}>
										<Icon name="fullscreen" />
										<span class="menu-item-text"><span class="menu-item-title">Sans prise</span>
											<span class="menu-item-hint">Au pupitre, en plein écran</span></span>
									</button>
								</Menu>
							{:else}
								<button type="button" class="btn btn-primary" onclick={openStage} title="Au pupitre, en plein écran"><Icon name="play" /> Jouer</button>
							{/if}
							{#if !viewing}<a class="btn btn-secondary edit-sheet" href="/songs/{songId}/partition?modifier"><Icon name="pencil" /> Modifier la feuille</a>{/if}
							<button type="button" class="btn btn-ghost btn-icon" onclick={printDocument} title="Imprimer / PDF" aria-label="Imprimer / PDF"><Icon name="printer" /></button>
						</div>
					</div>
					<div class="sheet-tools">
						{#if hasChords}{@render viewSelect()}{/if}{@render columnsSelect()}
						{#if canTranspose}
							<label class="read-transpose" title="Pour la lecture et l’impression : la feuille enregistrée ne change pas">
								Transposer <select bind:value={readTranspose}>{@render transposeOptions()}</select>
							</label>
						{/if}
						{#if metronome}<MetronomeControl {metronome} />{/if}
						{#if documentRevision > 1}<button type="button" class="btn-link btn-link-muted versions-link" onclick={() => (versionsOpen = true)}>Versions précédentes</button>{/if}
					</div>
				</div>
			{/if}
			<!-- Le papier n'a que faire des boutons : un titre, sa date, ses réglages. -->
			<header class="print-head">
				<h1>{documentTitle}</h1>
				{#if updatedLabel && documentUpdatedAt}<p class="sheet-updated">{viewing ? 'Version enregistrée' : 'Modifiée'} {updatedLabel}</p>{/if}
				{#if printSettings}<p class="print-settings">{printSettings}</p>{/if}
			</header>
		{:else}
		<header class="page-header sheet-header">
			<div>
				<p class="eyebrow">Feuille de répétition</p>
				<h1>{documentTitle}</h1>
				{#if updatedLabel && documentUpdatedAt}<p class="sheet-updated" title="Modifiée le {formatDateTimeFull(documentUpdatedAt)}">Modifiée {updatedLabel}</p>{/if}
				{#if printSettings}<p class="print-settings">{printSettings}</p>{/if}
			</div>
			<div class="page-actions">
				{#if documentId}
					{#if hasChords}{@render viewSelect()}{/if}{@render columnsSelect()}
					{#if canTranspose}
						<label class="read-transpose" title="Pour la lecture et l’impression : la feuille enregistrée ne change pas">
							Transposer <select bind:value={readTranspose}>{@render transposeOptions()}</select>
						</label>
					{/if}
					{#if metronome}<MetronomeControl {metronome} />{/if}
					<button class="btn btn-secondary" onclick={printDocument}><Icon name="printer" /> Imprimer / PDF</button>
					{#if documentRevision > 1}<button class="btn-link btn-link-muted" onclick={() => (versionsOpen = true)}>Versions précédentes</button>{/if}
					{#if !viewing}<button class="btn btn-secondary" onclick={startEditing}><Icon name="pencil" /> Modifier</button>{/if}
					<button class="btn btn-primary" onclick={openStage}><Icon name="fullscreen" /> Pupitre</button>
				{/if}
				{#if !songId}<button class="btn btn-secondary" onclick={newDocument}><Icon name="plus" /> Nouvelle feuille</button>{/if}
			</div>
		</header>
		{/if}
		{#if !songId && documents.length > 1}
			<div class="document-tools"><label>Document <select value={documentId ?? ''} onchange={(event) => { const id = Number(event.currentTarget.value); if (id) void openDocument(id) }}>{#each documents as document}<option value={document.id}>{document.title}</option>{/each}</select></label></div>
		{/if}
		{#if viewing}
			<div class="message-info choice" role="status">
				<p><strong>Tu relis une ancienne version</strong>, enregistrée {updatedLabel}. {viewingGap ? `${viewingGap} ligne${viewingGap > 1 ? 's' : ''} ${viewingGap > 1 ? 'diffèrent' : 'diffère'} de la feuille actuelle.` : 'Elle est identique à la feuille actuelle.'}</p>
				{#if viewingGap}<button class="btn btn-primary btn-sm" onclick={restoreVersion} disabled={saving}>{saving ? 'Sauvegarde…' : 'Rétablir cette version'}</button>{/if}
				<button class="btn btn-secondary btn-sm" onclick={closeVersion} disabled={saving}>Revenir à la feuille actuelle</button>
			</div>
		{/if}
		{#if saveError}<p class="message-error" role="alert">{saveError}</p>{/if}
		{#if notationLoadError}<p class="abc-error">{notationLoadError}</p>{/if}

		{#if documentId}
			<div class="sheet-body" class:multi={sheetColumns > 1} style:--sheet-cols={sheetColumns}>{@render renderedBlocks(true)}</div>
		{:else if loading}
			<p class="loading" role="status"><span class="spinner" aria-hidden="true"></span> Chargement…</p>
		{:else}
			<div class="sheet-empty">
				<p>Ce morceau n’a pas encore de feuille de répétition : les paroles avec les accords placés au-dessus, les sections dans l’ordre du morceau et, si besoin, quelques mesures de partition. Elle se lit ici et s’imprime.</p>
				{#if songLyrics?.trim() || songMusicNotes?.trim()}
					<p>Elle partira des {songLyrics?.trim() && songMusicNotes?.trim() ? 'paroles et des accords' : songLyrics?.trim() ? 'paroles' : 'accords'} déjà saisis dans la fiche du morceau.</p>
				{/if}
				{#if embedded}<a class="btn btn-primary" href="/songs/{songId}/partition?modifier"><Icon name="plus" /> Créer la feuille</a>
				{:else}<button class="btn btn-primary" onclick={startEditing}><Icon name="plus" /> Créer la feuille</button>{/if}
			</div>
		{/if}
	</svelte:element>
{:else}
	<main class="composer" aria-labelledby="composer-title">
		{@render breadcrumb?.()}
		<header class="page-header composer-header">
			<div>
				<p class="eyebrow">Feuille de répétition</p>
				<h1 id="composer-title">{documentId ? 'Modifier la feuille' : 'Créer la feuille'}</h1>
				<p class="intro">Assemble des sections de paroles et accords (ChordPro) et des mini-partitions dans l’ordre du morceau. Rien n’est appliqué avant « Enregistrer ».</p>
			</div>
			<div class="page-actions">
				{#if documentId && canDelete}<button class="btn btn-danger" onclick={deleteDocument} disabled={deleting || saving}>{deleting ? 'Suppression…' : 'Supprimer la feuille'}</button>{/if}
				{#if songId || documentId}<button class="btn btn-secondary" onclick={cancelEditing} disabled={saving}>Annuler</button>{/if}
				<button class="btn btn-primary" onclick={saveAndRead} disabled={saving || loading || !!conflict}>{saving ? 'Sauvegarde…' : 'Enregistrer'}</button>
			</div>
		</header>

		<div class="document-tools">
			{#if !songId}<label>Document <select value={documentId ?? ''} onchange={(event) => { const id = Number(event.currentTarget.value); if (id) void openDocument(id) }}><option value="">Nouvelle feuille</option>{#each documents as document}<option value={document.id}>{document.title}</option>{/each}</select></label>{/if}
			<label>Titre <input bind:value={documentTitle} maxlength="200" /></label>
			{#if saveError}<p class="message-error" role="alert">{saveError}</p>{/if}
		</div>
		{#if conflict}
			<div class="message-info choice" role="alert">
				<p><strong>{conflict.updated_by ?? 'Quelqu’un'} a enregistré cette feuille entre-temps.</strong> {conflictGap ? `${conflictGap} ligne${conflictGap > 1 ? 's' : ''} ${conflictGap > 1 ? 'diffèrent' : 'diffère'} de la tienne.` : 'Le texte est le même que le tien.'} Si tu gardes la tienne, la sienne restera dans les versions précédentes.</p>
				<button class="btn btn-secondary btn-sm" onclick={keepMine} disabled={saving}>Garder la mienne</button>
				<button class="btn btn-secondary btn-sm" onclick={takeTheirs} disabled={saving}>Prendre la sienne</button>
			</div>
		{/if}
		<div class="workspace">
			<aside class="block-list" aria-label="Blocs de la feuille">
				<div class="list-heading"><h2>Blocs</h2><span>{blocks.length}</span></div>
				<div class="blocks">{#each blocks as block, index (block.id)}<button class:selected={block.id === selectedId} class="block-card" onclick={() => { selectedId = block.id; selectedNoteIndex = null; transpose = 0 }}><span class="order">{index + 1}</span><span class="icon">{block.type === 'chordpro' ? 'Aa' : '𝄞'}</span><span class="block-copy"><strong>{block.label || 'Sans titre'}</strong><small>{block.type === 'chordpro' ? 'Paroles et accords' : 'Mini-partition'}</small></span></button>{/each}</div>
				<div class="add-buttons">
					<button class="btn btn-secondary btn-sm" onclick={() => add('chordpro')}><Icon name="plus" /> Paroles et accords</button>
					<button class="btn btn-secondary btn-sm" onclick={() => add('notation')}><Icon name="plus" /> Mini-partition vide</button>
					{#if songId && (songLyrics?.trim() || songMusicNotes?.trim())}
						<button class="btn btn-secondary btn-sm import-button" onclick={insertSongFields} title="Ajoute les paroles et les accords de la fiche du morceau, tels qu’ils y sont aujourd’hui">Reprendre la fiche du morceau</button>
					{/if}
					{#if songId}<button class="btn btn-secondary btn-sm import-button" onclick={insertGrid} disabled={gridBusy} title="Ajoute un bloc avec les sections, les mesures et les accords de la grille du morceau">{gridBusy ? 'Lecture de la grille…' : 'Partir de la grille'}</button>{/if}
					<button class="btn btn-secondary btn-sm import-button" onclick={() => chordFileInput?.click()}>Importer ChordPro</button>
					<button class="btn btn-secondary btn-sm import-button" onclick={chooseScoreFile} disabled={importInProgress}>{importInProgress ? 'Conversion…' : 'Importer MusicXML / MXL'}</button>
				</div>
				<input bind:this={chordFileInput} class="file-input" type="file" accept=".cho,.chordpro,.pro,.txt,text/plain" onchange={importChordPro} />
				<input bind:this={scoreFileInput} class="file-input" type="file" accept=".musicxml,.xml,.mxl,application/vnd.recordare.musicxml+xml,application/xml" onchange={importScore} />
				{#if importError}<p class="import-error">{importError}</p>{/if}
				{#if gridError}<p class="import-error" role="alert">{gridError}</p>{/if}
			</aside>

			<section class="editor-panel">
				{#if selected}
					<div class="editor-heading">
						<div><p class="eyebrow">Édition du bloc</p><h2>{selected.type === 'chordpro' ? 'Paroles et accords (ChordPro)' : 'Mini-éditeur de partition'}</h2></div>
						<div class="actions">
							<button class="btn btn-secondary btn-sm" title="Monter" aria-label="Monter le bloc" onclick={() => move(-1)}><Icon name="arrow-up" /></button>
							<button class="btn btn-secondary btn-sm" title="Descendre" aria-label="Descendre le bloc" onclick={() => move(1)}><Icon name="arrow-down" /></button>
							<button class="btn btn-danger btn-sm" onclick={remove} disabled={blocks.length === 1}>Retirer</button>
						</div>
					</div>
					<label>Nom du bloc <input value={selected.label} oninput={(event) => updateBlock({ label: event.currentTarget.value })} /></label>
					{#if selected.type === 'chordpro'}
						<div class="tools"><label>Transposer l’aperçu <select bind:value={transpose}>{@render transposeOptions()}</select></label><button class="btn btn-primary btn-sm" onclick={applyTranspose} disabled={!transpose}>Appliquer au bloc</button></div>
						<!-- mousedown sans défaut : le clic garde le focus, et le clavier du téléphone, dans la zone de texte. -->
						<div class="syntax-tools" role="toolbar" aria-label="Insérer dans la source ChordPro">
							<span>Insérer</span>
							{#each SECTION_SNIPPETS as snippet}
								<button type="button" onmousedown={(event) => event.preventDefault()} onclick={() => wrapSection(snippet.name)} title={`{start_of_${snippet.name}} … {end_of_${snippet.name}} — entoure les lignes sélectionnées`}>{snippet.label}</button>
							{/each}
							<button type="button" onmousedown={(event) => event.preventDefault()} onclick={() => insertDirective('chorus')} title={'{chorus} — rappelle le refrain sans le réécrire'}>Rappel du refrain</button>
							<button type="button" onmousedown={(event) => event.preventDefault()} onclick={() => insertDirective('comment', 'Intro')} title={'{comment: …} — un titre de section libre : intro, solo, fin'}>Titre de section</button>
							<button type="button" class="syntax-chord" onmousedown={(event) => event.preventDefault()} onclick={insertChordBrackets} title="[…] — un accord à l’endroit du curseur, ou autour de la sélection">[Accord]</button>
						</div>
						<textarea bind:this={editor} value={selectedSource} oninput={(event) => updateSource(event.currentTarget.value)} spellcheck="false" aria-label="Source ChordPro" placeholder={'{comment: Couplet}\n[C]Les paroles, avec les [G]accords entre crochets'}></textarea>
						{#if selectedMeasured}
							<div class="measure-check" class:faulty={selectedMeasured.errors.length > 0} role="status">
								{#if selectedMeasured.errors.length}
									<p><strong>À corriger pour suivre une prise :</strong></p>
									{#each selectedMeasured.errors.slice(0, 5) as fault}<p>{fault}</p>{/each}
									{#if selectedMeasured.errors.length > 5}<p>et {selectedMeasured.errors.length - 5} autres.</p>{/if}
								{:else}<p>{selectedMeasured.bars.length} mesures en {selectedMeasured.sections.length} section{selectedMeasured.sections.length > 1 ? 's' : ''} : cette feuille peut suivre une prise.</p>{/if}
							</div>
						{/if}
						{#if songId && measured}<GuitarShapes sheet={measured} onFix={fixChord} />{/if}
						{#if songId}
							<details class="measure-help">
								<summary>Écrire en mesures, pour suivre une prise</summary>
								<p>Chaque <code>|</code> ouvre une mesure ; vide, elle garde l’accord d’avant. <code>|[Bm]Le matin se | |[D]lève |[G]</code></p>
								<p>Sans place précise, les paroles vont sous leur ligne d’accords. <code>{'{chorus}'}</code> redit le refrain, <code>{'{time: 3/4}'}</code> change la mesure.</p>
								<p>Les schémas de guitare s’écrivent en touchant un accord. À la main, de la corde grave à l’aiguë : <code>{'{define-guitar: Bm base-fret 2 frets x 1 3 3 2 1 fingers x 1 3 4 2 1}'}</code></p>
							</details>
						{/if}
						<div class="chords">{#each chords as chord}<button onclick={() => insertChord(chord)}>{chord}</button>{/each}</div>
					{:else}
						<div class="notation-editor">
							<div class="notation-meta"><label>Mesure <input value={headerValue('M')} oninput={(event) => setHeader('M', event.currentTarget.value)} /></label><label>Durée <input value={headerValue('L')} oninput={(event) => setHeader('L', event.currentTarget.value)} /></label><label>Tonalité <input value={headerValue('K')} oninput={(event) => setHeader('K', event.currentTarget.value)} /></label></div>
							<p class="hint">Sélectionne une note : ←/→ pour la parcourir, ↑/↓ pour monter ou descendre d’un degré. L’aperçu se met à jour aussitôt.</p>
							<div class="note-list" role="toolbar" tabindex="-1" aria-label="Notes de la partition" onkeydown={onNoteKeydown}>{#each notationTokens as note, index}<button class:active={selectedNoteIndex === index} aria-pressed={selectedNoteIndex === index} onfocus={() => selectedNoteIndex = index} onclick={() => selectedNoteIndex = index} title="Modifier cette note">{note.text}</button>{/each}</div>
							<div class="note-controls"><label>Hauteur <select value={selectedNoteParts()?.pitch ?? ''} onchange={(event) => changeNotePart('pitch', event.currentTarget.value)} disabled={!selectedNoteParts()}><option value="">—</option>{#each ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'c', 'd', 'e', 'f', 'g', 'a', 'b', 'z'] as note}<option value={note}>{note}</option>{/each}</select></label><label>Altération <select value={selectedNoteParts()?.accidental ?? ''} onchange={(event) => changeNotePart('accidental', event.currentTarget.value)} disabled={!selectedNoteParts()}><option value="">Aucune</option><option value="^">♯</option><option value="_">♭</option><option value="=">♮</option><option value="^^">𝄪</option><option value="__">𝄫</option></select></label><label>Octave <select value={selectedNoteParts()?.octave ?? ''} onchange={(event) => changeNotePart('octave', event.currentTarget.value)} disabled={!selectedNoteParts()}><option value="">Normale</option><option value=",">Basse</option><option value=",,">Très basse</option><option value="'">Haute</option><option value="''">Très haute</option></select></label><label>Durée <select value={selectedNoteParts()?.duration ?? ''} onchange={(event) => changeNotePart('duration', event.currentTarget.value)} disabled={!selectedNoteParts()}><option value="">1 × L</option><option value="/2">½ × L</option><option value="/">½ × L (ABC)</option><option value="2">2 × L</option><option value="3">3 × L</option><option value="4">4 × L</option><option value="3/2">1½ × L</option></select></label><button class="btn btn-danger btn-sm" onclick={removeNote} disabled={selectedNoteIndex === null}>Effacer</button></div>
							<div class="note-palette"><span>Ajouter :</span>{#each ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'c', 'd', 'e', 'f', 'g', 'a', 'b', 'z', '|'] as note}<button onclick={() => appendNote(note)}>{note}</button>{/each}</div>
							<details><summary>Éditer la source ABC</summary><textarea class="abc-source-editor" value={selectedSource} oninput={(event) => { selectedNoteIndex = null; updateSource(event.currentTarget.value) }} spellcheck="false" autocapitalize="off" aria-label="Source ABC"></textarea></details>
						</div>
						{#if notationAssets[selected.id]}
							<div class="original-file"><span><strong>Original conservé :</strong> {notationAssets[selected.id].file_name} ({notationAssets[selected.id].format.toUpperCase()})</span>{#if notationAssets[selected.id].file}<span>En attente de sauvegarde</span>{:else}<a class="btn btn-secondary btn-sm" href={originalUrl(selected.id)} target="_blank" rel="noopener">Ouvrir</a><a class="btn btn-secondary btn-sm" href={originalUrl(selected.id, true)}>Télécharger</a>{/if}</div>
							{#if notationAssets[selected.id].warning}<p class="conversion-warning">Conversion ABC : {notationAssets[selected.id].warning}</p>{/if}
						{/if}
					{/if}
				{/if}
			</section>

			<section class="preview" aria-live="polite">
				<div class="preview-heading"><div><p class="eyebrow">Aperçu</p><h2>{documentTitle}</h2><p>{dirty ? 'Modifications non enregistrées' : updatedLabel ? `Enregistrée ${updatedLabel}` : 'Enregistré'}</p></div><div class="preview-tabs"><button class:active={previewMode === 'rendered'} onclick={() => previewMode = 'rendered'} aria-pressed={previewMode === 'rendered'}>Mis en forme</button><button class:active={previewMode === 'text'} onclick={() => previewMode = 'text'} aria-pressed={previewMode === 'text'}>Texte brut</button></div></div>
				{#if notationLoadError}<p class="abc-error load-error">{notationLoadError}</p>{/if}
				{#if previewMode === 'text'}
					<pre class="plain-text">{plainTextDocument()}</pre>
				{:else}
					{@render renderedBlocks(false)}
				{/if}
			</section>
		</div>
	</main>
{/if}

{#if versionsOpen && documentId}<SheetVersions {documentId} onRead={readVersion} onClose={() => (versionsOpen = false)} />{/if}

<ConfirmDialog
	open={pendingConfirm !== null}
	level={pendingConfirm?.level}
	title={pendingConfirm?.title ?? ''}
	message={pendingConfirm?.message ?? ''}
	confirmLabel={pendingConfirm?.confirmLabel}
	cancelLabel={pendingConfirm?.cancelLabel}
	onConfirm={() => answer(true)}
	onCancel={() => answer(false)}
/>

<style>
	h2 { margin: 0; font-size: var(--text-base); } p { margin: 0; }
	.eyebrow { color: var(--color-text-muted); font-size: var(--text-xs); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; } .intro { margin-top: .35rem; color: var(--color-text-secondary); max-width: 48rem; font-size: var(--text-sm); }
	button:disabled { opacity: var(--disabled-opacity); cursor: not-allowed; }
	input, select { border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: .4rem .5rem; color: var(--color-text); background: var(--color-bg); font: inherit; text-transform: none; letter-spacing: normal; }

	.choice { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-bottom: 1rem; } .choice p { flex: 1 1 100%; }
	.versions-link { margin-left: auto; font-size: var(--text-sm); }

	/* Lecture : la feuille seule, dans une colonne de lecture. */
	.sheet-band { margin-bottom: 1.25rem; }
	.sheet-band { border: 1px solid var(--color-border-light); border-radius: var(--radius-card); background: var(--color-bg-subtle); }
	.sheet-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .6rem 1rem; padding: .7rem 1.1rem; }
	.sheet-head .sheet-updated { margin: 0; }
	.sheet-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
	.sheet-tools { display: flex; align-items: center; flex-wrap: wrap; gap: .6rem 1rem; padding: .6rem 1.1rem; border-top: 1px solid var(--color-border-light); }
	/* Au téléphone, les trois commandes tiennent sur une ligne. */
	@media (max-width: 640px) { .sheet-head, .sheet-tools { padding-inline: .8rem; } .sheet-actions { gap: .4rem; } .edit-sheet :global(svg) { display: none; } }
	.print-head { display: none; }
	.sheet-header h1 { margin-top: .15rem; } .sheet-updated { margin-top: .2rem; color: var(--color-text-muted); font-size: var(--text-xs); } .print-settings { display: none; } .read-transpose { display: flex; align-items: center; gap: .4rem; color: var(--color-text-secondary); font-size: var(--text-sm); } .read-transpose select { padding: .3rem .4rem; }
	.sheet .message-error, .sheet > .abc-error { margin-bottom: 1rem; }
	.sheet-body { border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); background: var(--color-bg); overflow: hidden; } .sheet-body .rendered { padding: 1rem 1.25rem; } .sheet-body .rendered:last-child { border-bottom: 0; } .sheet-body .chart-line { font-size: var(--text-base); }
	.sheet-empty { display: grid; gap: .75rem; justify-items: start; padding: 1.25rem; border: 1px dashed var(--color-border); border-radius: var(--radius-lg); color: var(--color-text-secondary); font-size: var(--text-sm); line-height: 1.5; } .sheet-empty p { max-width: 40rem; }

	/* Pupitre : la feuille seule, en plein écran, à lire de loin. Au-dessus de toute
	   l'application, barre du haut et mini-lecteur compris. */
	.stage { position: fixed; inset: 0; z-index: 200; display: flex; flex-direction: column; background: var(--color-bg); color: var(--color-text); }
	.stage-bar { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .5rem 1rem; border-bottom: 1px solid var(--color-border-light); background: var(--color-bg-subtle); }
	.stage-title { flex: 1 1 8rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-base); }
	.stage-controls, .stage-group { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; } .stage-group { gap: .3rem; }
	.stage-play { min-width: 6.5rem; justify-content: center; }
	.stage-toggle[aria-pressed='true'], .stage-auto[aria-pressed='true'] { border-color: var(--color-accent); color: var(--color-accent-dark); background: var(--color-accent-light); }
	.stage-speed { min-width: 5rem; text-align: center; color: var(--color-text-secondary); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
	.stage-note { padding: .35rem 1rem; color: var(--color-warning-text); background: var(--color-warning-bg); font-size: var(--text-xs); }
	/* Thème sombre : les tokens redéfinis sur le seul pupitre, que boutons, champs, accords
	   et gravure ABC (currentColor) suivent sans règle de plus. */
	.stage-dark {
		color-scheme: dark;
		--color-bg: #1E1D1B; --color-bg-subtle: #262522; --color-bg-muted: #36342F;
		--color-border: #57534C; --color-border-light: #3D3B37; --color-border-input: #57534C;
		--color-text: #ECE8E0; --color-text-secondary: #B8B2A8; --color-text-muted: var(--color-mid);
		--color-accent-dark: #F2926D; /* accords et sections : l'orange foncé ne se lit pas sur fond sombre */
		--color-accent-light: #4A2B20;
		--color-primary: #ECE8E0; --color-primary-hover: #FFFFFF;
		--color-warning-bg: #3A3118; --color-warning-text: #E9D49A;
	}
	/* .btn-primary écrit son texte en blanc : sur le bouton clair du thème sombre, il passe au fond. */
	.stage-dark .stage-play { color: var(--color-bg); }
	.stage-scroll { flex: 1; overflow-y: auto; overscroll-behavior: contain; outline: none; }
	/* La colonne s'élargit avec le texte, et la gravure ABC (responsive) grossit avec elle.
	   La marge basse laisse la fin du morceau remonter à hauteur d'yeux. */
	.stage-sheet { box-sizing: border-box; width: 100%; max-width: calc(46rem * var(--stage-scale) * var(--sheet-cols, 1)); margin: 0 auto; padding: 1.5rem 1.25rem 50vh; }
	.stage .rendered { padding: 1rem 0; }
	.stage-sheet.multi { column-width: calc(22rem * var(--stage-scale)); }
	/* Seul écart aux paliers de taille : c'est le musicien qui la choisit, selon sa distance
	   à l'écran. Les paliers restent la base, le multiplicateur vient du réglage. */
	.stage .chart-line { min-height: 2.65em; font-size: calc(var(--text-lg) * var(--stage-scale)); }
	.stage .chord { min-height: 1.2em; font-size: .8em; }
	.stage .chord-row { font-size: calc(var(--text-lg) * var(--stage-scale)); }
	.stage .chart-line.lyrics-line { min-height: 0; }
	.stage .lyric { min-height: 1.35em; }
	.stage .space { height: calc(.55rem * var(--stage-scale)); }
	.stage .chart h3, .stage .caption strong { font-size: calc(var(--text-sm) * var(--stage-scale)); }

	/* Plusieurs colonnes : le texte coule de l'une à l'autre, équilibré. Le plancher de largeur
	   (`column-width`) ramène seul le nombre à ce que l'écran porte ; sur papier, le nombre
	   demandé est tenu. Une section ne se coupe pas entre deux colonnes, et une mini-partition,
	   trop large pour une colonne, passe sur toute la largeur. */
	.multi { column-count: var(--sheet-cols); column-width: 15rem; column-gap: 2rem; }
	.multi > :global(.rendered) { border-bottom: 0; }
	.multi :global(.chart-section), .multi :global(.caption) { break-inside: avoid; }
	.multi > :global(.rendered.notation) { column-span: all; }

	/* Pupitre en colonnes : une bande horizontale. Chaque colonne a la hauteur de l'écran
	   (`column-fill: auto`) et le texte déborde vers la droite ; la largeur d'une colonne est
	   celle de l'écran partagée en N, pour que N colonnes tiennent exactement. */
	.stage-scroll.paged { overflow-x: auto; overflow-y: hidden; container-type: size; }
	.stage-sheet.paged {
		max-width: none; height: 100%; margin: 0; padding: 1.25rem;
		column-count: auto; column-fill: auto; column-gap: 2rem;
		column-width: calc((100cqw - 2.5rem - (var(--sheet-cols) - 1) * 2rem) / var(--sheet-cols) - 1px);
	}
	.stage-sheet.paged > :global(.rendered.notation) { column-span: none; }
	.stage-sheet.paged .abc-output :global(div), .stage-sheet.paged .abc-output :global(svg) { min-width: 0; max-width: 100%; }

	/* Édition : l'atelier en trois colonnes. */
	.composer { max-width: 1400px; margin: 2rem auto 4rem; padding: 0 1rem; color: var(--color-text); } .composer-header h1 { margin-top: .15rem; }
	.document-tools { display: flex; flex-wrap: wrap; gap: .75rem; align-items: end; margin-bottom: 1rem; } .document-tools label { display: grid; gap: .25rem; color: var(--color-text-secondary); font-size: var(--text-sm); } .document-tools input { min-width: 16rem; } .notation-editor { padding: .8rem 1rem; } .notation-meta, .note-controls, .note-palette { display: flex; flex-wrap: wrap; gap: .4rem; align-items: end; margin-bottom: .7rem; } .notation-meta label, .note-controls label { display: grid; gap: .25rem; font-size: var(--text-xs); } .notation-meta input { width: 5rem; } .notation-editor .hint { margin: 0 0 .7rem; } .note-list { display: flex; flex-wrap: wrap; gap: .3rem; padding: .5rem; min-height: 2.5rem; border: 1px solid var(--color-border-light); border-radius: var(--radius-sm); margin-bottom: .7rem; } .note-list button, .note-palette button { min-width: 2rem; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg); color: var(--color-text); padding: .3rem; cursor: pointer; } .note-list button.active { border-color: var(--color-accent); color: var(--color-accent-dark); } .notation-editor details summary { cursor: pointer; color: var(--color-accent-dark); font-size: var(--text-sm); } .notation-editor textarea.abc-source-editor { box-sizing: border-box; width: 100%; min-height: 14rem; margin: .6rem 0 0; } .workspace { display: grid; grid-template-columns: minmax(270px, 300px) minmax(300px, .85fr) minmax(350px, 1.15fr); align-items: start; border: 1px solid var(--color-border-light); border-radius: var(--radius-lg); background: var(--color-bg); overflow: hidden; } .block-list { padding: .75rem; border-right: 1px solid var(--color-border-light); background: var(--color-bg-subtle); } .list-heading { display: flex; justify-content: space-between; padding: .25rem .25rem .7rem; } .list-heading span { color: var(--color-text-muted); }
	.blocks { display: grid; gap: .35rem; } .block-card { display: grid; grid-template-columns: 1.3rem 1.45rem minmax(0, 1fr); gap: .4rem; align-items: center; width: 100%; padding: .55rem .45rem; border: 1px solid transparent; border-radius: var(--radius-sm); color: var(--color-text); background: transparent; text-align: left; cursor: pointer; } .block-card:hover { background: var(--color-bg); } .block-card.selected { border-color: var(--color-accent); background: var(--color-bg); } .order { color: var(--color-text-muted); font: var(--text-xs) ui-monospace, monospace; text-align: center; } .icon { color: var(--color-accent-dark); font-weight: 700; } .block-copy { min-width: 0; } .block-card strong, .block-card small { display: block; overflow-wrap: anywhere; } .block-card strong { font-size: var(--text-sm); line-height: 1.3; } .block-card small { margin-top: .12rem; color: var(--color-text-muted); font-size: var(--text-xs); line-height: 1.3; } .add-buttons { display: grid; gap: .45rem; margin-top: 1rem; } .add-buttons .btn { justify-content: flex-start; white-space: normal; text-align: left; } .import-button { border-style: dashed; color: var(--color-accent-dark); } .file-input { display: none; } .import-error { margin: .7rem .15rem 0; color: var(--color-error); font-size: var(--text-xs); line-height: 1.4; }
	.editor-panel { min-width: 0; border-right: 1px solid var(--color-border-light); } .editor-heading, .preview-heading { display: flex; justify-content: space-between; gap: .75rem; align-items: flex-start; padding: 1rem; border-bottom: 1px solid var(--color-border-light); } .actions { display: flex; gap: .35rem; } .editor-panel > label { display: grid; gap: .3rem; padding: .8rem 1rem .4rem; color: var(--color-text-secondary); font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
	.syntax-tools { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; padding: 0 1rem .5rem; color: var(--color-text-secondary); font-size: var(--text-xs); } .syntax-tools button { border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: .25rem .5rem; color: var(--color-text); background: var(--color-bg); font: inherit; cursor: pointer; } .syntax-tools button:hover { background: var(--color-bg-subtle); } .syntax-tools .syntax-chord { color: var(--color-accent-dark); font-family: ui-monospace, monospace; font-weight: 700; }
	.tools { display: flex; align-items: center; gap: .55rem; padding: .35rem 1rem .65rem; color: var(--color-text-secondary); font-size: var(--text-xs); } .tools label { display: flex; align-items: center; gap: .4rem; } textarea { display: block; box-sizing: border-box; width: calc(100% - 2rem); min-height: 20rem; margin: .2rem 1rem .8rem; resize: vertical; border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: .7rem; color: var(--color-text); background: var(--color-bg-subtle); font: var(--text-sm)/1.55 ui-monospace, monospace; } .chords { display: flex; flex-wrap: wrap; gap: .35rem; padding: 0 1rem 1rem; } .chords button { border: 1px solid var(--color-border); color: var(--color-accent-dark); background: var(--color-bg); padding: .2rem .45rem; border-radius: var(--radius-pill); font: 600 var(--text-xs)/1.2 ui-monospace, monospace; cursor: pointer; } .chords button:hover { background: var(--color-bg-subtle); } .hint, .conversion-warning { margin: 0 1rem 1rem; color: var(--color-text-muted); font-size: var(--text-sm); line-height: 1.45; } .original-file { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: .5rem; margin: 0 1rem .55rem; padding: .6rem; border: 1px solid var(--color-border-light); border-radius: var(--radius-sm); color: var(--color-text-secondary); font-size: var(--text-sm); } .original-file strong { color: var(--color-text); } .conversion-warning { color: var(--color-warning-text); }
	.preview { min-width: 0; background: var(--color-bg); } .preview-heading h2 { margin-top: .2rem; font-size: var(--text-lg); } .preview-heading > div > p:last-child { margin-top: .1rem; color: var(--color-text-muted); font-size: var(--text-xs); } .preview-tabs { display: flex; border: 1px solid var(--color-border); border-radius: var(--radius-sm); overflow: hidden; } .preview-tabs button { border: 0; border-right: 1px solid var(--color-border); padding: .3rem .45rem; color: var(--color-text-secondary); background: var(--color-bg); font: var(--text-xs) inherit; cursor: pointer; } .preview-tabs button:last-child { border-right: 0; } .preview-tabs button.active { color: var(--color-bg); background: var(--color-primary); } .plain-text { margin: 0; padding: 1rem; min-height: 24rem; overflow: auto; color: var(--color-text); background: var(--color-bg-subtle); font: var(--text-xs)/1.55 ui-monospace, monospace; white-space: pre-wrap; }

	/* Blocs mis en forme, en lecture comme dans l'aperçu. */
	.rendered { padding: .8rem 1rem; border-bottom: 1px solid var(--color-border-light); } .caption { display: flex; gap: .45rem; align-items: baseline; margin-bottom: .55rem; } .caption strong { font-size: var(--text-sm); } .chart h3 { margin: .65rem 0 .3rem; color: var(--color-accent-dark); font-size: var(--text-sm); text-transform: uppercase; letter-spacing: .06em; } .chart-section:first-child > h3:first-child { margin-top: 0; } .chart-line { min-height: 2.65rem; white-space: pre-wrap; line-height: 1.35; } .token { display: inline-flex; flex-direction: column; vertical-align: bottom; } .chord { min-height: 1.2rem; color: var(--color-accent-dark); font: 700 var(--text-xs)/1.15 ui-monospace, monospace; } .lyric { min-height: 1.35rem; white-space: pre-wrap; } .space { height: .55rem; } .chart-line.lyrics-line { min-height: 0; margin: .15rem 0; }
	.chord-row { display: flex; flex-wrap: wrap; align-items: baseline; margin: .2rem 0; font-size: var(--text-base); } /* Largeur fixe : les accords s'alignent d'une rangée à l'autre, comme sur une grille. */
	/* Sous une rangée de mesures, les paroles sans accord posé s'y rattachent. */
	.in-bars .unchorded { min-height: 0; } .in-bars .unchorded .chord { display: none; }
	.bar-cell { display: inline-flex; gap: 1ch; min-width: 6ch; padding: 0 1.5ch 0 .8ch; border-left: 1px solid var(--color-mid); color: var(--color-accent-dark); font: 700 1em/1.45 ui-monospace, monospace; } .bar-cell .held { color: var(--color-text-muted); font-weight: 400; }
	.measure-check { margin: 0 1rem .6rem; padding: .5rem .7rem; border-radius: var(--radius-md); background: var(--color-green-light); color: var(--color-repertoire-text); font-size: var(--text-xs); } .measure-check.faulty { background: var(--color-warning-bg); color: var(--color-warning-text); }
	.measure-help { margin: 0 1rem .7rem; color: var(--color-text-secondary); font-size: var(--text-xs); line-height: 1.5; } .measure-help summary { padding: .3rem 0; cursor: pointer; } .measure-help p { margin-top: .3rem; } .measure-help code { color: var(--color-text); overflow-wrap: anywhere; }
	.chord-cell { min-width: 4ch; padding-right: 1.5ch; color: var(--color-accent-dark); font: 700 1em/1.45 ui-monospace, monospace; } .chord-repeat { color: var(--color-text-muted); font-size: .85em; font-weight: 600; }
	 .score-scroll-hint { display: none; } .abc-output :global(.print-score-caption) { display: none; } .abc-output { overflow-x: auto; } .abc-output :global(svg) { max-width: 100%; height: auto; } .abc-error { margin-bottom: .5rem; color: var(--color-error); font-size: var(--text-sm); } .load-error { margin: .75rem 1rem 0; }
	@media (max-width: 1050px) { .workspace { grid-template-columns: minmax(245px, 280px) 1fr; } .preview { grid-column: 1 / -1; border-top: 1px solid var(--color-border-light); } .preview .rendered { max-width: 760px; margin: auto; } } @media (max-width: 650px) { .score-scroll-hint { display: block; margin-bottom: .3rem; color: var(--color-text-muted); font-size: var(--text-xs); } .abc-output { overflow-x: auto; touch-action: pan-x; } .abc-output :global(> div) { min-width: 600px; overflow: visible !important; } .abc-output :global(svg) { max-width: none; min-width: 600px; } .workspace { grid-template-columns: 1fr; } .block-list, .editor-panel { border-right: 0; border-bottom: 1px solid var(--color-border-light); } .blocks, .add-buttons { grid-template-columns: repeat(2, minmax(0, 1fr)); } .sheet-body .rendered { padding: .8rem; } }

	/* Sans marge de page, le navigateur n'a plus où imprimer ses en-tête et pied de page
	   (date, titre de l'onglet, URL) : la marge passe dans la feuille, et `clone` la répète
	   en haut et en bas de chaque page plutôt qu'au début et à la fin du document seulement. */
	@page { size: A4; margin: 0; }
	@media print {
		:global(.app-top-bar), :global(.app-sidebar), :global(.breadcrumb), :global(.mini-player), :global(.group-switch-banner), :global(.no-group-banner) { display: none !important; }
		:global(.app-body), :global(.app-content) { display: block !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
		.composer, .sheet { box-sizing: border-box; max-width: none; margin: 0; padding: 12mm 14mm; color: #000; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
		.composer-header, .document-tools, .block-list, .editor-panel, .preview-tabs, .load-error, .score-scroll-hint, .sheet-header .page-actions, .sheet-header .eyebrow, .choice { display: none !important; }
		.sheet-header, .print-head { margin-bottom: 0; padding: 0 0 5mm; border-bottom: 1px solid #222; } .sheet-header h1, .print-head h1 { font-size: 16pt; margin: 0; }
		/* Dans l'onglet du morceau, seule la feuille s'imprime. */
		:global(main:has(> .sheet)) { max-width: none !important; margin: 0 !important; padding: 0 !important; } :global(main:has(> .sheet) > :not(.sheet)) { display: none !important; }
		.sheet-band { display: none !important; } .print-head { display: block; }
		.multi { column-width: auto; column-gap: 8mm; }
		.sheet-body { border: 0; border-radius: 0; overflow: visible; background: #fff; } .sheet-body .rendered { padding: 5mm 0; }
		.workspace { display: block; border: 0; border-radius: 0; overflow: visible; background: #fff; }
		.preview { display: block; background: #fff; }
		.preview-heading { padding: 0 0 5mm; border-bottom: 1px solid #222; }
		.preview-heading h2 { font-size: 16pt; }
		.preview-heading .eyebrow, .preview-heading p:last-child { display: none; }
		.rendered { break-inside: auto; page-break-inside: auto; padding: 5mm 0; border-bottom-color: #bbb; }
		.rendered.notation > .caption { display: none; }
		.caption { margin-bottom: 3mm; break-after: avoid; }
		.chart-line, .chart h3, .abc-output :global(svg) { break-inside: avoid; page-break-inside: avoid; }
		.chart h3 { color: #000; break-after: avoid; page-break-after: avoid; }
		.chord, .chord-cell, .bar-cell, .bar-cell .held { color: #000; }
		.print-settings { display: block; margin-top: 1mm; font-size: 9pt; font-weight: 700; }
		.sheet-updated { font-size: 9pt; }
		/* En points : un accord à 9 pt (le --text-xs de l'écran) se lit mal à bout de bras. */
		.rendered .chart-line, .rendered .chord-row { font-size: 12pt; } .chord { font-size: 10pt; } .chart h3, .caption strong { font-size: 10pt; }
		/* Une section qui tient sur une page n'est pas coupée : un refrain à cheval sur deux
		   feuilles se lit mal au pupitre. Plus longue qu'une page, elle se coupe quand même. */
		.chart-section { break-inside: avoid; page-break-inside: avoid; }
		.chart-line.unchorded { min-height: 0; } .chart-line.unchorded .chord { display: none; }
		.abc-output { overflow: visible; }
		.abc-output :global(.print-score-caption) { display: block; margin-bottom: 3mm; font-weight: 700; font-size: 10pt; }
		.abc-output :global(> div) { display: block; min-width: 0; overflow: visible !important; break-inside: avoid; }
		.abc-output :global(svg) { display: block; max-width: 100%; min-width: 0; }
	}
</style>
