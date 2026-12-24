<script lang="ts">
	import type { Snippet } from 'svelte'
	import { player, type RecordingTrack } from '$lib/player.svelte'
	import Icon from './Icon.svelte'
	import PlayAllButton from './PlayAllButton.svelte'
	import SongWave from './SongWave.svelte'

	// Un groupe de prises sur une ligne repliable : un morceau dans une session, une session
	// dans un morceau. Les deux vues partagent ce composant pour ne pas diverger.
	//
	// Repliée, la ligne représente le groupe par UNE prise — la référence, sinon la dernière
	// (la page la désigne) : son onde est celle-là, et ▶ fait écouter celle-là, rien d'autre.
	// Une onde qui changeait au premier ▶, parce que la lecture partait de la première prise,
	// trompait sur ce qu'on allait entendre. Enchaîner toutes les prises se demande une fois
	// la ligne dépliée ; le bandeau de la page, lui, enchaîne tout.
	let { id, open, onToggle, active = false, count, countTitle, listen, listenLabel, tracks, more, visual, title, subtitle, children }: {
		id: string; open: boolean; onToggle: () => void
		/** Une de ses prises est dans le lecteur : le titre passe en orange. */
		active?: boolean
		count: number; countTitle?: string
		/** La prise représentative : son onde, et ce que lance ▶. */
		listen: RecordingTrack | null
		/** Ce que ▶ annonce (« Écouter la prise de référence de … »). */
		listenLabel: string
		/** Toutes les prises avec piste audio du groupe, dans l'ordre de la liste. */
		tracks: RecordingTrack[]
		/** Lien vers l'autre page (le morceau, la session), en tête des prises dépliées. */
		more: { href: string; label: string }
		visual: Snippet; title: Snippet; subtitle?: Snippet; children: Snippet
	} = $props()

	// Une autre prise du groupe lancée depuis la liste dépliée : l'onde suit ce qu'on entend.
	const playing = $derived(tracks.find(t => player.isCurrent(t)) ?? null)
	const wave = $derived(playing ?? listen)
	const seriesId = $derived(`group:${tracks.map(t => t.recordingId).join(',')}`)
	const seriesCurrent = $derived(player.seriesId === seriesId && !!playing)

	function playSeries() {
		if (seriesCurrent && player.isPlaying) player.pause()
		else if (seriesCurrent) player.play()
		else player.playAll(tracks, seriesId)
	}
</script>

<section class="group" {id} class:active class:open>
	<div class="head">
		<button class="toggle" aria-expanded={open} onclick={onToggle}>
			<span class="visual">{@render visual()}</span>
			<span class="text">
				<span class="title">{@render title()}</span>
				{#if subtitle}<span class="subtitle">{@render subtitle()}</span>{/if}
			</span>
			<span class="wave-slot">{#if wave}<SongWave track={wave} />{/if}</span>
			<span class="count" title={countTitle}>{count} prise{count > 1 ? 's' : ''}</span>
			<span class="chevron" class:rotated={open}><Icon name="chevron-down" size="0.9em" /></span>
		</button>
		{#if listen}
			<PlayAllButton quiet tracks={[listen]} follow={tracks} label={listenLabel} />
		{:else}
			<span class="play-slot"></span>
		{/if}
	</div>
	{#if open}
		<div class="reveal">
		<div class="open-bar">
			<a href={more.href}>{more.label}</a>
			{#if tracks.length > 1}
				<button type="button" class="series" onclick={playSeries}>
					<Icon name={seriesCurrent && player.isPlaying ? 'pause' : 'play'} size="0.85rem" />
					{seriesCurrent ? (player.isPlaying ? 'Pause' : 'Reprendre') : `Écouter les ${tracks.length} prises`}
				</button>
			{/if}
		</div>
		{@render children()}
		</div>
	{/if}
</section>

<style>
	.group { border-bottom: 1px solid var(--color-border-light); padding: .55rem 0; container-type: inline-size; }
	.open { padding-bottom: .9rem; }
	.head { display: flex; align-items: center; gap: .5rem; min-width: 0; }
	.toggle {
		flex: 1; min-width: 0; min-height: 52px; display: flex; align-items: center; gap: clamp(.6rem, 2cqi, 1.1rem);
		background: transparent; border: 0; padding: 0; cursor: pointer; color: inherit; font: inherit; text-align: left;
		border-radius: .6rem;
	}
	.visual { display: grid; width: 46px; height: 46px; flex-shrink: 0; border-radius: var(--radius-sm); overflow: hidden; }
	.text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
	/* Deux lignes au plus : un long titre de session ne doit pas étirer la ligne. */
	.title {
		font-size: var(--text-lg); font-weight: 650; line-height: 1.25; overflow-wrap: anywhere;
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
	}
	.subtitle { font-size: var(--text-sm); color: var(--color-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	/* L'onde n'a de place que sur une ligne large : au téléphone, le titre passe avant. */
	.wave-slot { flex: 0 1 20rem; min-width: 6rem; }
	.count { color: var(--color-text-secondary); white-space: nowrap; min-width: 4.6em; text-align: right; }
	.chevron { display: grid; color: var(--color-text-muted); transition: transform var(--motion-fast); }
	.rotated { transform: rotate(180deg); }
	.play-slot { width: 44px; flex-shrink: 0; }
	.active .title { color: var(--color-accent-dark); }
	@media (hover: hover) { .toggle:hover .title { color: var(--color-accent-dark); } }
	/* Aligné sur le titre, sous le visuel : le lien vers l'autre page, et l'enchaînement. */
	.open-bar {
		display: flex; align-items: center; flex-wrap: wrap; gap: .25rem 1.25rem; font-size: var(--text-sm);
		margin: .1rem 0 .4rem calc(46px + clamp(.6rem, 2cqi, 1.1rem));
	}
	.open-bar a { color: var(--color-text-secondary); }
	.series {
		display: inline-flex; align-items: center; gap: .35rem; min-height: 36px; padding: 0;
		border: 0; background: none; font: inherit; font-weight: 600; color: var(--color-accent-dark); cursor: pointer;
	}
	.series:hover { text-decoration: underline; }
	@container (max-width: 600px) {
		.wave-slot { display: none; }
		.open-bar { margin-left: 0; }
	}
	@media (max-width: 640px) {
		.title { font-size: var(--text-base); }
	}
</style>
