<script lang="ts">
	import Icon from '$lib/components/Icon.svelte'
	import { formatTimecode } from '$lib/youtube'
	import type { MiniBarPosition } from '$lib/recording-minibar'

	// Le lecteur d'une prise, réduit à une barre de 56 px quand sa carte a quitté l'écran :
	// on lit les commentaires sans perdre la lecture, ni les repères qui les situent dans
	// le morceau. La carte entière, collée, prenait jusqu'à 45 % de la fenêtre.
	type Marker = { id: number | string; time: number; label: string; draft?: boolean }

	let {
		title,
		currentTime,
		duration,
		isPlaying,
		ready,
		peaks = [],
		markers = [],
		onToggle,
		onSeek,
		onMarkerSelect,
		onExpand,
		position = 'top',
		collapsed = false,
		onMove,
		onCollapse
	}: {
		title: string
		currentTime: number
		duration: number
		isPlaying: boolean
		ready: boolean
		/** Forme d'onde de la prise ; vide pour une vidéo seule, qui n'a qu'une barre. */
		peaks?: number[]
		markers?: Marker[]
		onToggle: () => void
		onSeek: (seconds: number) => void
		onMarkerSelect: (id: Marker['id']) => void
		/** Revenir au lecteur complet. */
		onExpand: () => void
		/** Collée en haut ou en bas de la fenêtre : en haut, elle peut cacher ce qu'on lit. */
		position?: MiniBarPosition
		/** Repliée en pastille (lecture et position seules), pour ne rien cacher. */
		collapsed?: boolean
		onMove: () => void
		onCollapse: (collapsed: boolean) => void
	} = $props()

	const BAR_COUNT = 72

	// Le maximum de chaque tranche : un pic isolé reste visible, comme sur la grande forme d'onde.
	const bars = $derived.by(() => {
		if (peaks.length === 0) return []
		const size = peaks.length / BAR_COUNT
		const raw = Array.from({ length: BAR_COUNT }, (_, i) => {
			let max = 0
			for (let j = Math.floor(i * size); j < Math.min(peaks.length, Math.floor((i + 1) * size) || 1); j++) {
				max = Math.max(max, Math.abs(peaks[j]))
			}
			return max
		})
		const top = Math.max(...raw) || 1
		return raw.map((value) => Math.max(0.12, value / top))
	})

	const progress = $derived(duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0)
	const shownMarkers = $derived(duration > 0 ? markers.filter((m) => m.time <= duration) : [])

	let track = $state<HTMLElement | null>(null)

	function seekAt(event: MouseEvent) {
		if (!track || !duration) return
		const rect = track.getBoundingClientRect()
		onSeek(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration)
	}

	function onKey(event: KeyboardEvent) {
		if (!duration) return
		const step = event.shiftKey ? 30 : 5
		if (event.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + step))
		else if (event.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - step))
		else if (event.key === 'Home') onSeek(0)
		else return
		event.preventDefault()
	}

	function selectMarker(marker: Marker) {
		onSeek(marker.time)
		if (!marker.draft) onMarkerSelect(marker.id)
	}
</script>

