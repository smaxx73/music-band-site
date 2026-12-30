<!--
	Le départ d'une feuille de répétition : des paroles à coller, les mesures et les accords pris dans les prises du
	morceau (sa grille de référence d'abord). Rien n'est enregistré ici : le résultat s'ouvre dans l'atelier, à relire.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { sheetFromLyrics } from '$lib/lyric-placement'
	import type { GridV1 } from '$lib/recording-grid'
	import type { SongReference, SongTakesState } from '$lib/recording-grid-state'
	import { showSongGrid } from '$lib/song-grid'

	export type StartedSheet = {
		/** La feuille en mesures ; `null` sans grille : il n'y a que les paroles. */
		source: string | null
		/** Paroles qui n'ont pas pu se poser, à garder à part. */
		lyrics: string
		/** Ce qui a été fait, à relire. */
		message: string | null
	}

	let { songId, initialLyrics, fresh, touched = $bindable(false), onwrite, onskip }: {
		songId: number
		/** Le texte de la feuille actuelle, s'il y en a une. */
		initialLyrics: string
		/** Pas encore de feuille. */
		fresh: boolean
		touched?: boolean
		onwrite: (sheet: StartedSheet) => void
		onskip: (lyrics: string) => void
	} = $props()

	let lyrics = $state(untrack(() => initialLyrics))
	$effect(() => { touched = lyrics !== initialLyrics })

	const url = $derived(`/api/songs/${songId}/takes-grid`)
	const plural = (n: number, one: string) => `${n} ${one}${n > 1 ? 's' : ''}`

	let reference = $state.raw<SongReference | null>(null)
	let takes = $state.raw<SongTakesState | null>(null)
	let loaded = $state(false)
	let error = $state<string | null>(null)
	/** On a demandé la feuille : elle s'écrit dès que les prises sont lues. */
	let waiting = $state(false)

	const enough = $derived((takes?.takes.length ?? 0) > 1)
	const possible = $derived(!!reference || enough)
	const heardTakes = $derived(takes?.common ? takes.takes.filter((take) => take.state === 'ready').length - takes.common.left_out.length : 0)
	const working = $derived(!!takes?.job)

	async function call<T>(address: string, init?: RequestInit): Promise<T> {
		const response = await fetch(address, init).catch(() => null)
		const body = await response?.json().catch(() => null)
		if (!response?.ok) throw new Error(body?.error ?? 'Le serveur ne répond pas.')
		return body
	}
	async function load() {
		try {
			reference = await call<SongReference | null>(`/api/songs/${songId}/grid`)
			if (!reference) takes = await call<SongTakesState>(url)
			error = null
			loaded = true
		} catch (cause) { error = cause instanceof Error ? cause.message : 'Le serveur ne répond pas.'; return }
		if (waiting && !working) write()
	}
	onMount(load)

	$effect(() => {
		if (!working) return
		const timer = setInterval(() => { if (!document.hidden) void load() }, 3000)
		return () => clearInterval(timer)
	})

	async function start() {
		error = null
		if (!loaded) { await load(); if (!loaded) return }
		if (!possible) { onwrite({ source: null, lyrics, message: null }); return }
		if (reference || takes?.common) { write(); return }
		waiting = true
		try {
			if (!working) await call(url, { method: 'POST' })
			await load()
		} catch (cause) { waiting = false; error = cause instanceof Error ? cause.message : 'Analyse impossible.' }
	}

	async function stop() {
		waiting = false
		try { await call(url, { method: 'DELETE' }); await load() }
		catch (cause) { error = cause instanceof Error ? cause.message : 'Le serveur ne répond pas.' }
	}

	function write() {
		waiting = false
		const grid: GridV1 | undefined = reference ? showSongGrid(reference.grid) : takes?.common?.grid
		if (!grid) { error = 'Les prises de ce morceau n’ont pas donné de grille commune : elles se ressemblent trop peu, ou rien n’y bat assez nettement.'; return }
		const made = sheetFromLyrics(grid, lyrics)
		const from = reference ? 'la grille de référence du groupe' : plural(heardTakes, 'prise')
		onwrite({
			source: made.source,
			lyrics: made.placed ? '' : lyrics,
			message: made.placed
				? `${plural(made.placed, 'ligne')} de paroles posée${made.placed > 1 ? 's' : ''} sur les mesures, d’après ${from}. Leur place est une estimation, rien n’a entendu les mots : à relire, surtout les lignes écrites sous leurs mesures.`
				: made.total ? `Mesures et accords écrits d’après ${from}. Les paroles n’y tiennent pas : elles sont dans leur propre bloc, à poser à la main.`
				: `Mesures et accords écrits d’après ${from}. Il reste les paroles, sous chaque ligne.`
		})
	}
</script>

<section class="start" aria-label={fresh ? 'Créer la feuille' : 'Mettre la feuille en mesures'}>
	<label class="lyrics">
		<span>Paroles</span>
		<textarea bind:value={lyrics} rows="14" spellcheck="false" disabled={waiting} placeholder={'Couplet 1\nColle les paroles ici…\n\nRefrain\n…'}></textarea>
	</label>
	<p class="hint">Telles quelles, avec ou sans accords. Un titre au-dessus de chaque partie (« Couplet 1 », « Refrain », « Pont ») aide beaucoup à les placer.</p>

	<div class="source" role="status">
		<Icon name="grid" />
		<p>
			{#if waiting}
				<strong>Lecture de vos prises{takes?.job ? ` : ${takes.job.done} sur ${takes.job.total}` : '…'}</strong> Une dizaine de secondes à une minute chacune. La feuille s’écrit dès que c’est fini.
			{:else if !loaded}
				{error ? '' : 'Recherche des prises…'}
			{:else if reference}
				<strong>Mesures et accords : la grille de référence du groupe.</strong>
			{:else if takes?.common}
				<strong>Mesures et accords : ce qu’on entend dans {plural(heardTakes, 'prise')}.</strong>
			{:else if enough}
				<strong>Mesures et accords : pris dans vos {takes?.takes.length} prises.</strong> Elles n’ont pas encore toutes été analysées, il faudra patienter un peu.
			{:else}
				<strong>Pas encore de mesures ni d’accords d’office.</strong> Il faut deux prises de ce morceau avec du son. D’ici là, les accords s’ajoutent à la main.
			{/if}
		</p>
	</div>
	{#if error}<p class="message-error" role="alert">{error}</p>{/if}

	<div class="actions">
		{#if waiting}
			<span class="spinner" aria-hidden="true"></span>
			<button class="btn btn-secondary" onclick={stop} disabled={takes?.job?.stopping}>{takes?.job?.stopping ? 'Arrêt…' : 'Arrêter'}</button>
		{:else}
			<button class="btn btn-primary" onclick={start} disabled={!loaded && !error}>{!loaded || possible ? 'Écrire la feuille' : 'Continuer'}</button>
			{#if possible || !fresh}<button class="btn-link btn-link-muted" onclick={() => onskip(lyrics)}>{fresh ? 'Tout écrire à la main' : 'Modifier le texte à la main'}</button>{/if}
		{/if}
	</div>
</section>

<style>
	.start { display: grid; gap: var(--space-3); max-width: 720px; }
	.lyrics { display: grid; gap: var(--space-2); font-weight: 600; }
	.lyrics textarea { width: 100%; min-height: 12rem; padding: var(--space-3); border: 1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--color-bg); color: inherit; font: var(--text-sm)/1.5 var(--font-mono, monospace); resize: vertical; }
	.hint { margin: 0; color: var(--color-text-muted); font-size: var(--text-sm); }
	.source { display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-3); border: 1px solid var(--color-border-light); border-radius: var(--radius-card); background: var(--color-bg-subtle); }
	.source p { margin: 0; }
	.actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
</style>
