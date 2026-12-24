<script lang="ts">
	import { player } from '$lib/player.svelte'
	import Cassette from '$lib/components/Cassette.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import PlayerPanel from '$lib/components/PlayerPanel.svelte'
	import SongCover from '$lib/components/SongCover.svelte'
	import { reveal } from '$lib/motion'
	import { formatDateOnly } from '$lib/date'
	import { afterNavigate } from '$app/navigation'

	let el = $state<HTMLAudioElement | null>(null)

	// L'élément est monté en permanence, même sans piste : une waveform de page peut
	// s'y attacher dès son montage, sans dépendre de l'ordre de rendu.
	$effect(() => {
		player.bindMedia(el)
		return () => { player.bindMedia(null) }
	})

	// Masquée tant qu'une waveform de la page pilote déjà le même média.
	const visible = $derived(player.track !== null && player.viewCount === 0)

	function validDuration(value: number | null | undefined) {
		return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
	}

	const nextLabel = $derived.by(() => {
		const next = player.queue[0]
		return !next ? '' : next.personal ? next.title : `${next.songTitle}, prise ${next.take}`
	})
	const total = $derived(validDuration(player.duration) || validDuration(player.track?.durationS))
	const progress = $derived(total > 0 ? Math.max(0, Math.min(100, (player.currentTime / total) * 100)) : 0)

	// La sidebar et, sur mobile où la barre est fixe, la fin du contenu s'arrêtent
	// au-dessus d'elle : sa hauteur réelle est publiée sur le body (`--mini-player-h`).
	let barHeight = $state(0)
	$effect(() => {
		if (!visible || barHeight === 0) return
		document.body.style.setProperty('--mini-player-h', `${barHeight}px`)
		return () => document.body.style.removeProperty('--mini-player-h')
	})

	// Le volet : la file d'attente sur ordinateur ; au téléphone, tout l'écran, avec les
	// commandes que la barre n'a pas la place de porter.
	let panelOpen = $state(false)
	afterNavigate(() => { panelOpen = false })
	$effect(() => { if (!visible) panelOpen = false })

	// Arrêté depuis son plein écran, c'est le volet qui redescend : une barre qui glisserait aussi
	// lui servirait de cadre, et l'y réduirait.
	const leave = (node: Element) =>
		reveal(node, { y: '100%', duration: node.querySelector('[role=dialog]') ? 0 : 250, leaving: true })

	const place = $derived.by(() => {
		const track = player.track
		if (!track) return ''
		if (track.personal) return track.sharedBy ? `partagé par ${track.sharedBy.author}` : 'espace perso'
		const date = track.sessionDate ? formatDateOnly(track.sessionDate, { day: 'numeric', month: 'short', year: 'numeric' }) : null
		return [`prise ${track.take}`, date].filter(Boolean).join(' · ')
	})

	function formatTime(s: number) {
		if (!isFinite(s)) return '0:00'
		const m = Math.floor(s / 60)
		const sec = Math.floor(s % 60)
		return `${m}:${String(sec).padStart(2, '0')}`
	}

	function scrub(event: Event) {
		const pct = parseFloat((event.target as HTMLInputElement).value)
		if (total > 0) player.seek((pct / 100) * total)
	}

	function syncTime() {
		const time = el?.currentTime
		if (typeof time === 'number' && Number.isFinite(time)) player.currentTime = Math.max(0, time)
	}

	function onTimeUpdate() {
		syncTime()
		if (el) player.noteProgress(el.currentTime, el.paused)
	}

	function syncDuration() {
		const duration = el?.duration
		if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
			player.duration = duration
		}
	}
</script>

<audio
	bind:this={el}
	preload="metadata"
	onplay={() => (player.isPlaying = true)}
	onpause={() => {
		player.isPlaying = false
		player.noteProgress(el?.currentTime ?? 0, true)
	}}
	ontimeupdate={onTimeUpdate}
	onseeking={syncTime}
	onseeked={syncTime}
	onloadedmetadata={syncDuration}
	ondurationchange={syncDuration}
	onended={() => player.handleEnded()}
></audio>

