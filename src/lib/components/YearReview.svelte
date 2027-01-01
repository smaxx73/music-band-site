<!-- Le bilan de l'année d'un membre, en pleine fenêtre : une suite de scènes qu'il fait avancer à son rythme. Ce qui s'y dit
     vient de src/lib/year-review.ts. Voir « Bilan de l'année » dans docs/features.md. -->
<script lang="ts">
	import { onMount, tick } from 'svelte'
	import { goto } from '$app/navigation'
	import Icon from '$lib/components/Icon.svelte'
	import ReviewDigits from '$lib/components/ReviewDigits.svelte'
	import ReviewDisc from '$lib/components/ReviewDisc.svelte'
	import ReviewShare from '$lib/components/ReviewShare.svelte'
	import { textEm, widestWordEm } from '$lib/display-title'
	import { LEGAL } from '$lib/legal'
	import { player } from '$lib/player.svelte'
	import { inkPhoto } from '$lib/two-inks'
	import { formatDurationLong } from '$lib/types'
	import {
		BANDS, SPINES, TYPE_COLORS, WAVE, commentsText, concertsText, concertsTitle, datesText, dayText, fillDigits, groupsText, groupsTitle, inkAt, monthRange,
		musicText, nextText, playedText, plural, reviewDay, reviewScenes, songText, typeCounts, vinyls, type YearReview
	} from '$lib/year-review'

	let { review }: { review: YearReview } = $props()

	const scenes = $derived(reviewScenes(review))
	let index = $state(0)
	const scene = $derived(scenes[index])
	let sharing = $state(false)
	let title = $state<HTMLElement>()

	async function show(to: number) {
		if (to < 0 || to >= scenes.length || to === index) return
		audio?.pause()
		index = to
		// Au lecteur d'écran, la nouvelle scène s'annonce par son titre.
		await tick()
		title?.focus({ preventScroll: true })
	}

	function onkeydown(e: KeyboardEvent) {
		if (sharing || e.ctrlKey || e.metaKey || e.altKey) return
		if (e.key === 'ArrowRight') void show(index + 1)
		else if (e.key === 'ArrowLeft') void show(index - 1)
		else if (e.key === 'Escape') void goto('/')
	}

	let touch: { x: number; y: number } | null = null
	function ontouchstart(e: TouchEvent) {
		touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
	}
	function ontouchend(e: TouchEvent) {
		if (!touch) return
		const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y
		// Depuis le bord gauche, c'est le geste « retour » du téléphone.
		if (Math.abs(dx) > 48 && Math.abs(dx) > 2 * Math.abs(dy) && touch.x > 24) void show(index + (dx < 0 ? 1 : -1))
		touch = null
	}

	// ─── Les extraits : un seul son à la fois, lecteur partagé compris.
	let audio = $state<HTMLAudioElement>()
	let heard = $state<number | null>(null)
	let failed = $state(false)
	async function listen(groupId: number) {
		if (!audio) return
		if (heard === groupId) return audio.pause()
		player.pause()
		failed = false
		audio.src = `/api/year-review/extracts/${groupId}?annee=${review.year}`
		heard = groupId
		await audio.play().catch((err: unknown) => {
			if (heard !== groupId) return
			heard = null
			// Une lecture coupée par une autre n'est pas un échec.
			failed = !(err instanceof DOMException && err.name === 'AbortError')
		})
	}

	// ─── Les photos en deux encres, préparées pendant qu'on regarde les premières scènes.
	let inked = $state<Record<number, string>>({})
	let dayPhoto = $state<string | null>(null)
	onMount(() => {
		const made: string[] = []
		let gone = false
		const keep = (url: string, set: () => void) => {
			if (gone) return URL.revokeObjectURL(url)
			made.push(url)
			set()
		}
		void (async () => {
			try {
				if (scenes.includes('day') && review.bigDay?.photo) {
					const url = await inkPhoto(review.bigDay.photo, 1170, 570, ['#321038', '#F0C364'], 12)
					keep(url, () => (dayPhoto = url))
				}
			} catch { /* la scène se passe de sa photo */ }
			if (!scenes.includes('album')) return
			for (const [k, photos] of fillDigits(String(review.year), review.photos).entries()) {
				await Promise.all(photos.map(async (photo, row) => {
					try {
						const url = await inkPhoto(`${photo.url}&size=strip`, 540, 203, inkAt(k, row), 7)
						keep(url, () => (inked[photo.id] = url))
					} catch { /* la bande garde sa couleur */ }
				}))
			}
		})()
		return () => {
			gone = true
			made.forEach((url) => URL.revokeObjectURL(url))
		}
	})

	// ─── Dessins
	const BRAND: [string, string, string] = ['#FFCC87', '#FE8251', '#2A1830']
	const CLAY: [string, string, string] = ['#E3A083', '#B4532F', '#4A1A10']

	const before = (month: number) => review.months.slice(0, month).reduce((n, m) => n + m.length, 0)
	const most = $derived(Math.max(...review.months.map((m) => m.length), 1))
	// Peu de dates : des cases plus hautes, pour que l'écran ne reste pas vide.
	const box = $derived(Math.min(72, Math.max(29, 232 / most)))
	const spines = $derived(Math.min(60, Math.max(1, vinyls(review.seconds))))
	const step = $derived(342 / Math.max(spines, 14))
	const bubbles = $derived(Math.min(review.comments.total, 400))
	const columns = $derived(Math.max(6, Math.ceil(Math.sqrt(bubbles * 0.82))))
	const every = $derived(review.comments.anchored ? Math.max(1, Math.floor(review.comments.total / review.comments.anchored)) : Infinity)
	// Dispersés : à pas régulier, ils dessineraient une diagonale.
	const marked = $derived(new Set(Array.from({ length: review.comments.anchored }, (_, j) => j * every + ((j * 5 + 3) % every))))
	// Trois cartes remplissent l'écran : au-delà, celles qui ont une photo d'abord, toujours dans l'ordre des dates.
	const shownConcerts = $derived(
		[...review.concerts].sort((a, b) => Number(!!b.photo) - Number(!!a.photo)).slice(0, 3).sort((a, b) => a.date.localeCompare(b.date))
	)
	const daySongs = $derived(review.bigDay?.songs.slice(0, 6) ?? [])
	// Un nombre ne se sépare pas de ce qu'il compte, ni un nom de groupe de lui-même.
	const glue = (text: string) => review.groups.filter((g) => g.name.length <= 20).reduce(
		(t, g) => t.replaceAll(g.name, g.name.replaceAll(' ', '\u00a0')),
		text.replace(/(\d) (?=\p{L})/gu, '$1\u00a0').replace(/\u00a0h (?=\d)/g, '\u00a0h\u00a0')
	)
	const beams = [[70, 60], [150, -30], [240, 40], [325, -80]]
	const fit = (text: string, max: number) => Math.min(max, 326 / widestWordEm(text), 620 / textEm(text))
