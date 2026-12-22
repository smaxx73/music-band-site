<script lang="ts">
	import TakeChoice from '$lib/components/TakeChoice.svelte'
	import { onMount } from 'svelte'
	import { identify, forget } from '$lib/take-recognition'
	import type { AudioSegment } from '$lib/types'

	let { file, songs, disabled, value, automatic, apply, preview = false, completeness = $bindable('') }: {
		file: File
		songs: { id: number; title: string }[]
		disabled: boolean
		value: string
		automatic: boolean
		apply: (song: string) => void
		preview?: boolean
		completeness?: string
	} = $props()

	let status = $state('Reconnaissance en attente…')
	let match = $state<AudioSegment['match']>()
	let url = $state('')
	const song = $derived(songs.find((s) => s.id === match?.song_id))

	onMount(() => {
		const original = file
		const controller = new AbortController()
		if (preview) url = URL.createObjectURL(original)
		const timer = setTimeout(async () => {
			if (disabled) { status = ''; return }
			status = 'Comparaison avec les prises du groupe…'
			try {
				const result = await identify(original, controller.signal)
				if (controller.signal.aborted) return
				match = result ?? undefined
				status = song ? '' : 'Aucune correspondance audio fiable.'
				if (song && match?.strong && !disabled && automatic) apply(String(song.id))
			} catch {
				status = 'Reconnaissance indisponible. Tu peux choisir le morceau.'
			}
		}, 400)
		return () => {
			clearTimeout(timer)
			controller.abort()
			if (!disabled) forget(original)
			if (url) URL.revokeObjectURL(url)
		}
	})
</script>

{#if url}
	<audio controls preload="none" src={url} aria-label="Écouter {file.name}"></audio>
{/if}
{#if !disabled}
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
</style>