{#if visible && player.track}
	{@const track = player.track}
	{@const href = !track.personal ? `/recording/${track.recordingId}` : track.sharedBy ? `/posts/${track.sharedBy.postId}` : `/perso/${track.recordingId}`}
	<!-- Comme la mini-barre d'une plateforme d'écoute : la pochette du morceau, ce qui
	     joue, puis les commandes. -->
	<div class="mini-player" bind:offsetHeight={barHeight} in:reveal={{ y: '100%', duration: 250 }} out:leave>
		<a {href} class="mini-cover" tabindex="-1" aria-hidden="true">
			{#if track.personal}
				<span class="mini-personal"><Cassette seed={track.recordingId} playing={player.isPlaying} /></span>
			{:else}
				<SongCover songId={track.songId} title={track.songTitle} size={44} coverVersion={track.coverVersion} />
			{/if}
		</a>

		<div class="mini-body">
			<div class="mini-title">
				<a {href}>{track.personal ? track.title : track.songTitle}</a>
				<span class="mini-take">{place}</span>
			</div>
			<div class="mini-progress">
				<span class="mini-time">{formatTime(player.currentTime)}</span>
				<input
					type="range"
					min="0"
					max="100"
					step="0.1"
					value={progress}
					oninput={scrub}
					aria-label="Position de lecture"
					class="mini-seek"
					style="--progress: {progress}%"
				/>
				<span class="mini-time">{formatTime(total)}</span>
			</div>
		</div>

		<button
			class="mini-btn mini-play"
			onclick={() => player.toggle()}
			title={player.isPlaying ? 'Pause' : 'Lecture'}
			aria-label={player.isPlaying ? 'Pause' : 'Lecture'}
		><Icon name={player.isPlaying ? 'pause' : 'play'} size="1rem" /></button>

		{#if player.queue.length > 0}
			<button
				class="mini-btn mini-next"
				onclick={() => player.next()}
				title="Suivant : {nextLabel}"
				aria-label="Piste suivante"
			><Icon name="skip-forward" size="0.95rem" /></button>
			<button
				class="mini-btn mini-next mini-queue"
				onclick={() => (panelOpen = !panelOpen)}
				aria-expanded={panelOpen}
				title="File d'attente ({player.queue.length})"
				aria-label="File d'attente, {player.queue.length} en attente"
			><Icon name="list" size="1rem" /><span class="queue-count">{player.queue.length}</span></button>
		{/if}

		<button class="mini-btn mini-next mini-expand" onclick={() => (panelOpen = true)} aria-expanded={panelOpen} title="Agrandir le lecteur" aria-label="Agrandir le lecteur">
			<Icon name="chevron-down" size="1.1rem" />
		</button>
		<button class="mini-btn mini-close" onclick={() => player.close()} title="Fermer le lecteur" aria-label="Fermer le lecteur">
			<Icon name="close" size="0.9rem" />
		</button>

		{#if panelOpen}
			<PlayerPanel {href} {place} {total} onClose={() => (panelOpen = false)} />
		{/if}
	</div>
{/if}

<style>
	/* Collée au bas de la fenêtre, qui défile : dernière du shell, elle ne recouvre
	   jamais la fin du contenu. */
	.mini-player {
		position: sticky;
		bottom: 0;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 1rem;
		background: var(--color-nav);
		border-top: 1px solid rgba(255, 255, 255, 0.08);
		z-index: 95;
	}

	.mini-btn {
		flex-shrink: 0;
		background: transparent;
		border: none;
		color: var(--color-on-ink);
		cursor: pointer;
		border-radius: var(--radius-md);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	/* Le ▶ rond orange des en-têtes et des lecteurs, à l'échelle de la barre. */
	.mini-play {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background: var(--color-accent);
		color: #fff;
		font-size: 0.9rem;
	}

	.mini-cover {
		display: flex;
		flex-shrink: 0;
		border-radius: var(--radius-md);
		overflow: hidden;
	}

	.mini-play:hover { filter: brightness(1.08); }

	/* Un enregistrement perso n'a pas de pochette : sa cassette en tient lieu. */
	.mini-personal {
		display: grid;
		align-items: center;
		width: 44px;
		height: 44px;
		padding: 3px;
		background: rgba(255, 255, 255, 0.1);
	}

	.mini-close {
		width: 32px;
		height: 32px;
		font-size: var(--text-xs);
	}

	.mini-next {
		width: 36px;
		height: 36px;
	}
	.mini-queue { position: relative; }
	.queue-count {
		position: absolute; top: 1px; right: -1px; min-width: 15px; padding: 0 3px; border-radius: var(--radius-pill);
		background: rgba(255, 255, 255, 0.2); color: #fff; font-size: var(--text-2xs); line-height: 15px; font-weight: 700;
	}
	.mini-expand { display: none; }
	.mini-expand :global(svg) { transform: rotate(180deg); }

	.mini-close:hover,
	.mini-next:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }

	.mini-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.mini-title {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		font-size: var(--text-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.mini-title a {
		color: #fff;
		font-weight: 600;
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.mini-title a:hover { text-decoration: underline; }

	.mini-take { color: var(--color-on-ink); overflow: hidden; text-overflow: ellipsis; }

	.mini-progress {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.mini-time {
		font-size: var(--text-2xs);
		color: var(--color-on-ink);
		font-variant-numeric: tabular-nums;
		flex-shrink: 0;
	}

	/* Piste remplie jusqu'à la position courante, sans JS de dessin */
	.mini-seek {
		flex: 1;
		min-width: 0;
		height: 4px;
		-webkit-appearance: none;
		appearance: none;
		background: linear-gradient(
			to right,
			var(--color-accent) var(--progress),
			rgba(255, 255, 255, 0.18) var(--progress)
		);
		border-radius: 2px;
		cursor: pointer;
	}

	.mini-seek::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: #fff;
	}

	.mini-seek::-moz-range-thumb {
		width: 11px;
		height: 11px;
		border: none;
		border-radius: 50%;
		background: #fff;
	}

	/* Volet ouvert, la barre passe devant celle du haut et les onglets, qu'il recouvre au téléphone. */
	.mini-player:has(:global(.panel)) { z-index: 125; }

	/* Fixée juste au-dessus de la barre d'actions (enregistrement/upload/notifications). */
	@media (max-width: 640px) {
		.mini-player {
			position: fixed;
			left: 0;
			right: 0;
			bottom: var(--footer-actions-h);
			padding: 0.45rem 0.7rem;
			gap: 0.6rem;
		}
		/* Titre, puis prise et date dessous : sur une ligne, l'un chassait l'autre. */
		.mini-title { flex-direction: column; gap: 0; align-items: stretch; }
		.mini-take { font-size: var(--text-xs); }
		.mini-time, .mini-queue, .mini-close { display: none; }
		.mini-expand { display: flex; width: 40px; height: 44px; }
		.mini-next:not(.mini-expand) { height: 44px; }
	}
</style>
