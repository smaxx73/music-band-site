<script lang="ts">
	import ActivityTimeFields from './ActivityTimeFields.svelte'
	import EventProgramField from './EventProgramField.svelte'
	import type { EventProgramSong, ProgramSetlist } from '$lib/types'
	import { eventEndTime, formatEventTime } from '$lib/event-time'
	import type { Participant, GroupParticipant } from '$lib/participants'
	import type { AttendanceMember } from '$lib/attendance'
	import { localDateOnly, toDateOnly } from '$lib/date'
	import MembersInput from '$lib/components/MembersInput.svelte'
	import SessionSleeve from '$lib/components/SessionSleeve.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import BannerPhotoAdd from '$lib/components/BannerPhotoAdd.svelte'
	import BannerPhotoField from '$lib/components/BannerPhotoField.svelte'
	import LocationInput from '$lib/components/LocationInput.svelte'
	import { type Coords, type GroupPlace } from '$lib/places'
	import { SESSION_PHOTO_VEIL, sessionPhotoUrl, type SessionPhoto } from '$lib/session-photo'
	import { invalidateAll } from '$app/navigation'
	import type { UsualTimes } from '$lib/date-draft'
	import type { Snippet } from 'svelte'
	import { SESSION_TYPES, sessionTypeLabel, type SessionType } from '$lib/types'

	type SessionData = {
		id: number
		start_time: string | null
		duration_min: number | null
		date: string
		type: SessionType
		title: string | null
		location: string | null
		location_lat: number | null
		location_lon: number | null
		notes: string | null
		participants: Participant[]
	}

	type SessionPatch = {
		start_time?: string | null
		end_time?: string | null
		song_ids?: number[]
		date: string
		type: SessionType
		title: string | null
		location: string | null
		location_coords: Coords | null
		participants?: Participant[]
		notes: string | null
	}

	let {
		session,
		program,
		songs,
		setlists,
		responses,
		groupMembers = [],
		saving = false,
		error = null,
		onSave = async () => false,
		photo = null,
		place = null,
		editing = $bindable(false),
		usualTimes = {},
		groupName,
		groupLogo = null,
		participantDraft,
		actions: outerActions,
		dangerActions
	}: {
		session: SessionData
		groupName: string | null
		groupLogo?: string | null
		participantDraft: boolean
		program: EventProgramSong[]
		songs: EventProgramSong[]
		setlists: ProgramSetlist[]
		responses: AttendanceMember[]
		/** Horaires habituels du groupe, par type de date. */
		usualTimes?: UsualTimes
		/** Membres du groupe actif, proposés comme participants. */
		groupMembers?: GroupParticipant[]
		saving?: boolean
		error?: string | null
		onSave?: (patch: SessionPatch) => Promise<boolean>
		/** Ce qu'a produit la session, affiché dans l'en-tête. */
		/** Photo de bandeau (`session_photos`) : version et voile, `null` sans photo. */
		photo?: SessionPhoto | null
		/** Adresse rattachée au lieu de la session (`group_places`), s'il y en a une. */
		/** Lieu du groupe que désigne le lieu de la session (`group_places`), s'il y en a un. */
		place?: GroupPlace | null
		/** Mode édition, lié par la page : il vaut aussi pour ses prises. */
		editing?: boolean
		/** Commandes de l'en-tête, à côté de « Modifier » (le ▶ de la session). */
		actions?: Snippet
		/** Action destructrice, au bout des boutons du formulaire (supprimer la session). */
		dangerActions?: Snippet
	} = $props()

	let editStart = $state('')
	let editEnd = $state('')
	let editProgram = $state<EventProgramSong[]>([])
	let editDate = $state('')
	let editType = $state<SessionType>('repetition')
	let editTitle = $state('')
	let editLocation = $state('')
	let editCoords = $state<Coords | null>(null)
	let editPlace = $state<GroupPlace | null>(null)
	let editParticipants = $state<Participant[]>([])
	let editNotes = $state('')
	let localError = $state<string | null>(null)
	let photoFile = $state<File | null>(null)
	let photoRemoved = $state(false)
	let editVeil = $state<number>(SESSION_PHOTO_VEIL.default)
	let photoSaving = $state(false)
	let photoAddError = $state<string | null>(null)

	const busy = $derived(saving || photoSaving)

	// Aperçu d'une photo choisie mais pas encore envoyée : l'original, que l'écran recadre
	// au centre comme il recadrera la version réduite par le serveur.
	let pendingPhotoUrl = $state<string | null>(null)
	$effect(() => {
		if (!photoFile) return
		const url = URL.createObjectURL(photoFile)
		pendingPhotoUrl = url
		return () => {
			URL.revokeObjectURL(url)
			pendingPhotoUrl = null
		}
	})

	const sessionCoords = $derived<Coords | null>(
		session.location_lat !== null && session.location_lon !== null
			? { lat: session.location_lat, lon: session.location_lon }
			: null
	)

	const savedPhotoUrl = $derived(photo ? sessionPhotoUrl(session.id, photo.version) : null)
	const previewPhotoUrl = $derived(pendingPhotoUrl ?? (photoRemoved ? null : savedPhotoUrl))

	/** Ce que montre le bandeau : la session telle qu'enregistrée, ou telle qu'en cours d'édition. */
	type Banner = {
		date: string
		type: SessionType
		title: string | null
		location: string | null
		place: GroupPlace | null
		coords: Coords | null
		photoUrl: string | null
		veil: number
	}

	/** Aussi appelé par la page, quand un lien y mène pour préparer la session. */
	export function startEditSession() {
		editStart = session.start_time ?? ''
		editEnd = eventEndTime(session.start_time, session.duration_min) ?? ''
		editProgram = [...program]
		editDate = toDateOnly(session.date)
		editType = session.type ?? 'repetition'
		editTitle = session.title ?? ''
		editLocation = session.location ?? ''
		editCoords = sessionCoords
		editPlace = place
		editParticipants = [...session.participants]
		editNotes = session.notes ?? ''
		photoFile = null
		photoRemoved = false
		editVeil = photo?.veil ?? SESSION_PHOTO_VEIL.default
		localError = null
		photoAddError = null
		editing = true
	}

	function cancelEditSession() {
		editing = false
		photoFile = null
		photoRemoved = false
		localError = null
	}

	// La photo part avant la session : le rechargement que déclenche l'enregistrement de
	// la session relit alors aussi la photo. Remplacer emporte le voile dans la même requête.
	async function savePhoto(): Promise<boolean> {
		let init: RequestInit | null = null
		if (photoFile) {
			const body = new FormData()
			body.append('photo', photoFile)
			body.append('veil', String(editVeil))
			init = { method: 'POST', body }
		} else if (photoRemoved && photo) {
			init = { method: 'DELETE' }
		} else if (photo && editVeil !== photo.veil) {
			init = {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ veil: editVeil })
			}
		}
		if (!init) return true

		photoSaving = true
		try {
			const res = await fetch(`/api/sessions/${session.id}/photo`, init)
			if (!res.ok) {
				localError = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Erreur ${res.status}.`
				return false
			}
			// Acquis : un second « Enregistrer » après un échec de la session ne renverra pas le fichier.
			photoFile = null
			photoRemoved = false
			return true
		} catch {
			localError = 'Erreur réseau.'
			return false
		} finally {
			photoSaving = false
		}
	}

	async function submitSession(event: SubmitEvent) {
		event.preventDefault()

		if (!editDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
			localError = 'Date invalide (YYYY-MM-DD attendu).'
			return
		}

		localError = null

		if (!(await savePhoto())) return

		const saved = await onSave({
			date: editDate,
			...((editStart !== (session.start_time ?? '') || editEnd !== (eventEndTime(session.start_time, session.duration_min) ?? ''))
				&& { start_time: editStart || null, end_time: editStart ? editEnd || null : null }),
			...(editProgram.map(s => s.id).join() !== program.map(s => s.id).join()
				&& { song_ids: editProgram.map(s => s.id) }),
			type: editType,
			title: editTitle.trim() || null,
			location: editLocation.trim() || null,
			location_coords: editLocation.trim() ? editCoords : null,
			...(editDate <= localDateOnly() && JSON.stringify(editParticipants) !== JSON.stringify(session.participants)
				&& { participants: editParticipants }),
			notes: editNotes.trim() || null
		})

		if (saved) {
			editing = false
		} else {
			// La photo, elle, a pu passer : l'aperçu doit montrer celle qui est en base.
			await invalidateAll()
		}
	}
</script>

<!-- Le même bandeau sert à la lecture et, en édition, d'aperçu fidèle : titre, type et
     voile s'y voient changer avant d'être enregistrés. -->
{#snippet banner(b: Banner, actions?: Snippet)}
	<SessionSleeve {groupName} {groupLogo} time={editing ? [editStart, editEnd].filter(Boolean).join(' – ') : formatEventTime(session.start_time, session.duration_min)} {...b} {actions} />
{/snippet}

{#snippet viewActions()}
	<button class="btn btn-ghost mh-secondary" disabled={participantDraft || saving}
		title={participantDraft ? 'Enregistre ou annule les présences en cours avant de modifier la session' : 'Modifier la session'}
		onclick={startEditSession}>
		<Icon name="pencil" size="0.9rem" /> <span class="mh-label">Modifier</span>
	</button>
	<!-- Une photo déjà posée ne se change qu'en édition : ici, seulement l'ajout. -->
	{#if !photo}
		<BannerPhotoAdd endpoint={`/api/sessions/${session.id}/photo`} onError={(m) => (photoAddError = m)} />
	{/if}
	{@render outerActions?.()}
{/snippet}

<div class="session-header">
	{#if editing}
		<div class="preview" aria-label="Aperçu du bandeau">
			{@render banner({
				date: editDate,
				type: editType,
				title: editTitle.trim() || null,
				location: editLocation.trim() || null,
				place: editPlace,
				coords: editCoords,
				photoUrl: previewPhotoUrl,
				veil: editVeil
			})}
		</div>
		<form class="form-section edit-form" onsubmit={submitSession}>
			{#if localError ?? error}
				<p class="message-error">{localError ?? error}</p>
			{/if}
			<div class="form-row">
				<label class="form-label">
					Type
					<select class="form-input" bind:value={editType} disabled={busy}>
						{#each SESSION_TYPES as value}
							<option {value}>{sessionTypeLabel(value)}</option>
						{/each}
					</select>
				</label>
				<label class="form-label">
					Date
					<input class="form-input" type="date" bind:value={editDate} required disabled={busy} />
				</label>
			</div>
			{#if editDate !== session.date}
				<p class="hint">Changer la date effacera les réponses de présence. Pour aujourd’hui ou une date future, le groupe sera sollicité à nouveau.
					{#if editDate > localDateOnly() && session.participants.length}Les présences réelles seront à confirmer.{/if}</p>
			{/if}
			<ActivityTimeFields bind:start={editStart} bind:end={editEnd} usual={usualTimes[editType]} disabled={busy} />
			<label class="form-label">
				Titre <span class="hint">(optionnel)</span>
				<input class="form-input" type="text" placeholder="ex : Répète avant Ducasse" bind:value={editTitle} disabled={busy} />
			</label>
			<LocationInput
				bind:value={editLocation}
				bind:coords={editCoords}
				bind:place={editPlace}
				disabled={busy}
			/>
			{#if editDate && editDate <= localDateOnly()}
				<MembersInput bind:participants={editParticipants} suggestions={groupMembers}
					responses={editDate === session.date ? responses : []} disabled={busy} />
			{:else}
				<p class="hint">Les présences réelles pourront être renseignées le jour de l’activité.</p>
			{/if}
			<label class="form-label">
				Notes
				<textarea class="form-input" rows="3" bind:value={editNotes} disabled={busy}></textarea>
			</label>
			<div class="form-label">
				Programme
				<EventProgramField {songs} {setlists} bind:value={editProgram} />
			</div>
			<BannerPhotoField
				hasPhoto={photo !== null}
				bind:file={photoFile}
				bind:removed={photoRemoved}
				bind:veil={editVeil}
				disabled={busy}
			/>
			<div class="form-actions">
				<button type="submit" class="btn btn-primary" disabled={busy}>
					{busy ? 'Enregistrement…' : 'Enregistrer'}
				</button>
				<button type="button" class="btn btn-ghost" onclick={cancelEditSession} disabled={busy}>
					Annuler
				</button>
				{#if dangerActions}
					<!-- S'écarte des deux autres : on ne la touche pas en visant « Annuler ». -->
					<span class="danger-actions">{@render dangerActions()}</span>
				{/if}
			</div>
		</form>
	{:else}
		{@render banner(
			{
				date: toDateOnly(session.date),
				type: session.type ?? 'repetition',
				title: session.title,
				location: session.location,
				place,
				coords: sessionCoords,
				photoUrl: savedPhotoUrl,
				veil: photo?.veil ?? SESSION_PHOTO_VEIL.default
			},
			viewActions
		)}
		{#if photoAddError}
			<p class="message-error" role="alert">{photoAddError}</p>
		{/if}
	{/if}
</div>

<style>
	.session-header {
		margin-bottom: 1.5rem;
	}

	.edit-form { margin-top: 0; }

	/* L'aperçu ne se clique pas : il montre, le formulaire en dessous modifie. */
	.preview { pointer-events: none; }

	.form-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	.hint {
		font-weight: 400;
		color: var(--color-text-muted);
		font-size: var(--text-xs);
	}

	.form-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}

	.danger-actions { margin-left: auto; }
</style>
