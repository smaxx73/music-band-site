<!-- Partager son bilan : une image ou une vidéo fabriquée dans le navigateur, remise au menu de partage de l'appareil, ou enregistrée là
     où ce menu n'existe pas. Rien n'est mis en ligne par BandStash. -->
<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import Icon from '$lib/components/Icon.svelte'
	import Modal from '$lib/components/Modal.svelte'
	import { CARD_SIZES, renderCard, reviewCard, type CardFormat } from '$lib/year-review-image'
	import { renderVideo, videoConfig } from '$lib/year-review-video'
	import { reviewScenes, type YearReview } from '$lib/year-review'

	let { review, onClose }: { review: YearReview; onClose: () => void } = $props()

	let format = $state<CardFormat | 'video'>('story')
	let named = $state(true)
	// Décochée d'office : d'autres que lui y figurent.
	let photos = $state(false)
	const hasPhotos = $derived(reviewScenes(review).includes('album'))
	// Prête avant qu'on touche « Partager » : les navigateurs n'ouvrent leur menu que dans la foulée du geste.
	let card = $state<{ file: File; url: string } | null>(null)
	let error = $state<string | null>(null)
	let logo: Promise<string> | null = null
	/** Ce que ce navigateur sait encoder ; `null` : pas de vidéo. */
	let encoding = $state.raw<VideoEncoderConfig | null>(null)
	let progress = $state(0)
	let still = $state(false)
	onMount(() => {
		still = matchMedia('(prefers-reduced-motion: reduce)').matches
		void videoConfig().then((found) => (encoding = found))
	})

	$effect(() => {
		const wanted = format, withNames = named, withPhotos = wanted === 'video' && photos
		const stop = new AbortController()
		let url: string | null = null
		untrack(() => { card = null; error = null; progress = 0 })
		logo ??= fetch('/brand/bandstash-inverse.svg').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text() })
		logo
			.then((mark) => wanted === 'video'
				? renderVideo(review, { named: withNames, photos: withPhotos }, mark, untrack(() => encoding!), stop.signal, (done) => (progress = done))
				: renderCard(reviewCard(review, wanted, withNames, mark), wanted))
			.then((blob) => {
				if (stop.signal.aborted) return
				url = URL.createObjectURL(blob)
				card = { file: new File([blob], `bandstash-bilan-${review.year}.${wanted === 'video' ? 'mp4' : 'png'}`, { type: blob.type }), url }
			})
			.catch(() => {
				if (stop.signal.aborted) return
				logo = null
				error = wanted === 'video' ? 'La vidéo n’a pas pu être préparée sur cet appareil. L’image, elle, reste possible.' : 'L’image n’a pas pu être préparée. Ferme cette fenêtre et réessaie.'
			})
		return () => { stop.abort(); if (url) URL.revokeObjectURL(url) }
	})

	const video = $derived(format === 'video')
	const size = $derived(CARD_SIZES[format === 'video' ? 'story' : format])
	const canShare = $derived(!!card && !!navigator.canShare?.({ files: [card.file] }))

	async function share() {
		if (!card) return
		error = null
		try {
			// Le fichier seul : avec un texte ou un lien à côté, certaines applications l'écartent. L'adresse est écrite dessus.
			await navigator.share({ files: [card.file] })
		} catch (err) {
			if (!(err instanceof DOMException && err.name === 'AbortError')) error = 'Le partage n’a pas abouti. Tu peux enregistrer le fichier.'
		}
	}
</script>

<Modal title="Partager mon bilan" {onClose}>
	<div class="share-body">
		<div class="preview" style:aspect-ratio="{size.width} / {size.height}">
			{#if card && card.file.type === 'video/mp4'}<!-- svelte-ignore a11y_media_has_caption : muette --><video src={card.url} autoplay={!still} muted loop playsinline controls aria-label="Aperçu de la vidéo"></video>
			{:else if card}<img src={card.url} alt="Aperçu de ce qui sera partagé" />
			{:else if !error}<p class="loading" role="status"><span class="spinner"></span> {video ? `Préparation… ${Math.round(progress * 100)} %` : 'Préparation…'}</p>{/if}
		</div>
		<div class="options">
			<fieldset>
				<legend>Format</legend>
				<label><input type="radio" bind:group={format} value="story" /> Story</label>
				<label><input type="radio" bind:group={format} value="post" /> Publication</label>
				{#if encoding}<label><input type="radio" bind:group={format} value="video" /> Vidéo</label>{/if}
			</fieldset>
			<label><input type="checkbox" bind:checked={named} /> Nommer {review.groups.length > 1 ? 'mes groupes' : 'mon groupe'}{review.song ? ' et mon morceau de l’année' : ''}</label>
			{#if video && hasPhotos}
				<div>
					<label><input type="checkbox" bind:checked={photos} aria-describedby="review-photos-note" /> Ajouter les photos de l’année</label>
					<p class="note" id="review-photos-note">En deux encres, dans les chiffres {review.year}. D’autres membres peuvent y figurer : demande-leur avant de publier.</p>
				</div>
			{/if}
			{#if error}<p class="message-error" role="alert">{error}</p>{/if}
			<div class="actions">
				{#if canShare}
					<button type="button" class="btn btn-primary" onclick={share}><Icon name="send" /> Partager</button>
				{/if}
				{#if card}
					<a class="btn {canShare ? 'btn-secondary' : 'btn-primary'}" href={card.url} download={card.file.name}><Icon name="download" /> Enregistrer {video ? 'la vidéo' : 'l’image'}</a>
				{/if}
			</div>
			<p class="note">{video && photos && hasPhotos ? 'Ni' : 'Ni photo, ni'} nom de membre, ni commentaire{video ? ', ni son : tu peux ajouter une musique dans Instagram' : ''}. Rien d’autre ne part que ce que tu vois ici.</p>
			{#if card && !canShare}<p class="note">Ce navigateur n’ouvre pas de menu de partage : enregistre {video ? 'la vidéo' : 'l’image'}, puis publie-la où tu veux.</p>{/if}
		</div>
	</div>
</Modal>

<style>
	.share-body { display: grid; grid-template-columns: minmax(0, 200px) minmax(0, 1fr); gap: 1.25rem; align-items: start; padding: 1.25rem; }
	.preview { display: grid; place-items: center; overflow: hidden; border-radius: var(--radius-card); background: var(--color-bg-subtle); }
	.preview img, .preview video { display: block; width: 100%; height: 100%; }
	.options { display: grid; gap: .9rem; }
	fieldset { display: flex; flex-wrap: wrap; gap: .25rem 1rem; margin: 0; padding: 0; border: 0; }
	legend { padding: 0; font-weight: 600; }
	label { display: inline-flex; align-items: center; gap: .5rem; min-height: 34px; }
	.note { margin: 0; font-size: var(--text-sm); color: var(--color-text-secondary); }
	.actions { display: flex; flex-wrap: wrap; gap: .5rem; }
	@media (max-width: 480px) {
		.share-body { grid-template-columns: minmax(0, 1fr); }
		.preview { width: min(100%, 24vh); margin: 0 auto; }
	}
</style>
