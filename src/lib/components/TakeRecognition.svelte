<script lang="ts">
	import TakeChoice from '$lib/components/TakeChoice.svelte'
	import { onMount } from 'svelte'
	import { identify, forget, type RecognitionPhase } from '$lib/take-recognition'
	import type { AudioSegment } from '$lib/types'

	let { file, songs, disabled, value, automatic, apply, preview = false, completeness = $bindable(''), busy = $bindable(false) }: {
		file: File
		songs: { id: number; title: string }[]
		disabled: boolean
		value: string
		automatic: boolean
		apply: (song: string) => void
		preview?: boolean
		completeness?: string
		/** L'analyse est en cours : la page peut le redire là où le regard se trouve. */
		busy?: boolean
	} = $props()

	let status = $state('')
	// Tant qu'elle n'est pas finie, l'analyse se voit : sur un long fichier, ou derrière
	// l'analyse d'un autre membre, elle peut durer plusieurs minutes.
	let phase = $state<RecognitionPhase | null>({ step: 'waiting' })
	let analyzingSince = $state(0)
	let now = $state(Date.now())
	let match = $state<AudioSegment['match']>()
	$effect(() => { busy = !disabled && phase !== null })
	let url = $state('')
	const song = $derived(songs.find((s) => s.id === match?.song_id))

	function elapsed(ms: number) {
		const s = Math.floor(ms / 1000)
		return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
	}

	onMount(() => {
		const original = file
		const controller = new AbortController()
		if (preview) url = URL.createObjectURL(original)
		const tick = setInterval(() => (now = Date.now()), 1000)
		const timer = setTimeout(async () => {
			if (disabled) { phase = null; return }
			try {
				const result = await identify(original, controller.signal, (next) => {
					if (next.step === 'analyzing' && phase?.step !== 'analyzing') analyzingSince = Date.now()
					phase = next
				})
				if (controller.signal.aborted) return
				match = result ?? undefined
				status = song ? '' : 'Aucune correspondance audio fiable.'
				if (song && match?.strong && !disabled && automatic) apply(String(song.id))
			} catch {
				if (controller.signal.aborted) return
				status = 'Reconnaissance indisponible. Tu peux choisir le morceau.'
			} finally {
				phase = null
				clearInterval(tick)
			}
		}, 400)
		return () => {
			clearTimeout(timer)
			clearInterval(tick)
			controller.abort()
			if (!disabled) forget(original)
			if (url) URL.revokeObjectURL(url)
		}
	})
</script>

{#if url}
	<audio controls preload="none" src={url} aria-label="Écouter {file.name}"></audio>
{/if}
{#if !disabled && phase}
	<div class="progress" role="status">
		<p class="loading">
			<span class="spinner" aria-hidden="true"></span>
			{#if phase.step === 'waiting'}
				Reconnaissance en attente…
			{:else if phase.step === 'sending'}
				Envoi pour la reconnaissance… {phase.percent} %
			{:else if phase.step === 'queued'}
				En file : une autre analyse se termine…
			{:else}
				Comparaison avec les prises du groupe…{#if now - analyzingSince >= 5000}{' '}{elapsed(now - analyzingSince)}{/if}
			{/if}
		</p>
		{#if phase.step === 'sending'}
			<span class="bar" aria-hidden="true"><span style="width: {phase.percent}%"></span></span>
		{:else}
			<span class="bar running" aria-hidden="true"><span></span></span>
		{/if}
		<p class="hint-small">Tu peux choisir le morceau sans attendre.</p>
	</div>
{:else if !disabled}
	<p class="hint" role="status">
		{#if song && match}
			{#if value === String(song.id)}
				{match.strong ? 'Titre reconnu à l’écoute' : 'Suggestion retenue'} · {song.title}
			{:else}
				<button type="button" class="btn-link" onclick={() => apply(String(song.id))}>
					{match.strong ? 'Titre reconnu' : 'Suggestion à vérifier'} · {song.title}
				</button>
			{/if}
		{:else}
			{status}
		{/if}
	</p>
	<TakeChoice bind:value={completeness}
		auto={value === String(match?.song_id) ? match?.completeness : null}
		coverage={value === String(match?.song_id) ? match?.coverage_pct : null} />
{/if}

<style>
	audio { width: 100%; height: 2.4rem; margin-top: 0.4rem; }
	.hint { color: var(--color-text-muted); font-size: var(--text-sm); margin: 0.3rem 0; }

	.progress {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin: 0.4rem 0;
		padding: 0.6rem 0.75rem;
		border-radius: var(--radius-md);
		background: var(--color-accent-light);
	}

	.progress .loading { color: var(--color-accent-dark); font-weight: 600; }
	.hint-small { margin: 0; font-size: var(--text-xs); color: var(--color-text-secondary); }

	.bar {
		position: relative;
		display: block;
		height: 4px;
		overflow: hidden;
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--color-accent) 22%, transparent);
	}

	.bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--color-accent);
		transition: width 0.2s;
	}

	/* Durée inconnue : un segment qui file, plutôt qu'une jauge qui mentirait. */
	.bar.running span {
		width: 35%;
		animation: bar-run 1.4s ease-in-out infinite;
	}

	@keyframes bar-run {
		from { transform: translateX(-100%); }
		to { transform: translateX(300%); }
	}

	@media (prefers-reduced-motion: reduce) {
		.bar.running span { animation-duration: 4s; }
	}
</style>