{#if collapsed}
	<div class="mini-pill" role="region" aria-label="Lecteur réduit, replié">
		<button
			class="mini-play"
			onclick={onToggle}
			disabled={!ready}
			aria-label={isPlaying ? 'Pause' : 'Lecture'}
			title={isPlaying ? 'Pause' : 'Lecture'}
		>
			<Icon name={isPlaying ? 'pause' : 'play'} size="1.1rem" />
		</button>
		<span class="mini-pill-time" aria-hidden="true">{formatTimecode(currentTime)}</span>
		<button
			class="mini-tool"
			onclick={() => onCollapse(false)}
			aria-label="Déplier le lecteur réduit"
			title="Déplier le lecteur réduit"
		>
			<Icon name="waveform" size="1rem" />
		</button>
	</div>
{:else}
<div class="mini-bar" role="region" aria-label="Lecteur réduit">
	<button
		class="mini-play"
		onclick={onToggle}
		disabled={!ready}
		aria-label={isPlaying ? 'Pause' : 'Lecture'}
		title={isPlaying ? 'Pause' : 'Lecture'}
	>
		<Icon name={isPlaying ? 'pause' : 'play'} size="1.1rem" />
	</button>

	<div class="mini-main">
		<button class="mini-title" onclick={onExpand} title="Revenir au lecteur complet">
			<span class="mini-title-text">{title}</span>
			<Icon name="chevron-down" size="0.8rem" class="mini-expand" />
		</button>
		<div class="mini-track-wrap">
			<div
				class="mini-track"
				class:flat={bars.length === 0}
				bind:this={track}
				role="slider"
				tabindex="0"
				aria-label="Position dans la prise"
				aria-valuemin={0}
				aria-valuemax={Math.round(duration)}
				aria-valuenow={Math.round(currentTime)}
				aria-valuetext="{formatTimecode(currentTime)} sur {formatTimecode(duration)}"
				onclick={seekAt}
				onkeydown={onKey}
			>
				{#if bars.length > 0}
					{#each bars as height, i (i)}
						<span class="mini-wave" class:played={(i + 0.5) / bars.length <= progress} style="height: {Math.round(height * 100)}%"></span>
					{/each}
				{:else}
					<span class="mini-line"><span class="mini-line-fill" style="width: {progress * 100}%"></span></span>
				{/if}
			</div>
			{#each shownMarkers as marker (marker.id)}
				<button
					class="mini-marker"
					class:draft={marker.draft}
					style="left: {(marker.time / duration) * 100}%"
					aria-label={marker.label}
					title={marker.label}
					onclick={() => selectMarker(marker)}
				></button>
			{/each}
		</div>
	</div>

	<span class="mini-times" aria-hidden="true">
		<span>{formatTimecode(currentTime)}</span>
		<span class="mini-total">{formatTimecode(duration)}</span>
	</span>

	<span class="mini-tools">
		<button
			class="mini-tool"
			onclick={onMove}
			aria-label={position === 'top' ? 'Placer le lecteur réduit en bas' : 'Placer le lecteur réduit en haut'}
			title={position === 'top' ? 'Placer en bas' : 'Placer en haut'}
		>
			<Icon name={position === 'top' ? 'arrow-down' : 'arrow-up'} size="0.95rem" />
		</button>
		<button
			class="mini-tool"
			onclick={() => onCollapse(true)}
			aria-label="Replier le lecteur réduit"
			title="Replier"
		>
			<Icon name="minus" size="0.95rem" />
		</button>
	</span>
</div>
{/if}

<style>
	.mini-bar {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		height: 56px;
		padding: 0 var(--space-3) 0 var(--space-2);
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-xl);
		box-shadow: var(--shadow-popover);
	}

	.mini-play {
		width: 40px;
		height: 40px;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		border: none;
		border-radius: var(--radius-pill);
		background: var(--color-accent);
		color: var(--color-bg);
		cursor: pointer;
	}

	.mini-play:disabled { opacity: var(--disabled-opacity); cursor: default; }

	.mini-main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.mini-title {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		align-self: flex-start;
		max-width: 100%;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-text);
		cursor: pointer;
	}

	.mini-title:hover { text-decoration: underline; }

	.mini-title-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	.mini-title :global(.mini-expand) { flex: none; color: var(--color-text-muted); }

	.mini-track-wrap { position: relative; }

	.mini-track {
		height: 22px;
		display: flex;
		align-items: center;
		gap: 1px;
		cursor: pointer;
		border-radius: var(--radius-sm);
	}

	.mini-track:focus-visible { outline-offset: 2px; }

	.mini-wave {
		flex: 1 1 0;
		min-width: 1px;
		border-radius: 1px;
		background: var(--color-border-input);
	}

	.mini-wave.played { background: var(--color-accent); }

	.mini-line {
		flex: 1;
		height: 4px;
		border-radius: var(--radius-pill);
		background: var(--color-border-input);
		overflow: hidden;
	}

	.mini-line-fill { display: block; height: 100%; background: var(--color-accent); }

	/* Repères des commentaires : petits à l'œil, mais une cible de 28 px au doigt. */
	.mini-marker {
		position: absolute;
		top: -3px;
		width: 8px;
		height: 8px;
		margin-left: -4px;
		padding: 0;
		border: 1.5px solid var(--color-bg-subtle);
		border-radius: var(--radius-pill);
		background: var(--color-accent-dark);
		cursor: pointer;
	}

	.mini-marker::after {
		content: '';
		position: absolute;
		inset: -10px;
	}

	.mini-marker.draft {
		background: var(--color-bg-subtle);
		border: 1.5px dashed var(--color-accent-dark);
	}

	.mini-times {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-size: var(--text-xs);
		line-height: 1.3;
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.mini-total { color: var(--color-text-muted); }

	/* Déplacer, replier : secondaires, ils ne prennent ni fond ni cadre. */
	.mini-tools {
		flex: none;
		display: flex;
		gap: 0.1rem;
		margin-right: calc(-1 * var(--space-1));
	}

	.mini-tool {
		width: 32px;
		height: 32px;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: none;
		border-radius: var(--radius-pill);
		background: none;
		color: var(--color-text-secondary);
		cursor: pointer;
	}

	.mini-tool:hover { background: var(--color-border-light); color: var(--color-text); }

	/* Repliée : la lecture, la position et de quoi déplier — rien d'autre ne cache la page. */
	.mini-pill {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		height: 48px;
		padding: 0 var(--space-1);
		background: var(--color-bg-subtle);
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-pill);
		box-shadow: var(--shadow-popover);
	}

	.mini-pill .mini-play { width: 38px; height: 38px; }

	.mini-pill-time {
		font-size: var(--text-xs);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	@media (max-width: 640px) {
		.mini-tool { width: 36px; height: 36px; }
	}
</style>
