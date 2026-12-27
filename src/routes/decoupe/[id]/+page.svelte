<script lang="ts">
	import { scrollBehavior } from '$lib/motion'
	import TakeChoice from '$lib/components/TakeChoice.svelte'
	import type { PageData } from './$types'
	import { onMount, untrack } from 'svelte'
	import { goto } from '$app/navigation'
	import { page } from '$app/state'
	import { formatDateOnly } from '$lib/date'
	import {
		MIN_SEGMENT_LENGTH_S,
		SPLIT_BOUNDS,
		type AudioSegment,
		type SplitParams
	} from '$lib/types'
	import Icon from '$lib/components/Icon.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import SongSelect from '$lib/components/SongSelect.svelte'
	import JourneySteps from '$lib/components/JourneySteps.svelte'
	import { createSong, placeholderSongTitle, sortedWithSong } from '$lib/songs'

	let { data }: { data: PageData } = $props()

	/**
	 * Segment enrichi des choix de l'utilisateur : morceau visé (import de groupe) ou titre
	 * (import perso), ou mise à l'écart.
	 */
	type EditableSegment = AudioSegment & { completeness: string; song_id: string; title: string; kept: boolean }

	type Edge = 'start' | 'end'

	/** Ce que joue le lecteur : un segment entier, ou les abords d'une borne. */
	type Playing =
		| { kind: 'segment'; index: number }
		| { kind: 'boundary'; index: number; edge: Edge }
		| null

	/** Secondes écoutées de part et d'autre d'une borne (§ préécoute ciblée). */
	const BOUNDARY_MARGIN_S = 5

	const audioUrl = $derived(`/api/imports/${data.audioImport.id}/audio`)

	// Destiné à l'espace perso : chaque passage devient un enregistrement titré, sans
	// session ni morceau, et l'écran ramène à `/perso` plutôt qu'à `/upload`.
	const personal = $derived(data.audioImport.group_id === null)
	const backUrl = $derived(personal ? '/perso' : '/upload')

	// L'analyse rendue par le serveur n'est qu'un point de départ : l'écran en prend la
	// main aussitôt et la remplace à chaque relance. `untrack` dit que cette lecture
	// est volontairement une graine, pas une source réactive.
	const initial = untrack(() => ({
		segments: toEditable(data.segments),
		params: { ...data.params },
		sessionId: String(data.audioImport.session_id ?? ''),
		duration: data.duration_s,
		peaks: data.peaks,
		error: data.analysisError
	}))

	let segments = $state<EditableSegment[]>(initial.segments)
	let params = $state<SplitParams>(initial.params)
	let sessionId = $state<string>(initial.sessionId)
	let duration = $state<number>(initial.duration)
	let peaks = $state<number[]>(initial.peaks)

	let analysing = $state(false)
	let creating = $state(false)
	let error = $state<string | null>(initial.error)
	let editingIndex = $state<number | null>(null)

	let audioEl = $state<HTMLAudioElement | null>(null)
	let playing = $state<Playing>(null)
	let playhead = $state(0)
	let stopAt = 0

	// $derived inscriptible : un morceau créé depuis un segment s'offre aussitôt aux autres.
	let songs = $derived<{ id: number; title: string }[]>([...data.songs])
	// Les titres provisoires datent l'enregistrement déposé, pas le moment du classement.
	const importedAt = $derived(new Date(data.audioImport.created_at))

	const kept = $derived(segments.filter((s) => s.kept))
	const trimmedOut = $derived(segments.some((s) => s.outside_trim))
	// Un passage perso sans titre prend le titre commun numéroté : il n'est jamais en attente.
	const unassigned = $derived(personal ? 0 : kept.filter((s) => !s.song_id).length)

	// Pourquoi « Créer » est grisé, dit à côté du bouton : un bouton désactivé sans motif
	// laisse chercher ce qui manque. Une seule raison à la fois, la première à lever.
	const blocker = $derived.by(() => {
		if (analysing) return 'Analyse en cours…'
		if (kept.length === 0) return `Retiens au moins un ${personal ? 'passage' : 'segment'}.`
		if (!personal && !sessionId) return 'Choisis la session qui recevra les prises.'
		if (unassigned > 0) return `${unassigned} segment${unassigned > 1 ? 's' : ''} sans morceau.`
		return null
	})

	/**
	 * Le morceau du segment retenu juste avant, s'il en a un : on rejoue souvent le même
	 * (plusieurs prises d'affilée). Proposé d'un clic, jamais posé d'office — regrouper à tort
	 * serait plus pénible à défaire que de choisir.
	 */
	function previousSong(index: number): { id: string; title: string; rank: number } | null {
		const kept = segments.slice(0, index).filter((s) => s.kept)
		const before = kept.at(-1)
		if (!before?.song_id) return null
		const title = songs.find((s) => String(s.id) === before.song_id)?.title
		return title ? { id: before.song_id, title, rank: segments.indexOf(before) + 1 } : null
	}

	/** Amène le premier segment retenu sans morceau à l'écran, sélecteur au focus. */
	function goToFirstUnassigned() {
		const index = segments.findIndex((s) => s.kept && !s.song_id)
		if (index < 0) return
		const row = document.getElementById(`segment-${index}`)
		row?.scrollIntoView({ block: 'center', behavior: scrollBehavior() })
		row?.querySelector<HTMLSelectElement>('select')?.focus({ preventScroll: true })
	}

	// Titre commun des passages perso : celui saisi avant l'envoi (`?titre=`), sinon un défaut.
	// Un enregistrement fait dans le navigateur s'appelle « enregistrement-2026-09-25-14h05.webm » :
	// on lui préfère une date lisible.
	let baseTitle = $state(
		untrack(
			() =>
				page.url.searchParams.get('titre')?.trim().slice(0, 180) ||
				defaultBaseTitle(data.audioImport.file_name, new Date(data.audioImport.created_at))
		)
	)

	function defaultBaseTitle(fileName: string, createdAt: Date): string {
		if (/^enregistrement-\d{4}-/.test(fileName)) {
			return `Enregistrement du ${createdAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
		}
		return fileName.replace(/\.[a-z0-9]{2,5}$/i, '').trim() || 'Enregistrement'
	}

	/** Titre proposé à un passage : le titre commun, numéroté parmi les passages retenus. */
	function defaultTitle(index: number): string {
		const rank = segments.slice(0, index + 1).filter((s) => s.kept).length
		return `${baseTitle.trim() || 'Enregistrement'} — ${rank}`
	}

	function toEditable(list: AudioSegment[], musical = false): EditableSegment[] {
		// Ce qu'un recadrage a écarté se propose, écarté : il n'y a qu'à le rétablir.
		return list.map((s) => ({
			...s,
			completeness: '',
			song_id: s.match?.strong ? String(s.match.song_id) : '',
			title: '',
			kept: !s.outside_trim && (!musical || (s.original_end_s ?? s.end_s) - (s.original_start_s ?? s.start_s) >= 45)
		}))
	}

	function round2(seconds: number): number {
		return Math.round(seconds * 100) / 100
	}

	function formatTime(seconds: number): string {
		const total = Math.max(0, Math.round(seconds))
		const h = Math.floor(total / 3600)
		const m = Math.floor((total % 3600) / 60)
		const s = total % 60
		const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
		return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
	}

	/** Le format de l'original : c'est lui qui sera taillé, autant le dire à l'écran. */
	function formatSource(mime: string | null): string {
		if (!mime) return 'original'
		const known: Record<string, string> = {
			'audio/mpeg': 'MP3',
			'audio/mp3': 'MP3',
			'audio/wav': 'WAV',
			'audio/x-wav': 'WAV',
			'audio/wave': 'WAV',
			'audio/flac': 'FLAC',
			'audio/x-flac': 'FLAC',
			'audio/mp4': 'M4A',
			'audio/x-m4a': 'M4A',
			'audio/aac': 'AAC',
			'audio/ogg': 'OGG',
			'audio/opus': 'Opus'
		}
		return known[mime] ?? mime.replace(/^audio\//, '').toUpperCase()
	}

	function formatSession(s: { date: string; location: string | null }) {
		const date = formatDateOnly(s.date, { day: '2-digit', month: 'short', year: 'numeric' })
		return s.location ? `${date} — ${s.location}` : date
	}

	// ─── Analyse ────────────────────────────────────────────────────────────

	let musical = $state(false)
	let references = $state(0)
	let musicRequest = $state<AbortController | null>(null)
	let queued = $state(false)
	let notice = $state('')
	let showDropped = $state(false)
	function onlyComplete() {
		stopPreview()
		for (const segment of segments) {
			const auto = segment.song_id === String(segment.match?.song_id) ? segment.match?.completeness : null
			if ((segment.completeness || auto) !== 'complete') segment.kept = false
		}
		showDropped = kept.length === 0
	}

	onMount(() => {
		if (!personal) void recognize()
		return () => musicRequest?.abort()
	})

	async function recognize(restart = false) {
		if (analysing || creating || naming) return
		const controller = new AbortController()
		musicRequest = controller
		analysing = true
		queued = false
		notice = ''
		stopPreview()
		editingIndex = null
		try {
			while (!controller.signal.aborted) {
				const response = await fetch(`/api/imports/${data.audioImport.id}/music${restart ? '?restart' : ''}`, {
					method: 'POST', signal: controller.signal
				})
				restart = false
				if (response.status === 202) {
					queued = (await response.json()).queued
					await new Promise((resolve) => setTimeout(resolve, 2000))
					continue
				}
				if (!response.ok) throw new Error()
				const result = await response.json()
				if (controller.signal.aborted || result.stopped) return
				if (!result.segments.length) {
					notice = 'Aucun passage musical détecté. Le découpage actuel reste disponible.'
					return
				}
				const found: AudioSegment[] = result.segments
				for (const segment of found) {
					if (!songs.some((s) => s.id === segment.match?.song_id)) delete segment.match
				}
				stopPreview()
				segments = toEditable(found, true)
				showDropped = !segments.some((s) => s.kept)
				duration = result.duration_s
				references = result.references
				musical = true
				error = null
				return
			}
		} catch {
			if (!controller.signal.aborted) notice = 'Analyse musicale indisponible. Le découpage actuel reste disponible.'
		} finally {
			if (musicRequest === controller) {
				musicRequest = null
				analysing = false
			}
		}
	}

	/** Arrêt voulu : le serveur cesse le calcul. Quitter la page ne le demande pas. */
	function cancelMusic() {
		void fetch(`/api/imports/${data.audioImport.id}/music`, { method: 'DELETE', keepalive: true }).catch(() => {})
		musicRequest?.abort()
		musicRequest = null
		analysing = false
	}

	async function reanalyse() {
		if (analysing) return
		analysing = true
		error = null
		stopPreview()
		editingIndex = null

		try {
			// Dérivé des réglages eux-mêmes : un curseur ajouté part avec, sans risque
			// d'être branché à l'écran mais absent de la requête.
			const query = new URLSearchParams(
				Object.entries(params).map(([key, value]) => [key, String(value)])
			)
			const res = await fetch(`/api/imports/${data.audioImport.id}?${query}`)
			const payload = await res.json()
			if (!res.ok) {
				error = payload.error ?? 'Analyse impossible.'
				return
			}
			segments = toEditable(payload.segments)
			musical = false
			notice = ''
			params = payload.params
			duration = payload.duration_s
			if (payload.peaks?.length) peaks = payload.peaks
		} catch {
			error = 'Erreur réseau pendant l’analyse.'
		} finally {
			analysing = false
		}
	}

	// ─── Pré-écoute ─────────────────────────────────────────────────────────

	// Un seul élément audio pour tout le fichier : on s'y déplace, plutôt que de
	// demander au serveur un extrait par segment avant même d'avoir validé quoi que ce soit.
	function playRange(from: number, to: number, what: Playing) {
		if (!audioEl) return
		playing = what
		stopAt = to
		audioEl.currentTime = Math.max(0, from)
		playhead = audioEl.currentTime
		audioEl.play().catch(() => { playing = null })
	}

	function toggleSegment(index: number) {
		if (isPlaying({ kind: 'segment', index })) { stopPreview(); return }
		const segment = segments[index]
		if (musical && !segment.kept) showDropped = true
		playRange(segment.start_s, segment.end_s, { kind: 'segment', index })
	}

	/**
	 * Écoute les abords d'une borne : quelques secondes avant, quelques secondes après.
	 * C'est ce qui permet de valider une coupure sans réécouter le morceau entier.
	 */
	function toggleBoundary(index: number, edge: Edge) {
		if (isPlaying({ kind: 'boundary', index, edge })) { stopPreview(); return }
		const at = edge === 'start' ? segments[index].start_s : segments[index].end_s
		playRange(at - BOUNDARY_MARGIN_S, at + BOUNDARY_MARGIN_S, { kind: 'boundary', index, edge })
	}

	// `playing` retombe à null dès l'arrêt : le descripteur suffit à savoir quoi surligner,
	// et `audioEl.paused` n'étant pas un état réactif, le lire ici ne redessinerait rien.
	function isPlaying(what: NonNullable<Playing>): boolean {
		if (!playing || playing.kind !== what.kind || playing.index !== what.index) return false
		return playing.kind !== 'boundary' || playing.edge === (what as { edge: Edge }).edge
	}

	function stopPreview() {
		audioEl?.pause()
		playing = null
	}

	function onTimeUpdate() {
		if (!audioEl) return
		playhead = audioEl.currentTime
		if (playing && audioEl.currentTime >= stopAt) stopPreview()
	}

	// ─── Retouche des bornes ────────────────────────────────────────────────

	/**
	 * Un segment ne peut pas mordre sur ses voisins : les bornes restent ordonnées, ce
	 * qui garde « couper ici » et « fusionner » bien définis et évite qu'un même passage
	 * se retrouve dans deux prises. Tout l'espace du blanc, en revanche, est disponible.
	 */
	function limitsFor(index: number): { min: number; max: number } {
		return {
			min: index > 0 ? segments[index - 1].end_s : 0,
			max: index < segments.length - 1 ? segments[index + 1].start_s : duration
		}
	}

	function nudge(index: number, edge: Edge, delta: number) {
		stopPreview()
		const segment = segments[index]
		const { min, max } = limitsFor(index)

		if (edge === 'start') {
			const highest = segment.end_s - MIN_SEGMENT_LENGTH_S
			if (highest < min) return
			segment.start_s = round2(Math.min(Math.max(segment.start_s + delta, min), highest))
		} else {
			const lowest = segment.start_s + MIN_SEGMENT_LENGTH_S
			if (lowest > max) return
			segment.end_s = round2(Math.min(Math.max(segment.end_s + delta, lowest), max))
		}
		if (segment.match) {
			delete segment.match.coverage_pct
			delete segment.match.completeness
		}
	}

	function canSplitAt(index: number): boolean {
		const segment = segments[index]
		return (
			playhead - segment.start_s >= MIN_SEGMENT_LENGTH_S &&
			segment.end_s - playhead >= MIN_SEGMENT_LENGTH_S
		)
	}

	/** Deux prises dans un même segment : la détection a laissé passer un blanc trop court. */
	function splitAt(index: number) {
		if (!canSplitAt(index)) return
		const at = round2(playhead)
		const segment = segments[index]
		// Le morceau n'est pas recopié sur la seconde moitié : c'est justement le choix
		// que l'utilisateur vient de dire vouloir faire, et la validation l'y oblige.
		segments.splice(
			index,
			1,
			withOwnPauses({ ...segment, end_s: at, match: undefined, original_start_s: undefined, original_end_s: undefined, completeness: '' }),
			withOwnPauses({ ...segment, start_s: at, song_id: '', title: '', match: undefined, original_start_s: undefined, original_end_s: undefined, completeness: '' })
		)
		stopPreview()
		editingIndex = null
	}

	/** Pauses recollées encore à l'intérieur du segment, une fois ses bornes retouchées. */
	function pausesOf(segment: AudioSegment): [number, number][] {
		return (segment.rejoined ?? []).filter(([before, after]) =>
			before - segment.start_s >= MIN_SEGMENT_LENGTH_S && segment.end_s - after >= MIN_SEGMENT_LENGTH_S
		)
	}

	/** Chaque moitié d'un segment coupé ne garde que ses pauses : fusionnées, elles reviendraient en double. */
	function withOwnPauses(segment: EditableSegment): EditableSegment {
		return { ...segment, rejoined: pausesOf(segment) }
	}

	/**
	 * Défait un recollage de l'analyse. Contrairement à une coupe à la main, le morceau reste
	 * sur les deux moitiés : c'est parce qu'on l'y a reconnu qu'elles avaient été recollées.
	 */
	function separateAt(index: number, [before, after]: [number, number]) {
		const segment = segments[index]
		const half = {
			...segment,
			match: segment.match && { song_id: segment.match.song_id, strong: segment.match.strong },
			original_start_s: undefined,
			original_end_s: undefined,
			completeness: ''
		}
		segments.splice(index, 1, withOwnPauses({ ...half, end_s: before }), withOwnPauses({ ...half, start_s: after }))
		stopPreview()
		editingIndex = null
	}

	/** Un morceau coupé en deux par un silence intérieur : on recolle. */
	function mergeWithNext(index: number) {
		if (index >= segments.length - 1) return
		segments[index].end_s = segments[index + 1].end_s
		segments[index].rejoined = [...(segments[index].rejoined ?? []), ...(segments[index + 1].rejoined ?? [])]
		segments[index].match = undefined
		segments[index].original_start_s = undefined
		segments[index].original_end_s = undefined
		segments[index].completeness = ''
		segments.splice(index + 1, 1)
		stopPreview()
		editingIndex = null
	}

	// ─── Création des prises ────────────────────────────────────────────────

	/**
	 * Une répétition entière à classer quand on n'a pas le temps : chaque segment retenu
	 * sans morceau reçoit le sien, « À nommer — … #n », à renommer depuis chaque prise.
	 * Un morceau par segment, pas un pour tous : ce sont a priori des morceaux différents,
	 * et regrouper à tort serait plus pénible à défaire que renommer.
	 */
	let naming = $state(false)
	async function nameLater() {
		if (naming) return
		naming = true
		error = null
		try {
			for (const segment of segments) {
				if (!segment.kept || segment.song_id) continue
				const result = await createSong(placeholderSongTitle(importedAt, songs.map((s) => s.title)))
				if (!result.ok) { error = result.error; return }
				songs = sortedWithSong(songs, result.song)
				segment.song_id = String(result.song.id)
			}
		} finally {
			naming = false
		}
	}

	async function createTakes() {
		if (creating) return
		if (kept.length === 0) { error = 'Aucun segment retenu.'; return }
		if (unassigned > 0) { error = 'Chaque segment retenu doit être rattaché à un morceau.'; return }

		creating = true
		error = null
		stopPreview()

		// Le titre par défaut dépend du rang parmi les passages retenus : il se calcule
		// sur la liste complète, avant de filtrer.
		const body = personal
			? {
				segments: segments.flatMap((s, i) =>
					s.kept ? [{ start_s: s.start_s, end_s: s.end_s, title: s.title.trim() || defaultTitle(i) }] : []
				)
			}
			: {
				session_id: Number(sessionId),
				segments: kept.map((s) => ({
					start_s: s.start_s,
					end_s: s.end_s,
					song_id: Number(s.song_id), completeness_manual: s.completeness || null
				}))
			}

		try {
			const res = await fetch(`/api/imports/${data.audioImport.id}/split`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			})
			const payload = await res.json()
			if (!res.ok) {
				error = payload.error ?? 'Erreur lors de la découpe.'
				return
			}
			await goto(personal ? '/perso' : `/sessions/${payload.session_id}`)
		} catch {
			error = 'Erreur réseau pendant la découpe.'
		} finally {
			creating = false
		}
	}

	let confirmAbandonOpen = $state(false)

	async function abandon() {
		confirmAbandonOpen = false
		stopPreview()
		await fetch(`/api/imports/${data.audioImport.id}`, { method: 'DELETE' })
		await goto(backUrl)
	}

	// ─── Forme d'onde de survol ─────────────────────────────────────────────

	const WAVE_HEIGHT = 56

	// Un seul `path` pour toute la forme d'onde : un rectangle par point saturerait
	// le DOM sur une heure d'enregistrement.
	const wavePath = $derived(
		peaks
			.map((peak, i) => {
				const x = (i / Math.max(1, peaks.length - 1)) * 100
				const half = Math.max(0.5, peak * (WAVE_HEIGHT / 2))
				return `M${x.toFixed(3)} ${(WAVE_HEIGHT / 2 - half).toFixed(2)}V${(WAVE_HEIGHT / 2 + half).toFixed(2)}`
			})
			.join('')
	)

	function percent(seconds: number): number {
		return duration > 0 ? (seconds / duration) * 100 : 0
	}
</script>

<svelte:head>
	<title>Découper l'enregistrement</title>
</svelte:head>

<main class="page page-wide">
	<nav class="breadcrumb">
		<a href={backUrl}>{personal ? 'Mon espace perso' : 'Envoyer un fichier'}</a> /
		<span>Découpe de {data.audioImport.file_name}</span>
	</nav>
	<div class="page-header">
		<h1>Découper l'enregistrement</h1>
	</div>

	<JourneySteps steps={['Enregistrer', 'Classer', 'Découper', 'Réécouter']} current={2} />

	<p class="source">
		<strong>{data.audioImport.file_name}</strong>
		<span class="hint">
			· {formatTime(duration)} · {segments.length} segment{segments.length > 1 ? 's' : ''} détecté{segments.length > 1 ? 's' : ''}
		</span>
	</p>
	<p class="guide">
		{#if personal}
			Vérifie les coupures, écarte ce qui n'est pas un passage, puis crée les enregistrements.
		{:else}
			Écoute les extraits, vérifie les titres et ajuste les coupures avant de créer les prises.
		{/if}
	</p>
	<p class="hint">
		Analyse et écoute sur une copie allégée ; les {personal ? 'enregistrements' : 'prises'} seront
		taillé{personal ? 's' : 'es'} dans l'original ({formatSource(data.audioImport.source_mime)}).
	</p>
	{#if trimmedOut}
		<p class="trim-note" role="status">
			<Icon name="scissors" size="0.85rem" />
			Ce que tu as écarté en recadrant est encore là, marqué « Écarté au recadrage » :
			« Rétablir » le reprend.
		</p>
	{/if}

	{#if error}
		<p class="message-error" style="margin-bottom: 0.75rem;">{error}</p>
	{/if}

	{#if !personal}
		<fieldset>
			<legend>Reconnaissance musicale</legend>
			{#if musicRequest}
				<p role="status">
					{queued ? 'En attente : une autre analyse est en cours…' : 'Recherche des passages musicaux et comparaison avec les prises du groupe…'}
					Tu peux quitter cette page, l’analyse continue.
				</p>
				<button type="button" class="btn btn-secondary btn-sm" onclick={cancelMusic}>Arrêter et garder le découpage actuel</button>
			{:else if musical}
				<p role="status">{references ? `${references} prise${references > 1 ? 's' : ''} de référence analysée${references > 1 ? 's' : ''}.` : 'Aucune prise de référence disponible.'}
					Les titres proposés restent modifiables. Les passages de moins de 45 s sont écartés au départ.</p>
				<button type="button" class="btn btn-secondary btn-sm" onclick={onlyComplete} disabled={creating || naming}>
					Ne garder que les prises complètes
				</button>
				{#if kept.length < segments.length}
					<button type="button" class="btn btn-secondary btn-sm" onclick={() => (showDropped = !showDropped)}>
						{showDropped ? 'Masquer' : 'Afficher'} les passages écartés ({segments.length - kept.length})
					</button>
				{/if}
			{:else}
				<button type="button" class="btn btn-secondary btn-sm" disabled={analysing || creating || naming}
					onclick={() => { if (confirm('Remplacer les coupures et les titres actuels par la détection musicale ?')) void recognize(true) }}>
					Détecter la musique et reconnaître les titres
				</button>
			{/if}
			{#if notice}<p role="status">{notice}</p>{/if}
		</fieldset>
	{/if}

	<!-- Survol : forme d'onde du fichier entier, segments retenus en surimpression -->
	<div class="overview">
		<svg viewBox="0 0 100 {WAVE_HEIGHT}" preserveAspectRatio="none" role="presentation">
			<path d={wavePath} vector-effect="non-scaling-stroke" />
		</svg>
		{#each segments as segment, i}
			<button
				type="button"
				class="block"
				class:dropped={!segment.kept}
				class:playing={playing?.index === i}
				style="left: {percent(segment.start_s)}%; width: {percent(segment.end_s - segment.start_s)}%"
				title="Segment {i + 1} — {formatTime(segment.start_s)} → {formatTime(segment.end_s)}"
				onclick={() => toggleSegment(i)}
			>
				<span class="block-index">{i + 1}</span>
			</button>
		{/each}
		{#if playing}
			<div class="playhead" style="left: {percent(playhead)}%"></div>
		{/if}
	</div>

	<audio
		bind:this={audioEl}
		src={audioUrl}
		preload="metadata"
		ontimeupdate={onTimeUpdate}
		onseeked={onTimeUpdate}
		onended={stopPreview}
	></audio>

	<details open={!musical && !musicRequest}>
	<summary>Découper selon le volume et les silences</summary>
	<fieldset>
		<legend>Détection des blancs</legend>
		<div class="sliders">
			<label class="form-label">
				Seuil de silence <span class="value">{params.threshold_db} dB</span>
				<input
					type="range"
					bind:value={params.threshold_db}
					min={SPLIT_BOUNDS.threshold_db.min}
					max={SPLIT_BOUNDS.threshold_db.max}
					step={SPLIT_BOUNDS.threshold_db.step}
					disabled={analysing || creating}
				/>
			</label>
			<label class="form-label">
				Blanc minimum <span class="value">{params.min_silence_s.toFixed(1)} s</span>
				<input
					type="range"
					bind:value={params.min_silence_s}
					min={SPLIT_BOUNDS.min_silence_s.min}
					max={SPLIT_BOUNDS.min_silence_s.max}
					step={SPLIT_BOUNDS.min_silence_s.step}
					disabled={analysing || creating}
				/>
			</label>
			<label class="form-label">
				{personal ? 'Passage' : 'Prise'} minimum <span class="value">{params.min_segment_s} s</span>
				<input
					type="range"
					bind:value={params.min_segment_s}
					min={SPLIT_BOUNDS.min_segment_s.min}
					max={SPLIT_BOUNDS.min_segment_s.max}
					step={SPLIT_BOUNDS.min_segment_s.step}
					disabled={analysing || creating}
				/>
			</label>
			<label class="form-label">
				Marge conservée <span class="value">{params.pad_s.toFixed(2)} s</span>
				<input
					type="range"
					bind:value={params.pad_s}
					min={SPLIT_BOUNDS.pad_s.min}
					max={SPLIT_BOUNDS.pad_s.max}
					step={SPLIT_BOUNDS.pad_s.step}
					disabled={analysing || creating}
				/>
			</label>
			<label class="form-label">
				Discussion entre morceaux
				<span class="value">{params.talk_drop_db === 0 ? 'ignorée' : `${params.talk_drop_db} dB sous le jeu`}</span>
				<input
					type="range"
					bind:value={params.talk_drop_db}
					min={SPLIT_BOUNDS.talk_drop_db.min}
					max={SPLIT_BOUNDS.talk_drop_db.max}
					step={SPLIT_BOUNDS.talk_drop_db.step}
					disabled={analysing || creating}
				/>
			</label>
		</div>
		<div class="reanalyse">
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => { if (confirm('Relancer la détection des blancs et remplacer les coupures et les titres actuels ?')) void reanalyse() }} disabled={analysing || creating || naming}>
				{analysing ? 'Analyse en cours…' : 'Relancer l’analyse'}
			</button>
			<span class="hint">
				La marge évite de trancher une résonance de fin de morceau. « Discussion entre
				morceaux » traite comme un blanc ce qui est bien plus faible que le jeu du
				groupe ; à 0, seul le seuil de silence décide. Relancer remet à
				zéro les morceaux choisis et les retouches.
			</span>
		</div>
	</fieldset>

	</details>

	<!-- Destination -->
	{#if personal}
		<fieldset>
			<legend>Mon espace perso</legend>
			<label class="form-label">
				Titre commun
				<input class="form-input" type="text" bind:value={baseTitle} maxlength="180" disabled={creating} />
			</label>
			<p class="hint">
				Chaque passage retenu devient un enregistrement de ton espace perso, sous ce titre
				numéroté — sauf si tu lui en donnes un ci-dessous.
			</p>
		</fieldset>
	{:else}
		<fieldset>
			<legend>Session</legend>
			<label class="form-label">
				Les prises seront ajoutées à
				<select class="form-input" bind:value={sessionId} disabled={creating}>
					{#each data.sessions as s}
						<option value={String(s.id)}>{formatSession(s)}</option>
					{/each}
				</select>
			</label>
		</fieldset>
	{/if}

	<!-- Segments -->
	<fieldset>
		<legend>Segments</legend>
		{#if analysing}
			<p class="hint">Analyse en cours…</p>
		{:else if segments.length === 0}
			<p class="hint">
				Aucun passage sonore détecté avec ces réglages. Baisse le seuil ou la durée
				minimale {personal ? "d'un passage" : "d'une prise"}, puis relance l'analyse.
			</p>
		{:else}
			<p class="hint">
				Clique une borne pour écouter la jointure ({BOUNDARY_MARGIN_S} s de part et d'autre),
				« Ajuster » pour la déplacer, couper un segment en deux ou le recoller au suivant.
			</p>
			<ul class="segments">
				{#each segments as segment, i (i)}
					{#if !musical || showDropped || segment.kept}
					<li
						id="segment-{i}"
						class="segment"
						class:dropped={!segment.kept}
						class:missing={!personal && segment.kept && !segment.song_id}
					>
						<button
							type="button"
							class="play"
							onclick={() => toggleSegment(i)}
							aria-label="Écouter le segment {i + 1}"
						>
							<Icon name={isPlaying({ kind: 'segment', index: i }) ? 'pause' : 'play'} size="0.9rem" />
						</button>

						<span class="times">
							<span class="range">
								<button
									type="button"
									class="edge"
									class:playing={isPlaying({ kind: 'boundary', index: i, edge: 'start' })}
									onclick={() => toggleBoundary(i, 'start')}
									title="Écouter le début"
								>{formatTime(segment.start_s)}</button>
								→
								<button
									type="button"
									class="edge"
									class:playing={isPlaying({ kind: 'boundary', index: i, edge: 'end' })}
									onclick={() => toggleBoundary(i, 'end')}
									title="Écouter la fin"
								>{formatTime(segment.end_s)}</button>
							</span>
							{#if segment.outside_trim && !segment.kept}
								<span class="trimmed-tag">Écarté au recadrage</span>
							{/if}
							{#if isPlaying({ kind: 'segment', index: i })}
								<span class="hint">{formatTime(playhead - segment.start_s)} / {formatTime(segment.end_s - segment.start_s)}</span>
								<input type="range" class="seek" aria-label="Position dans le segment {i + 1}"
									min={segment.start_s} max={segment.end_s} step="0.1" value={playhead}
									oninput={(event) => {
										if (audioEl) audioEl.currentTime = event.currentTarget.valueAsNumber
									}} />
							{:else}
								<span class="hint">{formatTime(segment.end_s - segment.start_s)}</span>
							{/if}
						</span>

						<div class="song">
							{#if personal}
								<input
									class="form-input"
									type="text"
									bind:value={segment.title}
									placeholder={segment.kept ? defaultTitle(i) : 'Écarté'}
									maxlength="200"
									aria-label="Titre du passage {i + 1}"
									disabled={!segment.kept || creating}
								/>
							{:else}
								<SongSelect
									{songs}
									bind:value={segment.song_id}
									oncreate={(song) => (songs = sortedWithSong(songs, song))}
									ariaLabel="Morceau du segment {i + 1}"
									emptyLabel="— Morceau —"
									placeholderAt={importedAt}
									disabled={!segment.kept || creating || naming}
								/>
								{@const prediction = segment.song_id === String(segment.match?.song_id) ? segment.match : undefined}
								<TakeChoice bind:value={segment.completeness} auto={prediction?.completeness}
									coverage={prediction?.coverage_pct} disabled={!segment.kept || creating} />
								{#each pausesOf(segment) as pause (pause[0])}
									<span class="hint rejoined">
										Recollé : pause à
										<button type="button" class="edge" title="Écouter la pause"
											onclick={() => playRange(pause[0] - BOUNDARY_MARGIN_S, pause[1] + BOUNDARY_MARGIN_S, { kind: 'segment', index: i })}
										>{formatTime(pause[0])}</button>
										· <button type="button" class="btn-link" disabled={creating}
											onclick={() => separateAt(i, pause)}>Séparer</button>
									</span>
								{/each}
								{#if segment.original_start_s != null && segment.original_end_s != null}
									<button type="button" class="btn-link" disabled={creating}
										onclick={() => {
											stopPreview()
											const bounds = limitsFor(i)
											segment.start_s = Math.max(bounds.min, segment.original_start_s!)
											segment.end_s = Math.min(bounds.max, segment.original_end_s!)
											segment.original_start_s = segment.original_end_s = undefined
											if (segment.match) {
												delete segment.match.coverage_pct
												delete segment.match.completeness
											}
										}}>Bornes affinées · rétablir {formatTime(segment.original_start_s)} – {formatTime(segment.original_end_s)}</button>
								{/if}
								{#if segment.match && segment.song_id === String(segment.match.song_id)}
									<span class="hint">{segment.match.strong ? 'Titre reconnu · à confirmer' : 'Suggestion retenue'}</span>
								{:else if segment.match && !segment.song_id && segment.kept}
									<button type="button" class="btn-link same-song" disabled={creating || naming}
										onclick={() => (segment.song_id = String(segment.match?.song_id))}>
										Proposition à vérifier · {songs.find((s) => s.id === segment.match?.song_id)?.title}
									</button>
								{:else if musical && !segment.song_id && segment.kept}
									<span class="hint">Titre non reconnu</span>
								{/if}
								{#if segment.kept && !segment.song_id}
									{@const same = previousSong(i)}
									{#if same}
										<button
											type="button"
											class="btn-link same-song"
											onclick={() => (segment.song_id = same.id)}
											disabled={creating || naming}
										>Même morceau que le segment {same.rank} ({same.title})</button>
									{/if}
								{/if}
							{/if}
						</div>

						<button
							type="button"
							class="btn btn-ghost btn-sm adjust"
							onclick={() => (editingIndex = editingIndex === i ? null : i)}
							aria-expanded={editingIndex === i}
							disabled={creating}
						>
							{editingIndex === i ? 'Fermer' : 'Ajuster'}
						</button>

						<button
							type="button"
							class="btn btn-ghost btn-sm drop"
							onclick={() => {
								segment.kept = !segment.kept
								if (!segment.kept && playing?.index === i) stopPreview()
							}}
							disabled={creating}
						>
							{segment.kept ? 'Écarter' : 'Rétablir'}
						</button>

						{#if editingIndex === i}
							<div class="editor">
								{#each [{ edge: 'start' as Edge, label: 'Début' }, { edge: 'end' as Edge, label: 'Fin' }] as row}
									<div class="nudge">
										<span class="nudge-label">{row.label}</span>
										<button type="button" class="btn btn-secondary btn-sm" onclick={() => nudge(i, row.edge, -5)}>−5 s</button>
										<button type="button" class="btn btn-secondary btn-sm" onclick={() => nudge(i, row.edge, -0.5)}>−0,5 s</button>
										<span class="nudge-value">
											{formatTime(row.edge === 'start' ? segment.start_s : segment.end_s)}
										</span>
										<button type="button" class="btn btn-secondary btn-sm" onclick={() => nudge(i, row.edge, 0.5)}>+0,5 s</button>
										<button type="button" class="btn btn-secondary btn-sm" onclick={() => nudge(i, row.edge, 5)}>+5 s</button>
									</div>
								{/each}

								<div class="nudge">
									<button
										type="button"
										class="btn btn-secondary btn-sm"
										onclick={() => splitAt(i)}
										disabled={!canSplitAt(i)}
										title={canSplitAt(i)
											? `Couper à ${formatTime(playhead)}`
											: 'Place la lecture à l’intérieur du segment pour couper'}
									>
										Couper à la lecture ({formatTime(playhead)})
									</button>
									<button
										type="button"
										class="btn btn-secondary btn-sm"
										onclick={() => mergeWithNext(i)}
										disabled={i >= segments.length - 1 || (musical && !showDropped && !segments[i + 1]?.kept)}
									>
										Fusionner avec le suivant
									</button>
								</div>
							</div>
						{/if}
					</li>
					{/if}
				{/each}
			</ul>
		{/if}
	</fieldset>

	<!-- Collée en bas : la liste de segments est longue, et « Créer » ne doit pas se chercher. -->
	<div class="actions">
		{#if blocker}
			<div class="blocker" role="status">
				<p class="hint">
					{#if unassigned > 0 && !analysing && kept.length > 0 && (personal || sessionId)}
						{kept.length - unassigned} sur {kept.length} nommés ·
						<button type="button" class="btn-link" onclick={goToFirstUnassigned}>{blocker} Voir le premier</button>
					{:else}
						{blocker}
					{/if}
				</p>
				{#if unassigned > 0 && !analysing}
					<button type="button" class="btn btn-secondary btn-sm" onclick={nameLater} disabled={naming || creating}>
						{naming ? 'Création…' : 'Nommer plus tard'}
					</button>
				{/if}
			</div>
		{/if}
		<div class="actions-row">
			<button type="button" class="btn btn-ghost" onclick={() => (confirmAbandonOpen = true)} disabled={creating}>
				Abandonner l'import
			</button>
			<button
				type="button"
				class="btn btn-primary"
				onclick={createTakes}
				disabled={creating || naming || blocker !== null}
			>
				{#if creating}
					Découpe en cours…
				{:else if personal}
					Créer {kept.length} enregistrement{kept.length > 1 ? 's' : ''}
				{:else}
					Créer {kept.length} prise{kept.length > 1 ? 's' : ''}
				{/if}
			</button>
		</div>
	</div>

	<ConfirmDialog
		open={confirmAbandonOpen}
		level="danger"
		title="Abandonner l'import ?"
		message="Le fichier envoyé et la découpe en cours seront supprimés du serveur. Les prises ou enregistrements déjà créés depuis cet import sont conservés. Pour recommencer, il faudra renvoyer le fichier."
		confirmLabel="Abandonner l'import"
		onConfirm={abandon}
		onCancel={() => (confirmAbandonOpen = false)}
	/>
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}


	h1 {
		font-size: var(--text-xl);
		margin: 0;
	}


	.source { margin: 0; font-size: var(--text-sm); }

	summary { cursor: pointer; margin-bottom: 0.6rem; }

	.hint {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
		font-weight: 400;
		margin: 0;
	}

	fieldset {
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		padding: 1rem;
		margin: 0;
	}

	legend {
		font-weight: 700;
		font-size: var(--text-sm);
		text-transform: uppercase;
		color: var(--color-text-secondary);
		padding: 0 0.25rem;
	}

	/* ── Survol ─────────────────────────────────────────────────────────── */

	.overview {
		position: relative;
		height: 56px;
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	.overview svg {
		width: 100%;
		height: 100%;
		display: block;
	}

	.overview path {
		stroke: var(--color-mid);
		stroke-width: 1px;
		fill: none;
	}

	.block {
		position: absolute;
		top: 0;
		bottom: 0;
		min-width: 2px;
		padding: 0;
		border: 0;
		border-left: 1px solid var(--color-accent);
		border-right: 1px solid var(--color-accent);
		background: rgba(226, 94, 54, 0.18);
		cursor: pointer;
	}

	.block:hover { background: rgba(226, 94, 54, 0.3); }

	.block.playing { background: rgba(226, 94, 54, 0.42); }

	.block.dropped {
		background: transparent;
		border-color: var(--color-border);
	}

	.block-index {
		position: absolute;
		top: 2px;
		left: 3px;
		font-size: var(--text-2xs);
		color: var(--color-text-secondary);
	}

	.playhead {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 1px;
		background: var(--color-ink);
		pointer-events: none;
	}

	/* ── Réglages ───────────────────────────────────────────────────────── */

	.sliders {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 0.75rem;
	}

	.value {
		font-weight: 400;
		color: var(--color-text-secondary);
	}

	.sliders input[type='range'] { width: 100%; }

	.reanalyse {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin-top: 0.8rem;
		flex-wrap: wrap;
	}

	/* ── Segments ───────────────────────────────────────────────────────── */

	.segments {
		list-style: none;
		margin: 0.6rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}

	.segment {
		display: grid;
		grid-template-columns: auto 1fr minmax(0, 12rem) auto auto;
		align-items: center;
		gap: 0.6rem;
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--color-border-light);
	}

	.segment:last-child { border-bottom: 0; }

	.segment.dropped { opacity: 0.45; }
	.trim-note {
		display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;
		margin: 0 0 0.75rem; padding: 0.5rem 0.75rem;
		border: 1px solid var(--color-warning-border); border-radius: var(--radius-md);
		background: var(--color-warning-bg); color: var(--color-warning-text); font-size: var(--text-sm);
	}
	.trimmed-tag { display: block; font-size: var(--text-xs); color: var(--color-warning-text); }

	.play {
		width: 2rem;
		height: 2rem;
		border: 1px solid var(--color-border-input);
		border-radius: 50%;
		background: var(--color-bg);
		cursor: pointer;
		font-size: 0.7rem;
		line-height: 1;
	}

	.play:hover { background: var(--color-bg-muted); }

	.seek { width: 100%; min-width: 0; cursor: pointer; }

	.times {
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: 1.3;
	}

	.range {
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		color: var(--color-text-muted);
	}

	.edge {
		border: 0;
		background: none;
		padding: 0 0.1rem;
		font: inherit;
		color: var(--color-text);
		cursor: pointer;
		border-bottom: 1px dotted var(--color-border);
	}

	.edge:hover { color: var(--color-accent-dark); }

	.edge.playing {
		color: var(--color-accent-dark);
		border-bottom-style: solid;
		border-bottom-color: var(--color-accent);
	}

	.song { min-width: 0; }
	.rejoined { display: block; margin: 0.3rem 0; }
	.same-song {
		display: block;
		max-width: 100%;
		margin-top: 0.2rem;
		font-size: var(--text-xs);
		text-align: left;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.song :global(select) { font-size: var(--text-sm); }

	/* ── Retouche d'un segment ──────────────────────────────────────────── */

	.editor {
		grid-column: 1 / -1;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		margin: 0.35rem 0 0.5rem;
		padding: 0.6rem;
		background: var(--color-bg-subtle);
		border-radius: var(--radius-md);
	}

	.nudge {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex-wrap: wrap;
	}

	.nudge-label {
		width: 3.2rem;
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.nudge-value {
		min-width: 4rem;
		text-align: center;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
	}

	.guide { margin: -0.5rem 0 0; font-size: var(--text-sm); }

	.segment.missing {
		box-shadow: inset 3px 0 0 var(--color-warning-border);
		padding-left: 0.5rem;
	}

	.blocker {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.blocker .hint { margin: 0; }

	.actions {
		position: sticky;
		bottom: var(--footer-actions-h);
		z-index: 5;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.6rem 0;
		background: var(--color-bg);
		border-top: 1px solid var(--color-border-light);
	}

	.actions-row {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
	}

	@media (max-width: 640px) {
		.segment {
			grid-template-columns: auto 1fr auto;
			grid-template-areas:
				'play times drop'
				'song song adjust'
				'edit edit edit';
		}

		.play { grid-area: play; }
		.times { grid-area: times; }
		.song { grid-area: song; }
		.adjust { grid-area: adjust; }
		.drop { grid-area: drop; }
		.editor { grid-area: edit; }
	}
</style>