</script>

<svelte:window {onkeydown} />

{#snippet heading(text: string, sub: string, size: number)}
	<header>
		<h1 bind:this={title} tabindex="-1" class="up" style:--s={size}>{text}</h1>
		{#if sub}<p class="up" style:animation-delay=".25s">{glue(sub)}</p>{/if}
	</header>
{/snippet}

{#snippet stat(value: string, label: string, delay: number)}
	<div class="stat up" style:animation-delay="{delay}s"><strong>{value}</strong><span>{label}</span></div>
{/snippet}

<main class="review-screen" {ontouchstart} {ontouchend}>
	<div class="stage scene-{scene}">
		{#key index}
			<section aria-label="Scène {index + 1} sur {scenes.length}">
				{#if scene === 'opening'}
					<img class="logo up" src="/brand/bandstash-inverse.svg" alt="BandStash" width="168" height="19" />
					{@render heading(review.own ? 'Ton année en musique' : 'Votre année en musique', review.own ? `Ce que tu as joué et enregistré en ${review.year}.` : `Ce que ton groupe a joué et enregistré en ${review.year}.`, 52)}
					<div class="sink"><div class="disc fall"><ReviewDisc label={String(review.year)} colors={BRAND} rings={8} /></div></div>
					<div class="crate">
						<svg viewBox="0 0 342 180" aria-hidden="true">
							{#each WAVE as h, i (i)}<rect class="grow" x={7 + i * 50} y={90 - h / 2} width="28" height={h} rx="14" style:animation-delay="{1 + i * 0.07}s" />{/each}
						</svg>
						<button type="button" class="wide up" style:animation-delay="1.3s" onclick={() => show(1)}>Lancer le bilan</button>
					</div>
				{:else if scene === 'dates'}
					{@render heading(plural(review.months.flat().length, 'date'), datesText(review), 66)}
					<svg class="art low" preserveAspectRatio="xMidYMax meet" viewBox="0 0 342 {most * box + 34}" role="img" aria-label="Tes dates, mois par mois">
						{#each review.months as types, m (m)}
							{#each types as type, k (k)}
								<rect class="fall" x={m * 28.6 + 1} y={(most - k - 1) * box} width="25" height={box - 3} rx="4" fill={TYPE_COLORS[type]} style:animation-delay="{0.5 + (before(m) + k) * 0.05}s" />
							{/each}
							<text x={m * 28.6 + 13.5} y={most * box + 24}>{'JFMAMJJASOND'[m]}</text>
						{/each}
						<rect y={most * box + 2} width="342" height="2" fill="#fff" />
					</svg>
					<ul class="legend up" style:animation-delay="2.2s">
						{#each typeCounts(review) as { type, label } (type)}<li><i style:background={TYPE_COLORS[type]}></i>{label}</li>{/each}
					</ul>
				{:else if scene === 'band'}
					{@render heading(`Ton groupe en ${review.year}`, 'Les présences n’ont pas été notées cette année. Voici ce que vous avez joué ensemble.', 50)}
					<div class="tall">
						{#each typeCounts(review).slice(0, 2) as { type, label }, i (type)}{@render stat(label.split(' ')[0], label.split(' ').slice(1).join(' '), 0.4 + i * 0.3)}{/each}
						{#if review.songs}{@render stat(String(review.songs), review.songs > 1 ? 'morceaux' : 'morceau', 1)}{/if}
						{#if review.takes}{@render stat(String(review.takes), review.takes > 1 ? 'prises' : 'prise', 1.3)}{/if}
					</div>
				{:else if scene === 'groups'}
					{@render heading(groupsTitle(review), groupsText(review), 40)}
					<div class="bands">
						{#each review.groups as group, i (group.id)}
							<div class="band up" style:--share={group.dates} style:background={BANDS[i % BANDS.length]} style:animation-delay="{0.5 + i * 0.4}s">
								<div>
									<h2 style:--s={Math.min(i ? 38 : 64, 250 / widestWordEm(group.name))}>{group.name}</h2>
									<p>
										{#if heard === group.id}<Icon name="music" size="1em" /> {group.extract}
										{:else}{[plural(group.dates, 'date'), playedText(group.instruments)].filter(Boolean).join(', ')}{/if}
									</p>
								</div>
								{#if group.extract}
									<button type="button" aria-label="{heard === group.id ? 'Arrêter' : 'Écouter'} {group.name} : {group.extract}" onclick={() => listen(group.id)}>
										<Icon name={heard === group.id ? 'pause' : 'play'} size="1.25rem" />
									</button>
								{/if}
							</div>
						{/each}
					</div>
					{#if failed}<p class="failed" role="alert">Cet extrait ne peut pas être lu pour le moment.</p>{/if}
				{:else if scene === 'music'}
					{@render heading(formatDurationLong(review.seconds), musicText(review), 82)}
					<svg class="art low" preserveAspectRatio="none" viewBox="0 0 342 268" aria-hidden="true">
						{#each { length: spines }, i (i)}
							{@const h = 238 + ((i * 37) % 5) * 7}
							<rect class="grow" x={i * step + 1} y={268 - h} width={step - 2.25} height={h} rx="2" fill={SPINES[(i * 4) % 11]} style:animation-delay="{0.5 + (i * 1.8) / spines}s" />
						{/each}
					</svg>
					<div class="shelf">
						{@render stat(String(review.takes), review.takes > 1 ? 'prises' : 'prise', 2)}
						{@render stat(String(review.songs), review.songs > 1 ? 'morceaux différents' : 'morceau', 2.2)}
					</div>
				{:else if scene === 'song' && review.song}
					{@render heading(review.song.title, songText(review, formatDurationLong(review.song.seconds)), fit(review.song.title, 56))}
					<div class="art"><ReviewDisc label={review.song.title.charAt(0).toLocaleUpperCase('fr')} colors={CLAY} rings={review.song.takes} cover={review.song.cover} /></div>
					{#if review.song.takes <= 40}<p class="caption up" style:animation-delay="2.3s">Un sillon par prise</p>{/if}
				{:else if scene === 'concerts'}
					{@render heading(concertsTitle(review), concertsText(review), 40)}
					<div class="venue">
						<svg class="lights" viewBox="0 0 390 660" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
							<defs>
								<radialGradient id="review-glow" cx="50%" cy="80%" r="75%"><stop offset="0" stop-color="#D8553F" /><stop offset="1" stop-color="#3A1A3D" /></radialGradient>
								<linearGradient id="review-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC27D" stop-opacity=".8" /><stop offset="1" stop-color="#FFC27D" stop-opacity="0" /></linearGradient>
							</defs>
							<rect width="390" height="660" fill="url(#review-glow)" />
							<rect width="390" height="6" fill="#150C18" />
							{#each beams as [x, lean], i (i)}
								<path class="up" d="M{x - 5} 14L{x + 5} 14L{x + lean + 62} 540L{x + lean - 62} 540Z" fill="url(#review-beam)" opacity=".6" style:animation-delay="{0.4 + i * 0.25}s" />
								<path d="M{x - 10} 4h20l-5 15h-10Z" fill="#150C18" />
							{/each}
						</svg>
						<ul class="gigs" class:three={shownConcerts.length > 2}>
							{#each shownConcerts as concert, i (concert.id)}
								<li class="up" class:plain={!concert.photo} style:animation-delay="{0.9 + i * 0.4}s">
									{#if concert.photo}<img src={concert.photo} alt="" />{/if}
									<div><h2>{concert.title}</h2><p>{concert.group}, le {reviewDay(concert.date)}</p></div>
								</li>
							{/each}
							{#if review.concerts.length > shownConcerts.length}<li class="more">et {plural(review.concerts.length - shownConcerts.length, 'autre')}</li>{/if}
						</ul>
					</div>
					<svg class="crowd" viewBox="0 0 390 70" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
						{#each { length: 15 }, i (i)}
							{@const y = 40 - ((i * 37 + 13) % 26)}
							<circle cx={i * 28} cy={y} r={15 + ((i * 7) % 5)} /><path d="M{i * 28 - 28} 72q28-44 56 0Z" />
						{/each}
					</svg>
				{:else if scene === 'day' && review.bigDay}
					{@render heading(`Le\u00a0${reviewDay(review.bigDay.date)}`, dayText(review), Math.min(46, 326 / textEm(`Le ${reviewDay(review.bigDay.date)}`)))}
					{#if review.bigDay.photo}
						<div class="day-photo up" style:animation-delay=".4s">{#if dayPhoto}<img src={dayPhoto} alt="La date du {reviewDay(review.bigDay.date)}" />{/if}</div>
					{/if}
					<ul class="tally">
						{#each daySongs as song, i (song.title)}
							{@const sooner = daySongs.slice(0, i).reduce((n, s) => n + s.takes, 0)}
							<li>
								<h2>{song.title}</h2>
								<div role="img" aria-label={plural(song.takes, 'prise')}>{#each { length: song.takes }, n (n)}<i class="pop" style:animation-delay="{0.6 + (sooner + n) * 0.09}s"></i>{/each}</div>
							</li>
						{/each}
						{#if review.bigDay.songs.length > daySongs.length}<li class="more">et {plural(review.bigDay.songs.length - daySongs.length, 'autre morceau', 'autres morceaux')}</li>{/if}
					</ul>
				{:else if scene === 'comments'}
					{@render heading(plural(review.comments.total, 'retour'), commentsText(review), 54)}
					<svg class="art" preserveAspectRatio="xMidYMin meet" viewBox="0 0 {columns * 28.5} {Math.ceil(bubbles / columns) * 32}" aria-hidden="true">
						{#each { length: bubbles }, i (i)}
							<path class="pop" d="M5 0H17Q22 0 22 5V11Q22 16 17 16H11L5 21V16Q0 16 0 11V5Q0 0 5 0Z" transform="translate({(i % columns) * 28.5 + 3} {Math.floor(i / columns) * 32 + 5})"
								fill={marked.has(i) ? '#FF895C' : '#86BCBA'} style:animation-delay="{0.4 + (i * 2) / bubbles}s" />
						{/each}
					</svg>
				{:else if scene === 'album'}
					{@render heading(plural(review.photos.length, 'photo'), `prises à tes dates, ${monthRange(review.photos.map((p) => p.date))}.`, 58)}
					<div class="art"><ReviewDigits year={review.year} photos={review.photos} {inked} delay={review.highlight ? 1.95 : 0.4} /></div>
					{#if review.highlight}<img class="highlight" src={review.highlight.url} alt="Le {reviewDay(review.highlight.date)}" />{/if}
				{:else if scene === 'end'}
					{@render heading(`${review.own ? 'Voilà ton' : 'Voilà votre'} ${review.year}`, nextText(review), 44)}
					<div class="sums">
						{@render stat(String(review.months.flat().length), review.months.flat().length > 1 ? 'dates' : 'date', 0.4)}
						{#if review.seconds}{@render stat(formatDurationLong(review.seconds), 'de musique', 0.55)}{/if}
						{#if review.songs}{@render stat(String(review.songs), review.songs > 1 ? 'morceaux' : 'morceau', 0.7)}{/if}
						{#if review.takes}{@render stat(String(review.takes), review.takes > 1 ? 'prises' : 'prise', 0.85)}{/if}
					</div>
					<div class="sink"><div class="disc fall" style:animation-delay="1s"><ReviewDisc label={String(review.year)} colors={BRAND} rings={8} /></div></div>
					<div class="crate">
						<img src="/brand/bandstash-inverse.svg" alt="BandStash" width="250" height="28" />
						<a href={LEGAL.siteUrl}>{new URL(LEGAL.siteUrl).host}</a>
					</div>
				{/if}
			</section>
		{/key}

		<div class="progress" aria-hidden="true">{#each scenes as s, i (s)}<i class:done={i <= index}></i>{/each}</div>
		<a class="quit" href="/" aria-label="Quitter le bilan"><Icon name="close" size="1.1rem" /></a>

		{#if scene !== 'opening'}
			<nav aria-label="Scènes">
				<button type="button" class="round" aria-label="Scène précédente" onclick={() => show(index - 1)}><Icon name="chevron-left" size="1.4rem" /></button>
				{#if scene === 'end'}
					<button type="button" class="share" onclick={() => (sharing = true)}><Icon name="send" size="1.1rem" /> Partager</button>
					<button type="button" class="round" aria-label="Revoir le bilan" title="Revoir le bilan" onclick={() => show(0)}><Icon name="repeat" size="1.3rem" /></button>
				{:else}
					<img src="/brand/bandstash-inverse.svg" alt="" width="112" height="12" />
					<button type="button" class="round" aria-label="Scène suivante" onclick={() => show(index + 1)}><Icon name="chevron-right" size="1.4rem" /></button>
				{/if}
			</nav>
		{/if}
	</div>
	<audio bind:this={audio} preload="none" onpause={() => (heard = null)} onended={() => (heard = null)}></audio>
</main>

{#if sharing}<ReviewShare {review} onClose={() => (sharing = false)} />{/if}

<style>
	:global(html:has(.app-shell .review-screen)) { overflow: hidden; scrollbar-gutter: auto; }
	:global(html:has(.review-screen) .modal-backdrop) { z-index: 210; }
	/* Les couleurs des scènes sont celles d'une affiche, pas de l'interface : elles restent dans leur dessin. */
	.review-screen { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; margin: 0; padding: 0; background: #150C18; }
	.stage {
		--ink: var(--sleeve-text); --soft: var(--sleeve-kicker); --bg: var(--sleeve-bg);
		position: relative; width: 100%; height: 100%; overflow: hidden; container-type: size; background: var(--bg); color: var(--ink);
	}
	@media (min-width: 641px) { .stage { width: min(430px, 100%); height: min(880px, 100%); border-radius: 20px; } }
	.scene-dates { --bg: #B8401C; --ink: #fff; --soft: #fff; }
	.scene-band { --bg: #2F7579; --ink: #fff; --soft: #fff; }
	.scene-groups { --bg: var(--sleeve-bg-deep); }
	.scene-music { --bg: #F0C364; --ink: #3A2208; --soft: #3A2208; }
	.scene-song { --bg: #5E2418; --soft: #F7D9CB; }
	.scene-concerts { --bg: #3A1A3D; }
	.scene-day { --bg: #5E2E66; --ink: #fff; --soft: #F3E0F2; }
	.scene-comments { --bg: #1A4249; --soft: #CFE6E5; }
	.scene-album { --bg: var(--sleeve-ink); }
	.scene-end { --bg: var(--sleeve-text); --ink: var(--sleeve-bg); --soft: #5A4A55; }

	section { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 50px 0 92px; box-sizing: border-box; }
	header { position: relative; flex: none; padding: 0 24px; }
	h1, h2, p, ul { margin: 0; }
	ul { padding: 0; list-style: none; }
	h1, h2, .stat strong { font-size: min(calc(var(--s) * 1px), calc(var(--s) / 3.9 * 1cqw), calc(var(--s) / 6.6 * 1cqh)); font-weight: 800; line-height: 1.02; letter-spacing: -.04em; color: inherit; }
	h1 { padding-right: 24px; text-wrap: balance; overflow-wrap: break-word; }
	h1:focus { outline: none; }
	header p { margin-top: 10px; font-size: var(--text-lg); line-height: 1.4; color: var(--soft); text-wrap: pretty; }

	.art { flex: 1 1 0; min-height: 0; width: calc(100% - 48px); margin: 20px 24px 8px; }
	.art.low { margin-bottom: 0; }
	.scene-dates text { text-anchor: middle; font: 700 14px var(--font-sans); fill: #fff; }

	.logo { flex: none; height: auto; margin: 0 24px 20px; }
	.sink { position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; }
	.disc { --d: min(340px, 87cqw); position: absolute; left: calc(50% - var(--d) / 2); top: max(14px, calc(100% - var(--d) * .63)); width: var(--d); height: var(--d); }
	.scene-opening section { padding-bottom: 0; }
	.scene-opening .crate { flex: none; display: flex; flex-direction: column; align-items: center; gap: 24px; padding: 24px 24px 28px; background: #E25E36; border-top: 16px solid #F47A50; }
	.scene-opening .crate svg { width: 100%; max-height: 24cqh; fill: var(--sleeve-text); }
	.wide { width: 100%; height: 56px; border: 0; border-radius: 28px; background: var(--sleeve-bg-deep); color: var(--sleeve-text); font: 700 var(--text-lg)/1 var(--font-sans); cursor: pointer; }

	.legend { display: flex; flex-wrap: wrap; gap: 8px 18px; padding: 4px 24px 8px; font-size: .9375rem; font-weight: 600; }
	.legend li { display: flex; align-items: center; gap: 8px; }
	.legend i { width: 16px; height: 16px; border-radius: 3px; }

	.stat { display: flex; flex-direction: column; gap: 4px; }
	.stat strong { --s: 40; }
	.stat span { font-size: var(--text-base); line-height: 1.3; }
	.tall { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: space-evenly; padding: 12px 24px; }
	.tall strong { --s: 84; }
	.tall span { font-size: 1.25rem; }
	.shelf { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: -92px; padding: 28px 24px 124px; background: var(--sleeve-bg); border-top: 12px solid #5E3A62; color: var(--sleeve-text); }
	.shelf strong { --s: 54; }
	.sums { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 24px 24px 0; }
	.sums span { color: var(--soft); }

	.bands { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; margin-top: 20px; overflow-y: auto; }
	.band { flex: var(--share) 0 0; display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; padding: 12px 24px 16px; box-sizing: border-box; color: #fff; }
	.band > div { min-width: 0; }
	.band p { margin-top: 4px; font-size: 1.0625rem; line-height: 1.35; }
	.band button { flex: none; display: grid; place-items: center; width: 52px; height: 52px; border: 0; border-radius: 50%; background: var(--sleeve-text); color: var(--sleeve-bg-deep); cursor: pointer; }
	.band button :global(svg) { fill: currentColor; }
	.failed { padding: 8px 24px 0; }

	.caption { flex: none; padding: 0 24px 12px; text-align: center; font-size: 1.0625rem; color: var(--soft); }

	.venue { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; margin-top: 20px; }
	.lights { position: absolute; left: 0; top: 0; width: 100%; height: calc(100% + 92px); }
	.gigs { position: relative; z-index: 1; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; margin-top: 32px; padding: 0 24px 24px; }
	.gigs li:not(.more) { flex: 0 1 176px; min-height: 0; display: flex; flex-direction: column; overflow: hidden; border-radius: 14px; background: var(--sleeve-bg-deep); }
	.gigs li.plain { flex: none; }
	.gigs img { flex: 1 1 0; min-height: 0; width: 100%; object-fit: cover; }
	.gigs li > div { flex: none; padding: 8px 16px 10px; }
	.gigs h2 { --s: 19; line-height: 1.2; letter-spacing: -.03em; }
	.gigs p { font-size: .9375rem; line-height: 1.4; color: var(--soft); }
	@container (max-height: 700px) {
		.gigs.three li:not(.more) { flex: 0 1 84px; flex-direction: row; align-items: stretch; }
		.gigs.three img { flex: none; width: 34%; }
		header p { font-size: var(--text-base); }
		.band { padding-block: 8px 12px; }
		.gigs.three li > div { flex: 1; align-self: center; }
	}
	.more { font-size: var(--text-base); font-weight: 600; }
	.crowd { position: absolute; left: 0; bottom: 0; width: 100%; height: 130px; fill: #150C18; }
	.scene-concerts section::after { content: ''; position: absolute; inset: auto 0 0; height: 74px; background: #150C18; }

	.day-photo { flex: 0 1 200px; min-height: 60px; margin-top: 20px; overflow: hidden; background: #8A5A4E; }
	.day-photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
	.tally { flex: 1 0 auto; display: flex; flex-direction: column; justify-content: space-evenly; gap: 6px; padding: 16px 24px 8px; }
	.tally li { display: flex; align-items: center; gap: 12px; }
	.tally h2 { --s: 17; flex: 0 0 40%; font-weight: 700; line-height: 1.25; letter-spacing: -.01em; overflow-wrap: anywhere; }
	.tally li > div { flex: 1; min-width: 0; display: flex; gap: 4px; }
	.tally i { flex: 0 1 15px; aspect-ratio: 1; align-self: center; border-radius: 50%; background: #F0C364; }

	.highlight { position: absolute; left: 0; top: 50%; width: 100%; height: 210px; margin-top: -90px; object-fit: cover; animation: highlight 2.5s cubic-bezier(.3, 0, .3, 1) both; pointer-events: none; }

	.scene-end section { padding-bottom: 0; }
	.scene-end .crate { flex: none; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 28px 24px 100px; background: var(--sleeve-bg); border-top: 14px solid #4D2F51; color: var(--sleeve-text); }
	.scene-end .crate img { max-width: 100%; height: auto; }
	.scene-end .crate a { padding: 8px 12px; font-size: 1.25rem; font-weight: 700; color: inherit; text-underline-offset: 4px; }

	.progress { position: absolute; left: 20px; right: 58px; top: 22px; display: flex; gap: 4px; }
	.progress i { flex: 1; height: 3px; border-radius: 2px; background: var(--ink); opacity: .3; }
	.progress i.done { opacity: 1; }
	.quit { position: absolute; right: 6px; top: 2px; display: grid; place-items: center; width: 44px; height: 44px; color: var(--ink); }
	nav { position: absolute; left: 24px; right: 24px; bottom: 22px; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--sleeve-text); }
	nav img { height: auto; }
	.round { flex: none; display: grid; place-items: center; width: 48px; height: 48px; box-sizing: border-box; padding: 0; border: 2px solid currentColor; border-radius: 50%; background: none; color: inherit; cursor: pointer; }
	.share { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; height: 48px; border: 0; border-radius: 24px; background: var(--sleeve-action); color: var(--sleeve-action-text); font: 700 1.0625rem/1 var(--font-sans); cursor: pointer; }
	.stage :focus-visible:not(h1) { outline: 3px solid var(--sleeve-focus); outline-offset: 2px; }
	.scene-music .quit:focus-visible, .scene-end .quit:focus-visible { outline-color: var(--sleeve-bg); }

	.up { animation: up .6s cubic-bezier(.2, 0, 0, 1) backwards; }
	.pop { transform-box: fill-box; transform-origin: center; animation: pop .45s cubic-bezier(.2, 1.4, .4, 1) backwards; }
	.fall { animation: fall .5s cubic-bezier(.3, 0, .3, 1) .5s backwards; }
	.grow { transform-box: fill-box; transform-origin: bottom; animation: grow .6s cubic-bezier(.2, 0, 0, 1) backwards; }
	.scene-opening .grow { transform-origin: center; }
	@keyframes up { from { opacity: 0; transform: translateY(24px); } }
	@keyframes pop { from { opacity: 0; } }
	@keyframes fall { from { opacity: 0; transform: translateY(-320px); } }
	@keyframes grow { from { transform: scaleY(.02); } }
	@keyframes highlight { 0% { opacity: 0; transform: scale(1.08); } 16%, 80% { opacity: 1; transform: none; } 100% { opacity: 0; transform: scale(.7); } }
	@media (prefers-reduced-motion: reduce) { .up, .pop, .fall, .grow { animation: none; } .highlight { display: none; } }
</style>
