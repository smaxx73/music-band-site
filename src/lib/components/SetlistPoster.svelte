<script lang="ts">
	import { widestWordEm } from '$lib/display-title'
	import ConcertScene from './ConcertScene.svelte'

	// Une setlist en affiche de concert : le groupe, le nom, les premiers titres. Remplit
	// son conteneur, en 3:4. Sa photo, si elle en a une, remplace la scène dessinée. Trop petite pour son
	// texte (vue liste), des lignes le remplacent : c'est l'ordre des morceaux qui la fait reconnaître.
	const TITLES_SHOWN = 4
	let { id, name, groupName, songTitles, photoUrl = null }: {
		id: number; name: string; groupName: string | null; songTitles: string[]; photoUrl?: string | null
	} = $props()
</script>

<span class="poster" aria-hidden="true">
	{#if photoUrl}<img src={photoUrl} alt="" loading="lazy" />{:else}<ConcertScene seed={id} />{/if}
	<span class="shade" class:photo={photoUrl}></span>
	<span class="ink">
		{#if groupName}<span class="group">{groupName}</span>{/if}
		<span class="name" class:long={name.length > 22} style:--word={widestWordEm(name)}>{name}</span>
		{#if songTitles.length}
			<span class="titles">
				{#each songTitles.slice(0, TITLES_SHOWN) as title}<span>{title}</span>{/each}
				{#if songTitles.length > TITLES_SHOWN}<span class="more">+ {songTitles.length - TITLES_SHOWN}</span>{/if}
			</span>
		{/if}
	</span>
	<span class="lines">{#each [78, 56, 68, 44] as width}<i style:width="{width}%"></i>{/each}</span>
</span>

<style>
	.poster { display: block; position: relative; width: 100%; height: 100%; overflow: hidden; container-type: inline-size; background: var(--sleeve-bg); }
	.shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgb(20 12 24 / .72), rgb(20 12 24 / .5) 55%, transparent 85%); }
	/* Une photo n'a pas de ton garanti : le voile y est plus dense sous le texte. */
	.shade.photo { background: linear-gradient(180deg, rgb(20 12 24 / .8), rgb(20 12 24 / .66) 60%, rgb(20 12 24 / .25)); }
	img { display: block; width: 100%; height: 100%; object-fit: cover; }
	.ink {
		position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 4cqi; padding: 9cqi 8cqi;
		color: var(--sleeve-text); text-align: center;
	}
	.group { font-size: max(.625rem, 5.4cqi); font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: var(--sleeve-kicker); }
	.name {
		font-size: min(var(--largest, 13cqi), calc(82cqi / var(--word))); font-weight: 800; line-height: 1.02; letter-spacing: -.03em; text-wrap: balance; overflow-wrap: anywhere;
		display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden;
	}
	.name.long { --largest: 10cqi; }
	.titles { display: flex; flex-direction: column; gap: .8cqi; max-width: 100%; font-size: max(.6875rem, 6cqi); }
	.titles span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.titles .more { opacity: .8; }
	.lines { display: none; position: absolute; inset: 18% 16% auto; flex-direction: column; gap: 9cqi; }
	.lines i { height: max(2px, 8cqi); border-radius: 1px; background: var(--sleeve-text); }
	@container (max-width: 90px) { .ink { display: none; } .lines { display: flex; } }
</style>
