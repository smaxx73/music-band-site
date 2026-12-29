<script lang="ts">
	import Modal from '$lib/components/Modal.svelte'
	import { songTempoLabel, takeTempoLabel, tempoChoices, tempoGap, type SongTempo, type TakeTempo } from '$lib/tempo'
	import { formatTimecode } from '$lib/youtube'

	// Tempo mesuré d'une prise, en regard de la fiche du morceau. On ne corrige pas la mesure :
	// on dit le tempo du morceau, et ses prises se mesurent à nouveau avec cette indication.

	let {
		tempo,
		song,
		songId,
		songTitle,
		onClose,
		onSeek,
		onSaved
	}: {
		/** `null` : pas encore mesurée. */
		tempo: TakeTempo | null
		song: SongTempo
		songId: number
		songTitle: string
		onClose: () => void
		onSeek: (seconds: number) => void
		onSaved: () => Promise<void>
	} = $props()

	let saving = $state(false)
	let error = $state<string | null>(null)

	const sheet = $derived(songTempoLabel(song))
	const gap = $derived(tempo && tempoGap(tempo, song))
	const measured = $derived(tempo && tempo.kind !== 'unknown' ? tempo : null)
	const span = $derived(measured && { low: Math.round(measured.low), high: Math.round(measured.high) })

	async function define(next: SongTempo) {
		if (saving) return
		saving = true
		error = null
		try {
			const res = await fetch(`/api/songs/${songId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(next)
			})
			if (!res.ok) { error = (await res.json()).error ?? 'Erreur.'; return }
			await onSaved()
		} catch {
			error = 'Erreur réseau.'
		} finally {
			saving = false
		}
	}
</script>

<Modal title="Tempo de la prise" size="sm" {onClose}>
	<div class="tempo">
		{#if !tempo}
			<p>Le tempo de cette prise n'est pas encore mesuré. Il s'affichera ici de lui-même, d'ici quelques minutes.</p>
		{:else if !measured}
			<p>Aucune pulsation assez nette pour donner un tempo : prise trop courte, jeu très libre, ou son trop confus.</p>
		{:else}
			<p class="value">{takeTempoLabel(measured)}</p>
			{#if measured.kind === 'multiple'}
				<ul class="sections">
					{#each measured.sections as section (section.start_s)}
						<li>
							<button class="btn-link" title="Écouter à partir de là" onclick={() => { onSeek(section.start_s); onClose() }}>
								{formatTimecode(section.start_s)} – {formatTimecode(section.end_s)}
							</button>
							<span>{Math.round(measured.tempi[section.tempo])} BPM</span>
						</li>
					{/each}
				</ul>
			{:else if span && span.high > span.low}
				<p class="muted">De {span.low} à {span.high} BPM au fil de la prise.</p>
			{/if}
		{/if}

		<div class="sheet">
			{#if sheet}
				<p>
					Fiche du morceau : <strong>{sheet}</strong>{#if gap}{' · '}{gap === 'au tempo de la fiche' ? 'cette prise y est' : `cette prise est ${gap}`}{/if}
				</p>
				<a class="btn-link" href="/songs/{songId}">Voir la fiche</a>
			{:else}
				<p><strong>La fiche de « {songTitle} » ne dit pas son tempo.</strong> Le définir aide à mesurer toutes ses prises.</p>
				<div class="choices">
					{#if tempo}
						{#each tempoChoices(tempo) as bpm (bpm)}
							<button class="btn btn-secondary btn-sm" disabled={saving} onclick={() => define({ tempo_kind: 'fixed', tempo_bpm: bpm, tempo_count: null })}>{bpm} BPM</button>
						{/each}
					{/if}
					{#if measured?.kind === 'multiple'}
						<button
							class="btn btn-secondary btn-sm"
							disabled={saving}
							onclick={() => define({ tempo_kind: 'multiple', tempo_bpm: Math.round(measured.tempi[0]), tempo_count: measured.tempi.length })}
						>{measured.tempi.length} tempi, départ à {Math.round(measured.tempi[0])}</button>
					{/if}
					<button class="btn btn-secondary btn-sm" disabled={saving} onclick={() => define({ tempo_kind: 'variable', tempo_bpm: null, tempo_count: null })}>Volontairement variable</button>
				</div>
				{#if measured?.kind === 'steady'}
					<p class="muted">Une même pulsation se compte de plusieurs façons : prends celle que le groupe bat.</p>
				{/if}
				<a class="btn-link" href="/songs/{songId}">Autre tempo : modifier la fiche</a>
			{/if}
		</div>
		{#if error}<p class="message-error" role="alert">{error}</p>{/if}
	</div>
</Modal>

<style>
	.tempo { padding: 0.9rem 1.25rem 1.25rem; display: flex; flex-direction: column; gap: 0.6rem; }
	p { margin: 0; line-height: 1.5; }
	.value { font-size: var(--text-xl); font-weight: 700; line-height: 1.2; }
	.muted { color: var(--color-text-muted); font-size: var(--text-sm); }
	.sections { list-style: none; margin: 0; padding: 0; }
	.sections li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--color-border-light);
		font-variant-numeric: tabular-nums;
	}
	.sheet { display: flex; flex-direction: column; align-items: flex-start; gap: 0.6rem; padding-top: 0.75rem; border-top: 1px solid var(--color-border-light); }
	.sections + .sheet { border-top: 0; padding-top: 0.25rem; }
	.choices { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
