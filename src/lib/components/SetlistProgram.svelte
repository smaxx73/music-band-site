<script lang="ts">
	import { formatTimecode } from '$lib/youtube'
	import { runningTimes } from '$lib/setlist-running-time'
	import { songTempoLabel } from '$lib/tempo'
	import type { SetlistProgramItem } from '$lib/types'
	import Icon from './Icon.svelte'
	import SongCover from './SongCover.svelte'

	// Le programme d'une setlist, en lecture : ce qu'on jouera, dans l'ordre, et où l'on en
	// sera après chaque morceau. Tonalité et tempo ne s'écrivent que s'ils sont connus —
	// une colonne de tirets n'aiderait personne. Le réordonner : SetlistSongs.
	let { items }: { items: SetlistProgramItem[] } = $props()
	const times = $derived(runningTimes(items))
	const anyDuration = $derived(items.some((i) => i.reference_duration_s !== null))
	const WORK_LABELS: Record<string, string> = {
		en_apprentissage: 'en apprentissage', proposition_de_travail: 'proposition de travail', abandonne: 'abandonné'
	}
</script>

<ol class="program">
	{#each items as item, i (item.id)}
		{@const facts = [item.song_key, songTempoLabel(item), item.song_composer].filter(Boolean)}
		{@const time = times[i]}
		<li>
			<span class="number">{i + 1}</span>
			<SongCover songId={item.song_id} title={item.song_title} size={44} coverVersion={item.cover_version} />
			<span class="body">
				<a class="title" href="/songs/{item.song_id}">{item.song_title}</a>
				<span class="meta">
					{facts.join(' · ')}{#if WORK_LABELS[item.song_status]}{#if facts.length}{' · '}{/if}<span class="work">{WORK_LABELS[item.song_status]}</span>{/if}
				</span>
			</span>
			<span class="links">
				{#if item.has_sheet}
					<a href="/songs/{item.song_id}/partition" title="Feuille de répétition" aria-label="Feuille de répétition de {item.song_title}"><Icon name="sheet" size="1.15rem" /></a>
				{/if}
				{#if item.attachment_count > 0}
					<a href="/songs/{item.song_id}#partitions" title="Partitions PDF ({item.attachment_count})" aria-label="Partitions PDF de {item.song_title}"><Icon name="music" size="1.15rem" /></a>
				{/if}
			</span>
			{#if anyDuration}
				<span class="time">
					<span class="duration" class:unknown={item.reference_duration_s === null}>
						{item.reference_duration_s === null ? 'durée ?' : formatTimecode(item.reference_duration_s)}
					</span>
					<span class="running" title="Durée du programme à la fin de ce morceau">
						{time.approximate ? '≈ ' : ''}{formatTimecode(time.end_s)}
					</span>
				</span>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.program { list-style: none; margin: 0; padding: 0; }
	li { display: flex; align-items: center; gap: .8rem; min-height: 62px; padding: .5rem .3rem .5rem 0; border-bottom: 1px solid var(--color-border-light); }
	.number { width: 1.9rem; flex-shrink: 0; text-align: right; font-size: var(--text-lg); font-weight: 700; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
	.body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
	.title { font-size: var(--text-lg); font-weight: 650; line-height: 1.25; color: var(--color-text); text-decoration: none; overflow-wrap: anywhere; }
	.title:hover { color: var(--color-accent-dark); }
	.meta { font-size: var(--text-sm); color: var(--color-text-secondary); }
	.work { color: var(--color-accent-dark); }
	.links { display: flex; }
	.links a { display: grid; place-items: center; width: 40px; height: 44px; border-radius: var(--radius-lg); color: var(--color-text-secondary); }
	.links a:hover { background: var(--color-bg-muted); color: var(--color-accent-dark); }
	.time { display: flex; flex-direction: column; align-items: flex-end; min-width: 4.2rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.duration { font-weight: 600; }
	.duration.unknown { font-weight: 400; font-size: var(--text-xs); color: var(--color-text-muted); }
	.running { font-size: var(--text-xs); color: var(--color-text-secondary); }
	@media (max-width: 640px) {
		li { gap: .55rem; }
		.number { width: 1.5rem; }
		.title { font-size: var(--text-base); }
		.links a { width: 34px; }
		.time { min-width: 3.6rem; }
	}
</style>
