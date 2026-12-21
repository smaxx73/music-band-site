<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { PlayerTrack, RecordingTrack } from '$lib/player.svelte'
	import Icon from './Icon.svelte'
	import PlayAllButton from './PlayAllButton.svelte'
	import SongWave from './SongWave.svelte'

	// Un groupe de prises sur une ligne repliable : un morceau dans une session, une session
	// dans un morceau. Visuel, titre, forme d'onde, nombre de prises et ▶ ; toucher la ligne
	// déplie les prises dessous. Les deux vues partagent ce composant pour ne pas diverger.
	let { id, open, onToggle, active = false, count, countTitle, wave, tracks, playLabel, visual, title, subtitle, children }: {
		id: string; open: boolean; onToggle: () => void
		/** Une de ses prises est dans le lecteur : le titre passe en orange. */
		active?: boolean
		count: number; countTitle?: string
		/** La prise dont la ligne montre l'onde (la page choisit laquelle). */
		wave: RecordingTrack | null
		tracks: PlayerTrack[]; playLabel: string
		visual: Snippet; title: Snippet; subtitle?: Snippet; children: Snippet
	} = $props()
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
		{#if tracks.length}
			<PlayAllButton quiet series {tracks} label={playLabel} />
		{:else}
			<span class="play-slot"></span>
		{/if}
	</div>
	{#if open}{@render children()}{/if}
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
	.chevron { display: grid; color: var(--color-text-muted); transition: transform .15s; }
	.rotated { transform: rotate(180deg); }
	.play-slot { width: 44px; flex-shrink: 0; }
	.active .title { color: var(--color-accent-dark); }
	@media (hover: hover) { .toggle:hover .title { color: var(--color-accent-dark); } }
	@container (max-width: 600px) {
		.wave-slot { display: none; }
	}
	@media (max-width: 640px) {
		.title { font-size: var(--text-base); }
	}
</style>
