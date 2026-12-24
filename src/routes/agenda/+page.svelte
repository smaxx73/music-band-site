<script lang="ts">
	import { scrollBehavior } from '$lib/motion'
	import { formatDateOnly, localDateOnly, relativeDayLabel } from '$lib/date'
	import { type SessionType } from '$lib/types'
	import type { PageData, Snapshot } from './$types'
	import { tick, untrack } from 'svelte'
	import { MediaQuery } from 'svelte/reactivity'
	import { beforeNavigate, goto, invalidateAll, replaceState } from '$app/navigation'
	import { page } from '$app/state'
	import Icon from '$lib/components/Icon.svelte'
	import AgendaHeader from '$lib/components/AgendaHeader.svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import DateFields from '$lib/components/DateFields.svelte'
	import NewDateForm, { type CreatedDate } from '$lib/components/NewDateForm.svelte'
	import { draftBody, emptyDraft } from '$lib/date-draft'
	import { findPlace, locationDetails, type Coords, type GroupPlace } from '$lib/places'
	import EventAttendance from '$lib/components/EventAttendance.svelte'
	import type { BusyDay, EventAttendance as EventAttendanceData } from '$lib/attendance'
	import { eventEndTime, formatEventTime } from '$lib/event-time'
	import SessionCover from '$lib/components/SessionCover.svelte'
	import TimeGrid from '$lib/components/TimeGrid.svelte'
	import CalendarViewSwitch from '$lib/components/CalendarViewSwitch.svelte'
	import { canTransition, runTransition } from '$lib/view-transition'
	import { rememberCalendar } from '$lib/calendar-memory'
	import MonthPicker from '$lib/components/MonthPicker.svelte'
	import { addDays, calendarDayUrl, calendarUrl, dayForKey, daysBetween, gridRange, periodLabel, periodRange, sessionUrl, shiftPeriod, type CalendarView } from '$lib/calendar-period'
	import EventProgram from '$lib/components/EventProgram.svelte'
	import type { EventProgramSong } from '$lib/types'

	let { data }: { data: PageData } = $props()

	type CalendarEventRow = {
		id: number
		date: string
		type: 'indisponibilite' | SessionType
		author: string
		user_id: number | null
		title: string | null
		notes: string | null
		location: string | null
		session_id: number | null
		location_lat: number | null
		location_lon: number | null
		start_time: string | null
		duration_min: number | null
		attendance_requested: boolean
	}

	// Lieux du groupe, pour relire l'adresse d'un lieu d'événement : c'est l'étiquette qui
	// la désigne. Une indisponibilité n'en a pas — son lieu est personnel.
	const places = $derived(data.places as GroupPlace[])

	function eventLocation(event: CalendarEventRow) {
		const coords: Coords | null =
			event.location_lat !== null && event.location_lon !== null
				? { lat: event.location_lat, lon: event.location_lon }
				: null
		const place = event.type === 'indisponibilite' ? null : findPlace(places, event.location)
		return locationDetails(event.location, place, coords)
	}

	const events = $derived(data.events as unknown as CalendarEventRow[])
	const userName = $derived(data.userName as string)
	const userId = $derived(data.userId as number)

	// Présences par événement ; une réponse ou une relance les remplace sur place, sans
	// recharger le mois.
	let attendance = $derived(data.attendance as Record<number, EventAttendanceData>)

	function attendanceFor(event: CalendarEventRow): EventAttendanceData {
		return (
			attendance[event.id] ?? {
				event_id: event.id,
				requested: event.attendance_requested,
				open: false,
				members: []
			}
		)
	}

	function updateAttendance(updated: EventAttendanceData) {
		attendance = { ...attendance, [updated.event_id]: updated }
	}

	const programs = $derived(data.programs as Record<number, EventProgramSong[]>)

	const view = $derived(data.view)
	const range = $derived(periodRange(view, data.date))
	const inPeriod = (day: string) => day >= range.from && day < range.to
	const days = $derived(daysBetween(range.from, range.to))

	// Le mois en semaines entières. Les cases hors du mois restent vides, sauf dans la semaine
	// repliée du téléphone, qui se lit d'un mois à l'autre.
	const calDays = $derived.by(() => {
		const { from, to } = gridRange('mois', data.date)
		return daysBetween(from, to)
	})

	const eventsForDay = (day: string) => events.filter((e) => e.date === day)
	const groupEventsForDay = (day: string) => eventsForDay(day).filter((e) => e.type !== 'indisponibilite')

	const groupEvents = $derived(events.filter((e) => e.type !== 'indisponibilite' && inPeriod(e.date)))

	const unavailsForDay = (day: string) => eventsForDay(day).filter((e) => e.type === 'indisponibilite')

	// Membres pris ce jour-là par un autre groupe. Un jour qu'on a levé ne revient qu'à soi,
	// pour pouvoir le rétablir : il ne compte pas comme une indisponibilité dans la grille.
	const busyForDay = (day: string) => (data.busyDays as BusyDay[]).filter((b) => b.date === day)

	/** Les absences de la période, pour la grille horaire. */
	const absences = $derived([
		...events.filter((e) => e.type === 'indisponibilite').map((e) => ({ date: e.date, name: e.author })),
		...(data.busyDays as BusyDay[]).filter((b) => !b.lifted)
			.map((b) => ({ date: b.date, name: b.name, title: `${b.name} : pris ce jour-là` }))
	])

	let busySaving = $state(false)
	let busyError = $state<{ date: string; message: string } | null>(null)

	async function setBusy(date: string, busy: boolean) {
		busySaving = true
		busyError = null
		try {
			const res = await fetch('/api/agenda/busy-days', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ date, busy })
			})
			if (!res.ok) {
				busyError = { date, message: (await res.json().catch(() => ({}))).error ?? 'Modification non enregistrée.' }
			}
			// Même refusé : la réponse qui causait le signal a pu changer entre-temps.
			await invalidateAll()
		} catch {
			busyError = { date, message: 'Erreur réseau.' }
		} finally {
			busySaving = false
		}
	}

	// Jour de l'appareil : `toISOString` donnerait celui de Greenwich, et la case du jour
	// resterait sur la veille jusqu'à 1 h ou 2 h du matin.
	const today = localDateOnly()

	/** Changer de vue garde le jour qu'on regarde : celui choisi, aujourd'hui, sinon le premier. */
	const viewUrl = (target: CalendarView) =>
		selectedDay ? calendarDayUrl(target, selectedDay) : calendarUrl(target, inPeriod(today) ? today : range.from)

	// La liste ramène à cette période.
	$effect(() => rememberCalendar(calendarUrl(view, data.date)))

	// Feuilleter n'empile pas l'historique : « retour » quitte l'agenda, il ne refait pas le
	// chemin mois par mois.
	function showPeriod(day: string) {
		selectedDay = null
		goto(calendarUrl(view, day), { replaceState: true, noScroll: true, keepFocus: true })
	}

	/** L'adresse suit le jour choisi, sans rien recharger : elle se copie et se recharge telle quelle. */
	function rememberDay() {
		replaceState(selectedDay ? calendarDayUrl(view, selectedDay) : calendarUrl(view, data.date), page.state)
	}

	function closeDay() {
		animateFold('close', () => {
			selectedDay = null
			rememberDay()
		})
	}

	// Revenir en arrière recharge l'adresse d'arrivée, pas celle que `rememberDay` a posée :
	// c'est cette copie qui rend le jour qu'on regardait, ou le mois si on l'avait refermé.
	export const snapshot: Snapshot<{ day: string | null; adding: boolean }> = {
		capture: () => ({ day: selectedDay, adding: formOpen && !editingEvent }),
		restore: ({ day, adding }) => {
			if (view === 'jour') return
			if (day === null) selectedDay = null
			else if (inPeriod(day)) openDayPanel(day, adding)
		}
	}

	/** Une date qu'on vient d'écrire, au besoin dans une autre période de la même vue. */
	async function showWritten(day: string) {
		if (inPeriod(day)) {
			await animateFold('close', () => {
				openDayPanel(day, false)
				rememberDay()
			})
			await invalidateAll()
		} else {
			openDayPanel(day, false)
			await goto(calendarDayUrl(view, day), { replaceState: true, noScroll: true })
		}
	}

	// Form state
	let selectedDay: string | null = $state(null)
	// L'événement qu'on modifie, en brouillon : rien n'est appliqué avant « Enregistrer ».
	let draft = $state(emptyDraft('', 'repetition'))
	let submitting = $state(false)
	let formError = $state('')
	// Le formulaire d'ajout est replié derrière un bouton : on ouvre un jour bien plus
	// souvent pour voir qui vient que pour ajouter.
	let formOpen = $state(false)
	// « Nouvelle date » de l'en-tête : la même fenêtre que dans la liste.
	let createOpen = $state(false)
	// Le créneau touché sur la grille horaire, dont part cette fenêtre.
	let slot = $state<{ date: string; start: string } | null>(null)

	function openCreate(from: typeof slot = null) {
		slot = from
		createOpen = true
	}

	// « + Ajouter › Nouvelle date » vise `/agenda?nouvelle`. Déjà sur le calendrier, la fenêtre
	// s'ouvre sur place, au jour choisi : rien ne se recharge.
	beforeNavigate((navigation) => {
		const to = navigation.to?.url
		if (navigation.type !== 'link' || to?.pathname !== '/agenda' || !to.searchParams.has('nouvelle')) return
		navigation.cancel()
		openCreate()
	})

	// Le même lien ouvert dans un nouvel onglet.
	$effect(() => {
		if (!page.url.searchParams.has('nouvelle')) return
		untrack(() => openCreate())
		goto('/agenda', { replaceState: true, noScroll: true, keepFocus: true })
	})

	/** Depuis la grille horaire : le jour, et la date touchée amenée à l'écran. */
	function selectFromGrid(day: string, event?: CalendarEventRow) {
		if (!event && selectedDay === day && view === 'semaine') {
			closeDay()
			return
		}
		openDayPanel(day, event ? false : undefined)
		rememberDay()
		tick().then(() => (event ? document.getElementById(`date-${event.id}`) : dayPanel)?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() }))
	}

	const PHONE_QUERY = '(max-width: 640px)'

	// Où va le panneau du jour : à côté du calendrier s'il y a la place, sinon par-dessus. Dessous,
	// il s'ouvrait hors de l'écran. Deux exceptions : au téléphone, le mois se replie sur la
	// semaine et le panneau se lit juste après ; la vue jour garde le sien dans la page, et n'y
	// superpose que la saisie.
	const wide = new MediaQuery('(min-width: 1200px)')
	const medium = new MediaQuery('(min-width: 800px)')
	const phone = new MediaQuery(PHONE_QUERY)
	const overlay = $derived(
		!wide.current && (view === 'jour' ? formOpen && !medium.current : !(phone.current && view === 'mois'))
	)
	// Du côté opposé au jour choisi, qui reste visible.
	const overlayLeft = $derived(selectedDay !== null && daysBetween(periodRange('semaine', selectedDay).from, selectedDay).length >= 4)

	/** Échap ferme le panneau superposé, jamais une saisie en cours. */
	function onKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented || !overlay || formOpen) return
		// Échap y referme le choix du mois, rien d'autre.
		if ((event.target as Element).closest?.('.month-picker')) return
		if (createOpen || pendingDelete || pendingEdit) return
		closeDay()
	}

	let header: HTMLElement | undefined = $state()

	function selectDay(day: string) {
		if (selectedDay === day) {
			closeDay()
		} else if (!inPeriod(day)) {
			// Un jour du mois voisin, dans la semaine repliée : son mois se charge.
			goto(calendarDayUrl('mois', day), { replaceState: true, noScroll: true, keepFocus: true })
		} else {
			animateFold('open', () => {
				openDayPanel(day)
				rememberDay()
				return revealWeek()
			}, day)
		}
	}

	/**
	 * Au téléphone, le mois se replie sur la semaine du jour choisi et le panneau se lit
	 * juste dessous. Si l'on avait fait défiler la grille, on remonte au titre du mois pour
	 * que la bande de la semaine soit à l'écran.
	 */
	async function revealWeek() {
		if (!window.matchMedia(PHONE_QUERY).matches) return
		await tick().then(() => {
			if (header && header.getBoundingClientRect().top < 0) {
				// Dans une transition, c'est elle qui montre le trajet.
				header.scrollIntoView({ block: 'start', behavior: foldedWeek === null ? scrollBehavior() : 'auto' })
			}
		})
	}

	// Rangée (semaine) du jour choisi dans la grille : au téléphone, seule elle reste.
	const selectedWeek = $derived(selectedDay === null ? null : Math.floor(calDays.indexOf(selectedDay) / 7))

	// Au téléphone, un jour choisi replie le mois sur sa semaine : le titre et les flèches
	// parlent alors de cette semaine, seule à l'écran.
	const weekOnly = $derived(phone.current && view === 'mois' && selectedDay !== null)

	// Au téléphone, replier et déplier s'animent : la semaine touchée glisse à sa nouvelle place, et
	// c'est ce repère qui dit qu'on n'a pas changé de page. Nommée le temps du trajet seulement.
	let foldedWeek = $state<number | null>(null)
	let folds = 0

	async function animateFold(direction: 'open' | 'close', change: () => void | Promise<void>, day = selectedDay) {
		if (!phone.current || view !== 'mois' || day === null || !canTransition()) return change()
		const id = ++folds
		foldedWeek = Math.floor(calDays.indexOf(day) / 7)
		await tick()
		try {
			await runTransition(`fold-${direction}`, change)
		} finally {
			// L'arrivée est photographiée à l'image suivante : les noms doivent y être encore.
			setTimeout(() => { if (id === folds) foldedWeek = null }, 400)
		}
	}

	const cancelEntry = () => animateFold('close', () => openDayPanel(selectedDay!, false))
	const foldName = (index: number) => (Math.floor(index / 7) === foldedWeek ? `week-day-${index % 7}` : undefined)

	const shownView = $derived<CalendarView>(weekOnly ? 'semaine' : view)

	// Une saisie au téléphone est un écran de passage : il n'y reste que la semaine et les champs,
	// qui n'avaient sinon qu'un quart de la hauteur. `data-entering` efface aussi les barres de
	// l'application (+layout.svelte). « Annuler » et la croix font tout revenir.
	const entering = $derived(weekOnly && formOpen)
	let wasEntering = false
	$effect(() => {
		if (entering === wasEntering) return
		wasEntering = entering
		// Ce qui disparaît ou revient au-dessus déplacerait la page sous le doigt.
		tick().then(() => window.scrollTo({ top: 0, behavior: 'instant' }))
	})

	function shift(direction: -1 | 1) {
		if (weekOnly) shiftWeek(direction)
		else showPeriod(shiftPeriod(view, data.date, direction))
	}

	// Au clavier, la grille est un seul arrêt de tabulation ; les flèches y passent d'un jour à
	// l'autre, et Entrée ouvre. Un seul jour est donc atteignable par Tab.
	let focusedDay = $state<string | null>(null)
	const tabDay = $derived(
		weekOnly ? selectedDay : ([focusedDay, selectedDay, today].find((day) => day !== null && inPeriod(day)) ?? range.from)
	)
	let calendar: HTMLElement | undefined = $state()

	async function onDayKeydown(event: KeyboardEvent, day: string) {
		if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
		const target = dayForKey(event.key, day)
		if (!target) return
		event.preventDefault()
		if (!inPeriod(target)) {
			selectedDay = null
			await goto(calendarUrl('mois', target), { replaceState: true, noScroll: true, keepFocus: true })
			await tick()
		}
		calendar?.querySelector<HTMLElement>(`[data-day="${target}"]`)?.focus()
	}

	/** Semaine précédente ou suivante, au même jour de la semaine ; un autre mois se recharge. */
	function shiftWeek(direction: -1 | 1) {
		if (selectedDay === null) return
		const target = addDays(selectedDay, 7 * direction)
		// On feuillette : un jour vide n'ouvre pas son formulaire, qui effacerait le calendrier.
		openDayPanel(target, false)
		if (inPeriod(target)) rememberDay()
		else goto(calendarDayUrl('mois', target), { replaceState: true, noScroll: true })
	}

	/** Un jour sans événement s'ouvre sur le formulaire : on l'a touché pour y ajouter. */
	function openDayPanel(day: string, form = eventsForDay(day).length === 0 && busyForDay(day).length === 0) {
		selectedDay = day
		formOpen = form
		formError = ''
		editingEvent = null
	}

	// Jour demandé par l'URL (`?date=`) : panneau ouvert d'emblée, et amené à l'écran —
	// sur téléphone, il est sous toute la grille du mois. Suivi par valeur, pour qu'un
	// rechargement des données après un ajout ne rouvre pas un jour refermé.
	// `&ajouter` (« Ajouter une date » du tableau de bord) l'ouvre sur le formulaire.
	// La vue jour, elle, garde toujours son panneau.
	const opening = $derived([view, data.date, data.openDate, data.openForm, data.editEventId].join())
	let dayPanel: HTMLElement | undefined = $state()
	$effect(() => {
		void opening
		// Ni les événements ni le reste des données ne doivent relancer l'ouverture.
		untrack(() => {
			if (view === 'jour') {
				openDayPanel(data.date, false)
				return
			}
			const day = data.openDate
			if (!day) {
				if (selectedDay && !inPeriod(selectedDay)) selectedDay = null
				return
			}
			// Déjà ouvert, au changement de vue par exemple : une saisie en cours y reste.
			if (selectedDay !== day || data.openForm) openDayPanel(day, data.openForm || undefined)
			const event = eventsForDay(day).find((e) => e.id === data.editEventId)
			if (event && canEdit(event)) startEdit(event)
			// Au téléphone, le panneau suit la semaine repliée : défiler jusqu'à lui la ferait
			// sortir de l'écran.
			if (window.matchMedia(PHONE_QUERY).matches) revealWeek()
			else tick().then(() => dayPanel?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() }))
		})
	})

	/** Replié, le formulaire laisse voir la date qu'on vient d'ajouter, au besoin dans un autre mois. */
	async function dateCreated({ date }: CreatedDate) {
		createOpen = false
		await showWritten(date)
	}

	/** Une zone de texte qui prend le focus ignore sa marge de défilement : elle resterait sous
	    les boutons collés en bas du formulaire. */
	function revealField(event: FocusEvent) {
		if (event.target instanceof HTMLTextAreaElement) event.target.scrollIntoView({ block: 'nearest' })
	}

	let editingEvent = $state<CalendarEventRow | null>(null)
	let formHeading: HTMLElement | undefined = $state()

	// Déplacer une date remet ses présences en cause : le dire avant d'enregistrer.
	const moveNotice = $derived.by(() => {
		if (!editingEvent || editingEvent.type === 'indisponibilite' || !draft.date || draft.date === editingEvent.date) return ''
		const answers = attendanceFor(editingEvent).members.filter((member) => member.response).length
		const erased = answers === 0 ? '' : answers === 1 ? 'La réponse déjà donnée sera effacée. ' : `Les ${answers} réponses déjà données seront effacées. `
		const actual = editingEvent.session_id && draft.date > today ? ' Les présences réelles seront à confirmer.' : ''
		return `${erased}${draft.date >= today ? 'Le groupe sera prévenu, et on lui redemandera qui vient.' : ''}${actual}`.trim()
	})

	// Une date passée n'a plus de travail à prévoir : on ne garde que le programme qu'elle a.
	const showProgramField = $derived(
		editingEvent !== null && (editingEvent.date >= today || (programs[editingEvent.id] ?? []).length > 0)
	)

	function startEdit(event: CalendarEventRow) {
		editingEvent = event
		draft = {
			...emptyDraft(event.date, event.type),
			title: event.title ?? '',
			notes: event.notes ?? '',
			location: event.location ?? '',
			coords:
				event.location_lat !== null && event.location_lon !== null
					? { lat: event.location_lat, lon: event.location_lon }
					: null,
			start: event.start_time ?? '',
			end: eventEndTime(event.start_time, event.duration_min) ?? '',
			program: [...(programs[event.id] ?? [])]
		}
		formError = ''
		formOpen = true
		// Le bouton cliqué vient de disparaître : le focus suit, et amène le formulaire à l'écran.
		tick().then(() => formHeading?.focus())
	}

	// L'événement dont on confirme les modifications.
	let pendingEdit = $state<CalendarEventRow | null>(null)

	/** Ce que l'enregistrement va changer, dans l'ordre du formulaire. */
	function changedFields(event: CalendarEventRow): string[] {
		const differs = (typed: string, saved: string | null) => typed.trim() !== (saved ?? '')
		const changes: string[] = []
		if (draft.type !== event.type) changes.push('le type')
		if (draft.date !== event.date) changes.push('la date')
		if (differs(draft.title, event.title)) changes.push('le titre')
		if (event.type !== 'indisponibilite') {
			const savedEnd = eventEndTime(event.start_time, event.duration_min)
			if (differs(draft.start, event.start_time) || (draft.start && differs(draft.end, savedEnd))) changes.push('l’heure')
			const savedProgram = (programs[event.id] ?? []).map((song) => song.id).join()
			if (draft.program.map((song) => song.id).join() !== savedProgram) changes.push('le programme')
		}
		const coordsDiffer = (draft.coords?.lat ?? null) !== event.location_lat || (draft.coords?.lon ?? null) !== event.location_lon
		if (differs(draft.location, event.location) || coordsDiffer) changes.push('le lieu')
		if (differs(draft.notes, event.notes)) changes.push('les notes')
		return changes
	}

	const editConfirmMessage = $derived.by(() => {
		if (!pendingEdit) return ''
		const label = pendingEdit.title || TYPE_LABELS[pendingEdit.type]
		const changes = new Intl.ListFormat('fr', { style: 'long', type: 'conjunction' }).format(changedFields(pendingEdit))
		return `À modifier pour « ${label} » : ${changes}. ${moveNotice}`.trim()
	})

	/** Rien de changé : rien à confirmer, le formulaire se referme comme sur « Annuler ». */
	function requestSave(event: CalendarEventRow) {
		if (changedFields(event).length === 0) cancelEntry()
		else pendingEdit = event
	}

	function confirmEdit() {
		const event = pendingEdit
		pendingEdit = null
		if (event) saveEdit(event)
	}

	async function saveEdit(event: CalendarEventRow) {
		submitting = true
		formError = ''
		const newDate = draft.date
		try {
			const res = await fetch(`/api/agenda/${event.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(draftBody(draft))
			})
			if (!res.ok) {
				formError = (await res.json().catch(() => ({}))).error ?? 'Modification non enregistrée.'
				return
			}
			// Le panneau suit l'événement à sa nouvelle date, au besoin dans un autre mois.
			await showWritten(newDate)
		} catch {
			formError = 'Erreur réseau.'
		} finally {
			submitting = false
		}
	}

	let pendingDelete = $state<CalendarEventRow | null>(null)

	const deleteMessage = $derived.by(() => {
		if (!pendingDelete) return ''
		const label = pendingDelete.title || TYPE_LABELS[pendingDelete.type]
		return `« ${label} » du ${fmtDate(pendingDelete.date)} sera retiré de l’agenda.`
	})

	async function deleteEvent() {
		const event = pendingDelete
		pendingDelete = null
		if (!event) return
		const res = await fetch(`/api/agenda/${event.id}`, { method: 'DELETE' })
		if (res.ok) await invalidateAll()
	}

	function canDelete(event: CalendarEventRow) {
		if (event.type === 'indisponibilite') return event.user_id === userId
		// L'événement d'une session part avec elle : sa page porte la suppression.
		return !event.session_id
	}

	function canEdit(event: CalendarEventRow) {
		return event.type !== 'indisponibilite' || event.user_id === userId
	}

	const PERIOD_LABELS: Record<CalendarView, { previous: string; next: string }> = {
		mois: { previous: 'Mois précédent', next: 'Mois suivant' },
		semaine: { previous: 'Semaine précédente', next: 'Semaine suivante' },
		jour: { previous: 'Jour précédent', next: 'Jour suivant' }
	}

	// Les 4 types de groupe reflètent sessions.type
	const TYPE_LABELS: Record<string, string> = {
		indisponibilite: 'Indisponible',
		repetition: 'Répétition',
		concert: 'Concert',
		studio: 'Studio',
		autre: 'Autre'
	}

	const selectedDayLabel = $derived(
		selectedDay
			? new Date(`${selectedDay}T00:00:00`).toLocaleDateString('fr-FR', {
					weekday: 'long',
					day: 'numeric',
					month: 'long'
				})
			: ''
	)

	function fmtDate(d: string) {
		return new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR')
	}
</script>

<svelte:window onkeydown={onKeydown} />

<svelte:head>
	<title>Agenda</title>
</svelte:head>

<main class="page page-wide agenda" class:day-view={view === 'jour'} class:entering data-entering={entering || undefined}>
	<div class="agenda-top">
		<AgendaHeader oncreate={() => openCreate()} disabled={!data.dateForm} />
	</div>

	<div class="header" bind:this={header}>
		<div class="period">
			<MonthPicker label={periodLabel(shownView, weekOnly && selectedDay ? selectedDay : data.date)} date={selectedDay ?? data.date} {today} onpick={showPeriod} />
		</div>
		{#if !inPeriod(today)}
			<button class="btn btn-secondary btn-sm" onclick={() => showPeriod(today)}>Aujourd'hui</button>
		{/if}
		<div class="arrows">
			<button class="btn btn-ghost nav-arrow" onclick={() => shift(-1)} aria-label={PERIOD_LABELS[shownView].previous} title={PERIOD_LABELS[shownView].previous}><Icon name="chevron-left" /></button>
			<button class="btn btn-ghost nav-arrow" onclick={() => shift(1)} aria-label={PERIOD_LABELS[shownView].next} title={PERIOD_LABELS[shownView].next}><Icon name="chevron-right" /></button>
		</div>
		<div class="view-switch"><CalendarViewSwitch {view} href={viewUrl} /></div>
	</div>

	{#if view === 'mois'}
	<div class="calendar" class:week-only={selectedDay !== null} bind:this={calendar}>
		{#each ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as dow, index}
			<div class="dow-header" style:view-transition-name={foldedWeek === null ? undefined : `week-head-${index}`}>{dow}</div>
		{/each}

		{#each calDays as day, index (day)}
			{@const shown = weekOnly || inPeriod(day)}
			<div
				class="day-cell"
				class:out-of-week={selectedWeek !== null && Math.floor(index / 7) !== selectedWeek}
				class:day-clickable={shown}
				class:day-empty={!shown}
				class:day-outside={!inPeriod(day)}
				class:day-today={day === today}
				class:day-selected={selectedDay === day}
				style:view-transition-name={foldName(index)}
			>
				{#if shown}
					<button
						class="day-number"
						data-day={day}
						tabindex={day === tabDay ? 0 : -1}
						aria-label={formatDateOnly(day, { weekday: 'long', day: 'numeric', month: 'long' })}
						aria-pressed={selectedDay === day}
						onclick={() => selectDay(day)}
						onfocus={() => (focusedDay = day)}
						onkeydown={(e) => onDayKeydown(e, day)}
					>{Number(day.slice(8))}</button>
					<div class="day-events">
						{#each groupEventsForDay(day) as event}
							<div class="event-badge session-type-{event.type}">
								{#if event.start_time}<span class="badge-time">{event.start_time}</span>{/if}
								{event.title || TYPE_LABELS[event.type]}
							</div>
						{/each}
						{#each unavailsForDay(day) as event}
							<div class="event-badge session-type-indisponibilite">
								<Icon name="close" class="unavail-cross" size="0.7rem" />{event.author}
							</div>
						{/each}
						{#each busyForDay(day).filter((b) => !b.lifted) as busy (busy.user_id)}
							<div class="event-badge session-type-indisponibilite" title="{busy.name} : pris ce jour-là">
								<Icon name="close" class="unavail-cross" size="0.7rem" />{busy.name}
							</div>
						{/each}
					</div>
				{/if}
			</div>
		{/each}
	</div>

	{:else}
		<div class="hourly">
			<TimeGrid {days} events={groupEvents} {absences} {today} selected={selectedDay} onselect={selectFromGrid} onslot={(date, start) => openCreate({ date, start })} />
		</div>
	{/if}

	{#if selectedDay !== null && view === 'mois'}
		<!-- Au téléphone seulement : la grille n'y montre plus que la semaine du jour. -->
		<div class="week-nav">
			<button class="btn-link btn-link-muted" onclick={closeDay}>Tout le mois</button>
		</div>
	{/if}

	{#if selectedDay !== null}
		{@const dayGroupEvents = groupEventsForDay(selectedDay)}
		{@const dayUnavails = unavailsForDay(selectedDay)}
		{@const dayBusy = busyForDay(selectedDay)}

		<div class="day-panel" class:overlay class:left={overlayLeft} class:adding={formOpen} bind:this={dayPanel}>
			<div class="panel-header">
				<!-- La teinte du feuillet est celle de la première date du jour ; neutre s'il n'y en a pas. -->
				<span class="cover" aria-hidden="true">
					<SessionCover date={selectedDay} type={dayGroupEvents.length ? (dayGroupEvents[0].type as SessionType) : 'autre'} />
				</span>
				<div class="panel-heading">
					<h2 class="panel-title">{selectedDayLabel}</h2>
					<span class="panel-when">{relativeDayLabel(selectedDay)}</span>
				</div>
				{#if view !== 'jour'}
					<button class="btn btn-ghost btn-sm" onclick={closeDay} aria-label="Fermer le panneau">
						<Icon name="close" size="0.9rem" />
					</button>
				{/if}
			</div>

			<div class="panel-events">
				<!-- Événements du groupe -->
				{#if dayGroupEvents.length > 0}
					<div class="panel-section">
						<span class="panel-section-label">Événements du groupe</span>
						{#each dayGroupEvents as event}
							{@const program = programs[event.id] ?? []}
							{@const eventAttendance = attendanceFor(event)}
							<div class="event-card" id="date-{event.id}">
								<div class="event-head">
									<span class="event-badge session-type-{event.type} panel-event-type">
										{TYPE_LABELS[event.type]}
									</span>
									{#if event.title}<span class="panel-event-name">{event.title}</span>{/if}
									<div class="event-actions">
										{#if !formOpen}
											<button class="btn btn-ghost btn-sm" onclick={() => animateFold('open', () => startEdit(event))}>Modifier</button>
										{/if}
										{#if canDelete(event)}
											<button
												class="btn btn-ghost btn-sm delete-btn"
												onclick={() => (pendingDelete = event)}
												title="Supprimer"
												aria-label="Supprimer l’événement"
											>
												<Icon name="trash" />
											</button>
										{/if}
									</div>
								</div>
								<div class="event-details">
									{#if event.start_time}
										<span class="panel-event-time">
											<Icon name="clock" size="0.8rem" /> {formatEventTime(event.start_time, event.duration_min)}
										</span>
									{/if}
									{#if event.location}
										{@const details = eventLocation(event)}
										<span class="panel-event-location">
											<Icon name="pin" size="0.8rem" /> {event.location}
											{#if details.address} · {details.address}{/if}
											{#if details.map}
												<a href={details.map} target="_blank" rel="noopener noreferrer">Carte</a>
											{/if}
										</span>
									{/if}
									{#if event.notes}
										<span class="panel-event-notes">{event.notes}</span>
									{/if}
									{#if event.session_id}
										<a href={sessionUrl(event.session_id, view)} class="panel-event-session">
											Ouvrir la session
										</a>
									{:else}
										<a href="/upload?event_id={event.id}" class="link-more panel-event-create">
											Ajouter une prise <Icon name="chevron-right" size="0.9em" />
										</a>
										<a href="/record?event_id={event.id}" class="link-more panel-event-create">
											Enregistrer <Icon name="chevron-right" size="0.9em" />
										</a>
									{/if}
									<span class="panel-event-meta">par {event.author}</span>
								</div>
								{#if program.length > 0}
									<div class="event-section">
										<EventProgram songs={program} />
									</div>
								{/if}
								<!-- Date passée où rien n'a été demandé : le composant ne montrerait rien. -->
								{#if eventAttendance.requested || eventAttendance.members.some((m) => m.response) || event.date >= today}
									<div class="event-section">
										<EventAttendance
											attendance={eventAttendance}
											{userId}
											upcoming={event.date >= today}
											onchange={updateAttendance}
										/>
									</div>
								{/if}
							</div>
						{/each}
					</div>
				{/if}

				<!-- Indisponibilités -->
				{#if dayUnavails.length > 0 || dayBusy.length > 0}
					<div class="panel-section">
						<span class="panel-section-label">Indisponibilités</span>
						{#each dayUnavails as event}
							<div class="panel-event">
								<span class="event-badge session-type-indisponibilite panel-event-type">Indispo</span>
								<div class="panel-event-body">
									<span class="panel-event-name">{event.author}</span>
									{#if event.location}
										<span class="panel-event-location"><Icon name="pin" size="0.8rem" /> {event.location}</span>
									{/if}
									{#if event.notes}
										<span class="panel-event-notes">{event.notes}</span>
									{/if}
								</div>
								<div class="event-actions">
									{#if canEdit(event) && !formOpen}
										<button class="btn btn-ghost btn-sm" onclick={() => animateFold('open', () => startEdit(event))}>Modifier</button>
									{/if}
									{#if canDelete(event)}
										<button
											class="btn btn-ghost btn-sm delete-btn"
											onclick={() => (pendingDelete = event)}
											title="Supprimer"
											aria-label="Supprimer l’événement"
										>
											<Icon name="trash" />
										</button>
									{/if}
								</div>
							</div>
						{/each}
						{#each dayBusy as busy (busy.user_id)}
							{@const mine = busy.user_id === userId}
							<div class="panel-event">
								{#if !busy.lifted}
									<span class="event-badge session-type-indisponibilite panel-event-type">Pris</span>
								{/if}
								<div class="panel-event-body">
									<span class="panel-event-name">{busy.name}</span>
									{#if mine}
										<span class="panel-event-meta">
											{busy.lifted
												? 'Tu restes disponible, malgré ta présence dans un autre groupe.'
												: 'Tu as répondu « Présent » dans un autre groupe. Ce groupe n’en voit pas le détail.'}
										</span>
									{/if}
								</div>
								{#if mine && busy.date >= today}
									<div class="event-actions">
										<button
											class="btn btn-ghost btn-sm"
											disabled={busySaving}
											onclick={() => setBusy(busy.date, busy.lifted)}
										>{busy.lifted ? 'Me signaler pris' : 'Je suis disponible'}</button>
									</div>
								{/if}
							</div>
						{/each}
					</div>
				{/if}
				{#if busyError && busyError.date === selectedDay}
					<p class="message-error" role="alert">{busyError.message}</p>
				{/if}

				{#if dayGroupEvents.length === 0 && dayUnavails.length === 0 && dayBusy.length === 0}
					<p class="empty">Aucun événement ce jour.</p>
				{/if}
			</div>

			<div class="panel-form" onfocusin={revealField}>
				{#if !formOpen}
					<button
						class="btn btn-secondary btn-sm form-toggle"
						onclick={() => animateFold('open', () => { formOpen = true; tick().then(() => dayPanel?.querySelector<HTMLSelectElement>('.panel-form select')?.focus()) })}
					>
						<Icon name="plus" /> Ajouter à ce jour
					</button>
				{:else if data.dateForm && editingEvent}
					{@const target = editingEvent}
					<form class="form-body" onsubmit={(e) => { e.preventDefault(); requestSave(target) }}>
						<h3 class="form-subtitle" tabindex="-1" bind:this={formHeading}>
							{#if target.type === 'indisponibilite'}
								Modifier mon indisponibilité
							{:else}
								Modifier {target.title ? `« ${target.title} »` : 'l’événement'}
							{/if}
						</h3>
						<DateFields bind:draft options={data.dateForm} editing showProgram={showProgramField} disabled={submitting} />
						{#if moveNotice}<p class="form-hint">{moveNotice}</p>{/if}
						{#if formError}<p class="message-error" role="alert">{formError}</p>{/if}
						<div class="form-actions">
							<button type="button" class="btn btn-ghost" onclick={cancelEntry} disabled={submitting}>
								Annuler
							</button>
							<button type="submit" class="btn btn-primary" disabled={submitting || !draft.date}>Enregistrer</button>
						</div>
					</form>
				{:else if data.dateForm}
					<h3 class="form-subtitle add-title">Ajouter à ce jour</h3>
					{#key selectedDay}
						<NewDateForm
							date={selectedDay}
							type="indisponibilite"
							options={data.dateForm}
							oncreated={dateCreated}
							oncancel={cancelEntry}
						/>
					{/key}
				{/if}
			</div>
		</div>
	{:else}
		<!-- Colonne de droite au repos, sur grand écran : sans jour choisi, les dates du mois. -->
		<div class="month-overview">
			<h2 class="panel-title">{view === 'mois' ? 'Dates du mois' : 'Dates de la semaine'}</h2>
			{#if groupEvents.length > 0}
				<ul class="overview-list">
					{#each groupEvents as event (event.id)}
						<li>
							<button class="overview-row" onclick={() => selectDay(event.date)}>
								<span class="cover"><SessionCover date={event.date} type={event.type as SessionType} /></span>
								<span class="overview-title">{event.title || TYPE_LABELS[event.type]}</span>
								{#if event.title || event.start_time || event.location}
									<span class="overview-details">
										{[event.title ? TYPE_LABELS[event.type] : null, formatEventTime(event.start_time, event.duration_min), event.location].filter(Boolean).join(' · ')}
									</span>
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty">{view === 'mois' ? 'Aucune date ce mois-ci.' : 'Aucune date cette semaine.'}</p>
			{/if}
			<p class="overview-hint">{view === 'mois' ? 'Choisis un jour pour voir son détail ou y ajouter un événement.' : 'Touche un créneau vide pour y ajouter une date.'}</p>
		</div>
	{/if}

	{#if createOpen && data.dateForm}
		<Modal title="Nouvelle date" onClose={() => (createOpen = false)}>
			<NewDateForm
				modal
				date={slot?.date ?? selectedDay ?? today}
				start={slot?.start}
				type="repetition"
				options={data.dateForm}
				oncreated={dateCreated}
				oncancel={() => (createOpen = false)}
			/>
		</Modal>
	{/if}

	<ConfirmDialog
		open={pendingDelete !== null}
		level="danger"
		title={pendingDelete?.type === 'indisponibilite' ? 'Supprimer cette indisponibilité ?' : 'Supprimer cet événement ?'}
		message={deleteMessage}
		confirmLabel="Supprimer"
		onConfirm={deleteEvent}
		onCancel={() => (pendingDelete = null)}
	/>

	<ConfirmDialog
		open={pendingEdit !== null}
		level={moveNotice ? 'warning' : 'info'}
		title="Enregistrer les modifications ?"
		message={editConfirmMessage}
		confirmLabel="Enregistrer"
		onConfirm={confirmEdit}
		onCancel={() => (pendingEdit = null)}
	/>
</main>

<style>
	.header {
		/* Sous la barre du haut, collée : sinon le titre du mois finirait dessous. */
		scroll-margin-top: var(--top-bar-h);
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
	}

	.period { flex: 1; min-width: 0; }

	.arrows { display: flex; }

	.nav-arrow {
		min-height: 36px;
		font-size: 1.1rem;
		padding: 0.3rem 0.6rem;
	}

	/* Grille sans cadre ni colonnes : un filet par semaine suffit à la lire, et les dates
	   ressortent. */
	.calendar {
		display: grid;
		/* `minmax(0, …)` : sinon un titre long, qui ne passe pas à la ligne, élargit sa colonne
		   et pousse les jours suivants hors de la grille. */
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}

	.dow-header {
		padding: 0.4rem 0.45rem;
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-text-muted);
	}

	.day-cell {
		min-height: 96px;
		border-top: 1px solid var(--color-border-light);
		padding: 0.35rem;
	}

	/* Toute la case sélectionne le jour, dates comprises, pour viser large au doigt : le bouton
	   du numéro étend sa zone de clic sur elle. Une session s'ouvre depuis le panneau. */
	.day-clickable {
		position: relative;
		transition: background var(--motion-fast);
	}

	.day-number::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	.day-clickable:hover { background: var(--color-bg-subtle); }

	.day-selected,
	.day-selected:hover { background: var(--color-primary); border-radius: var(--radius-lg); }

	.day-outside .day-number { color: var(--color-text-muted); font-weight: 400; }

	.day-selected .day-number { color: #fff; }

	/* Aujourd'hui en orange pâle : le prune plein est au jour choisi. */
	.day-today .day-number { background: var(--color-accent-light); color: var(--color-accent-dark); }

	.day-number {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		font-size: var(--text-xs);
		font-weight: 600;
		border: none;
		background: none;
		cursor: pointer;
		color: var(--color-text);
		transition: background var(--motion-fast);
		padding: 0;
	}

	.day-events {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin-top: 4px;
	}

	.event-badge {
		font-size: var(--text-2xs);
		padding: 2px 6px;
		border-radius: var(--radius-md);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
		display: block;
		font-weight: 600;
		/* La couleur pleine du type, celle des feuillets de la liste (`.session-type-*`, src/app.css). */
		background: linear-gradient(135deg, var(--type-from), var(--type-to));
		color: var(--type-on);
		text-decoration: none;
	}

	/* Une absence reste pâle : ce n'est pas une date du groupe. */
	.event-badge.session-type-indisponibilite {
		background: var(--type-bg);
		color: var(--type-text);
	}

	/* Rendue par Icon.svelte : le style scopé ne l'atteint qu'avec `:global`. */
	:global(.unavail-cross) {
		margin-right: 2px;
		opacity: 0.8;
	}

	/* Day panel */
	.day-panel {
		margin-top: 1.25rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		/* `clip` et non `hidden`, qui ferait du panneau le cadre des boutons collés. */
		overflow: clip;
		--form-actions-bottom: calc(var(--footer-actions-h) + var(--mini-player-h));
	}

	.panel-header {
		display: flex;
		align-items: center;
		gap: 0.875rem;
		padding: 0.85rem 1rem;
		border-bottom: 1px solid var(--color-border-light);
	}

	.cover {
		flex-shrink: 0;
		width: 56px;
		height: 56px;
		border-radius: var(--radius-lg);
		overflow: hidden;
	}

	.panel-heading { flex: 1; min-width: 0; }

	.panel-title {
		font-size: var(--text-lg);
		font-weight: 700;
		line-height: 1.25;
		margin: 0;
	}

	.panel-title::first-letter { text-transform: uppercase; }

	.panel-when { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.panel-when::first-letter { text-transform: uppercase; }

	.panel-events {
		padding: 0.75rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.panel-section {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.panel-section + .panel-section {
		padding-top: 0.5rem;
		border-top: 1px solid var(--color-border-light);
	}

	.panel-section-label {
		font-size: var(--text-xs);
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--color-text-secondary);
		margin-bottom: 0.1rem;
	}

	.panel-event {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
	}

	.panel-event-type {
		flex-shrink: 0;
		margin-top: 1px;
		font-size: var(--text-xs);
		font-weight: 600;
	}

	.panel-event-body {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.panel-event-name {
		font-size: var(--text-sm);
		font-weight: 600;
	}

	.panel-event-session {
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
		text-decoration: none;
	}

	.panel-event-create { font-size: var(--text-xs); }

	.panel-event-session:hover {
		text-decoration: underline;
	}

	.panel-event-location,
	.panel-event-time {
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.panel-event-time :global(.icon) { vertical-align: -1px; }

	.badge-time {
		font-weight: 700;
		margin-right: 0.2rem;
	}

	.panel-event-location a { color: inherit; margin-left: 0.25rem; }

	.panel-event-notes {
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
		font-style: italic;
	}

	.panel-event-meta {
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	/* Une fiche par événement : l'en-tête, ses détails, puis programme et présences,
	   chacun sa section. Toute la largeur va au contenu, le badge reste dans l'en-tête. */
	.event-card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.event-card + .event-card {
		padding-top: 0.75rem;
		border-top: 1px solid var(--color-border);
	}

	.event-head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.event-head .panel-event-type { margin-top: 0; }

	.event-head .panel-event-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.event-actions {
		margin-left: auto;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 0.15rem;
	}

	.event-details {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.event-section {
		padding-top: 0.5rem;
		border-top: 1px solid var(--color-border-light);
	}

	.event-section :global(.event-attendance) { margin-top: 0; }

	/* À toutes les largeurs : sous la grille, le formulaire serait sinon sous les fiches. */
	.day-panel.adding .panel-events { display: none; }
	.day-panel.adding .panel-form { border-top: none; }

	.delete-btn {
		flex-shrink: 0;
		color: var(--color-text-muted);
	}

	.delete-btn :global(.icon) {
		width: 1rem;
		height: 1rem;
		display: block;
	}

	/* « Tout le mois », sous la semaine repliée : seulement au téléphone, quand un jour est choisi. */
	.week-nav { display: none; }

	.form-toggle { align-self: flex-start; }

	/* Superposé au calendrier, qui reste utilisable : on passe d'un jour à l'autre sans fermer.
	   Posé en bas, à la hauteur de son contenu, il laisse voir l'en-tête et les vues. */
	.day-panel.overlay {
		--overlay-h: calc(100dvh - var(--top-bar-h) - var(--banners-h, 0px) - var(--mini-player-h) - 2rem);
		position: fixed;
		z-index: 40;
		right: 1rem;
		bottom: calc(var(--mini-player-h) + 1rem);
		width: 360px;
		max-height: var(--overlay-h);
		margin: 0;
		display: flex;
		flex-direction: column;
		background: var(--color-bg);
		box-shadow: var(--shadow-modal);
	}
	/* À l'ouverture seulement : passer d'un jour à l'autre garde le même panneau. */
	@media (prefers-reduced-motion: no-preference) {
		.day-panel.overlay { animation: panel-in var(--motion-base) var(--motion-ease); }
	}
	@keyframes panel-in { from { opacity: 0; transform: translateY(8px); } }

	.overlay .panel-events { flex: 0 1 auto; min-height: 0; overflow-y: auto; }
	.overlay .panel-header, .overlay .panel-form { flex-shrink: 0; }

	/* La saisie prend la hauteur : les suggestions du lieu ont ainsi la place de s'ouvrir. */
	.overlay.adding { height: var(--overlay-h); --form-actions-bottom: -0.75rem; }
	.overlay.adding .panel-form { flex: 1; min-height: 0; overflow-y: auto; }

	@media (min-width: 641px) and (max-width: 1199px) {
		/* Après le rail ou la barre latérale. */
		.day-panel.overlay.left { right: auto; left: calc(76px + 1rem); }
	}
	@media (min-width: 1024px) and (max-width: 1199px) {
		.day-panel.overlay.left { left: calc(188px + 1rem); }
	}

	/* Un seul jour laisse la place d'un panneau à côté, bien avant le mois. */
	@media (min-width: 800px) and (max-width: 1199px) {
		.day-view { display: grid; grid-template-columns: minmax(0, 1fr) 340px; column-gap: 1.25rem; align-items: start; }
		.day-view > :global(*) { grid-column: 1 / -1; }
		.day-view > .hourly { grid-column: 1; }
		.day-view > .day-panel { grid-column: 2; margin-top: 0; }
	}

	/* Les dates du mois n'occupent que la colonne de droite d'un grand écran. */
	.month-overview { display: none; }

	/* Le mois et le détail du jour côte à côte, dès que la grille garde des cases lisibles à
	   côté de la colonne (fenêtre moins les 188 px de la barre latérale). Le mois ne bouge
	   plus quand on change de jour, et la colonne reste à l'écran, défilant sur elle-même. */
	@media (min-width: 1200px) {
		.agenda {
			--side-top: calc(var(--top-bar-h) + var(--banners-h, 0px) + 1rem);
			--side-h: calc(100dvh - var(--side-top) - var(--mini-player-h) - 1rem);
			max-width: var(--page-split);
			display: grid;
			grid-template-columns: minmax(0, 1fr) 380px;
			/* Une colonne plus haute que le mois ne doit pas faire descendre sa grille : seule
			   la rangée de celle-ci absorbe l'écart. */
			grid-template-rows: auto auto 1fr;
			column-gap: 1.5rem;
			align-items: start;
		}

		.agenda-top { grid-column: 1 / -1; }

		.header,
		.calendar,
		.hourly { grid-column: 1; min-width: 0; }

		.day-panel,
		.month-overview {
			grid-column: 2;
			grid-row: 2 / span 2;
			position: sticky;
			top: var(--side-top);
			max-height: var(--side-h);
		}

		.day-panel {
			margin-top: 0;
			display: flex;
			flex-direction: column;
		}

		.panel-events {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
		}

		/* La colonne ne montre qu'une chose à la fois : le jour, ou le formulaire d'ajout,
		   sur toute sa hauteur — les suggestions du lieu ont ainsi la place de s'ouvrir. */
		.day-panel.adding { height: var(--side-h); --form-actions-bottom: -0.75rem; }

		.day-panel.adding .panel-form {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
		}

		.month-overview {
			display: flex;
			flex-direction: column;
			gap: 0.6rem;
			overflow-y: auto;
			padding-top: 0.35rem;
		}
	}

	/* Les mêmes lignes que « Ensuite » dans la liste. */
	.overview-list { list-style: none; margin: 0; padding: 0; }

	.overview-row {
		width: 100%;
		display: grid;
		grid-template-columns: 48px minmax(0, 1fr);
		column-gap: 0.875rem;
		align-content: center;
		padding: 0.45rem 0.625rem;
		border: none;
		border-radius: var(--radius-xl);
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.overview-row:hover { background: var(--color-bg-muted); }
	.overview-row .cover { grid-row: 1 / span 2; width: 48px; height: 48px; }

	.overview-title,
	.overview-details { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

	.overview-title { font-weight: 600; }
	.overview-title:last-child { grid-row: 1 / span 2; align-self: center; }
	.overview-details { font-size: var(--text-sm); color: var(--color-text-secondary); }

	.overview-hint {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--color-text-muted);
	}

	@media (max-width: 640px) {
		.calendar.week-only .out-of-week { display: none; }

		.week-nav {
			display: flex;
			justify-content: center;
			margin-top: 0.35rem;
		}

		.day-panel { margin-top: 0.5rem; }
		.panel-header { gap: 0.7rem; padding: 0.5rem 0.5rem 0.5rem 0.75rem; }
		.panel-header .cover { width: 44px; height: 44px; }

		/* En saisie : la semaine, une ligne pour le jour, et les champs. */
		.agenda.entering { padding-top: 0.25rem; }
		.entering :is(.agenda-top, .header, .week-nav, .add-title) { display: none; }
		.entering .day-cell { min-height: 36px; }
		.day-panel.adding :is(.cover, .panel-when) { display: none; }
		.day-panel.adding .panel-header { padding-block: 0.15rem; }
		.day-panel.adding .panel-title { font-size: var(--text-base); }

		.day-panel.overlay {
			--overlay-h: calc(100dvh - var(--top-bar-h) - var(--banners-h, 0px) - var(--footer-actions-h) - var(--mini-player-h) - 1.5rem);
			right: 0.5rem;
			left: 0.5rem;
			bottom: calc(var(--footer-actions-h) + var(--mini-player-h) + 0.5rem);
			width: auto;
		}

		/* La moitié haute de l’écran, dates comprises, reste à portée tant qu'on ne fait que lire. */
		.day-panel.overlay:not(.adding) { max-height: 50dvh; }

		/* Les vues d'abord, sur leur rangée : la période et ses flèches n'y tiendraient pas. */
		.header { flex-wrap: wrap; row-gap: 0.4rem; margin-bottom: 0.6rem; }
		.view-switch { order: -1; flex-basis: 100%; }

		/* Au doigt : 40 px. */
		.nav-arrow { min-width: 40px; min-height: 40px; }
		.panel-header .btn,
		.event-actions .btn,
		.form-actions .btn,
		.panel-form :global(form > .actions .btn),
		.form-toggle { min-height: 40px; }

		.panel-header .btn,
		.delete-btn { min-width: 40px; }

		/* Type et commandes sur une rangée, le titre dessous : entre les deux, il n'aurait
		   plus que quelques mots par ligne. */
		.event-head { flex-wrap: wrap; }
		.event-head .panel-event-name { order: 1; flex-basis: 100%; }
	}

	.form-body {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	/* Add form */
	.panel-form {
		padding: 0.75rem 1rem;
		border-top: 1px solid var(--color-border-light);
		background: var(--color-bg-subtle);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.form-subtitle {
		font-size: var(--text-sm);
		font-weight: 700;
		margin: 0 0 0.15rem;
	}

	.form-hint {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
	}

	.form-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}

	/* « Annuler » et la validation restent à l'écran, que le formulaire défile sur lui-même
	   (superposé, en colonne) ou avec la page. */
	.form-actions,
	.panel-form :global(form > .actions) {
		position: sticky;
		bottom: var(--form-actions-bottom);
		z-index: 1;
		margin: 0 -1rem -0.75rem;
		padding: 0.6rem 1rem;
		border-top: 1px solid var(--color-border-light);
		background: var(--color-bg-subtle);
	}

	.panel-form :global(form > .actions) { margin-top: 0.75rem; }

	/* Un champ atteint au clavier ne s'arrête pas sous ces boutons. */
	.panel-form :global(:is(input, select, textarea)) {
		scroll-margin-bottom: calc(max(var(--form-actions-bottom), 0px) + 4.5rem);
	}

	@media (max-width: 600px) {
		.day-cell {
			min-height: 58px;
			padding: 0.15rem;
		}

		.day-number {
			width: 20px;
			height: 20px;
		}

		.day-cell .event-badge {
			font-size: 0.6rem;
			padding: 1px 3px;
			border-radius: var(--radius-sm);
			/* Quelques lettres de plus que l'ellipse n'en laisserait. */
			text-overflow: clip;
		}

		/* Sous 600 px, la case n'a pas la place : l'heure se lit dans le panneau du jour. */
		.badge-time { display: none; }

	}
</style>
