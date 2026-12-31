<!--
	Pistes séparées d'une prise : demander la séparation, puis couper une piste, l'écouter seule ou
	la baisser. L'écoute suit le lecteur de la page (src/lib/stem-mixer.svelte.ts).
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte'
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte'
	import Icon from '$lib/components/Icon.svelte'
	import { StemMixer } from '$lib/stem-mixer.svelte'
	import { absentLabel, stemLabel, STEMS, type Stem, type StemsState } from '$lib/stems'

	let { recordingId, media, onchanged, onready }: {
		recordingId: number
		/** Le lecteur partagé, quand il porte cette prise. */
		media: HTMLMediaElement | null
		/** On n'entend plus la prise telle quelle : le panneau replié doit le dire. */
		onchanged?: (changed: boolean) => void
		/** Une séparation demandée d'ici vient d'aboutir, ou ses pistes de partir. */
		onready?: () => void
	} = $props()

	const base = $derived(`/api/recordings/${recordingId}/stems`)
	let server = $state.raw<StemsState | null>(null)
	let error = $state<string | null>(null)
	let busy = $state(false)
	let confirmDelete = $state(false)
	const working = $derived(server?.state === 'queued' || server?.state === 'running')
	const percent = $derived(Math.round((server?.progress ?? 0) * 100))

	async function call(method: 'GET' | 'POST' | 'DELETE') {
		const response = await fetch(base, { method }).catch(() => null)
		const data = await response?.json().catch(() => null)
		if (response?.ok) { error = null; return data }
		error = typeof data?.error === 'string' ? data.error : 'Le serveur ne répond pas.'
		return null
	}
	async function load() {
		const state = await call('GET') as StemsState | null
		if (!state) return
		const finished = working && state.state === 'done'
		server = state
		if (finished) onready?.()
	}
	onMount(load)

	// Quelques minutes de calcul : suivi tant que l'onglet est visible.
	$effect(() => {
		if (!working) return
		const timer = setInterval(() => { if (!document.hidden) void load() }, 2000)
		return () => clearInterval(timer)
	})

	async function separate() {
		busy = true
		const state = await call('POST') as StemsState | null
		if (state) server = state
		busy = false
	}
	async function drop() {
		busy = true
		if (await call('DELETE')) { await load(); onready?.() }
		busy = false
		confirmDelete = false
	}

	// --- Écoute ---

	const bytes = $derived(server?.state === 'done' ? server.bytes : 0)
	const version = $derived(server?.version ?? 0)
	const absent = $derived(server?.absent ?? [])
	const present = $derived(STEMS.filter((stem) => !absent.includes(stem)))
	let mixer = $state.raw<StemMixer | null>(null)
	$effect(() => {
		if (!bytes) return
		const [path, v, missing] = [base, version, absent]
		const created = new StemMixer((stem) => `${path}/${stem}?v=${v}`, bytes, missing)
		mixer = created
		return () => { created.destroy(); mixer = null }
	})
	$effect(() => {
		const [follower, player] = [mixer, media]
		// Les réglages changent sans qu'il faille se raccrocher au lecteur.
		if (follower && player) return untrack(() => follower.attach(player))
	})

	const gains = $derived(mixer?.gains ?? null)
	const changed = $derived(!!mixer && !mixer.untouched)
	$effect(() => {
		onchanged?.(changed)
		return () => onchanged?.(false)
	})

	const percentOf = (stem: Stem) => Math.round((mixer?.mix[stem].level ?? 1) * 100)
</script>

<section class="take-stems" aria-label="Pistes séparées de la prise">
	<header>
		<h2>Pistes {#if bytes}<span>· séparées automatiquement, un peu d’une piste reste parfois dans une autre</span>{/if}</h2>
		{#if mixer?.waiting}<span class="loading" role="status"><span class="spinner"></span> Chargement</span>{/if}
		{#if changed}<button class="btn btn-secondary btn-sm" onclick={() => mixer?.reset()}>Tout remettre</button>{/if}
	</header>

	{#if error}<p class="message-error">{error}</p>{/if}
	{#if mixer?.failed}<p class="message-error">Une piste n’a pas pu être chargée : tu entends la prise entière. Change un réglage pour réessayer.</p>{/if}

	{#if !server}
		{#if !error}<p class="loading" role="status"><span class="spinner"></span> Chargement</p>{/if}
	{:else if mixer && gains}
		{#if absent.length}<p class="absent">{absentLabel(absent)}{#if present.length === 1}{' '}Il ne reste qu’une piste : rien à séparer.{/if}</p>{/if}
		{#if present.length > 1}<ul>
			{#each present as stem (stem)}
				{@const setting = mixer.mix[stem]}
				{@const label = stemLabel(stem, absent)}
				<li class:silent={gains[stem] === 0}>
					<span class="name">{label}</span>
					<input type="range" min="0" max="1.5" step="0.05" value={setting.level} aria-label="Volume : {label}"
						aria-valuetext="{percentOf(stem)} %" oninput={(e) => mixer?.set(stem, { level: Number(e.currentTarget.value) })} />
					<span class="level">{percentOf(stem)} %</span>
					<span class="choices">
						<button aria-pressed={setting.muted} onclick={() => mixer?.set(stem, { muted: !setting.muted })}>Couper</button>
						<button aria-pressed={setting.solo} onclick={() => mixer?.set(stem, { solo: !setting.solo })}>Seule</button>
						<a href="{base}/{stem}?download" class="download" title="Télécharger" aria-label="Télécharger la piste {label.toLowerCase()}"><Icon name="download" size="0.9rem" /></a>
					</span>
				</li>
			{/each}
		</ul>{/if}
		<p class="foot">
			{#if changed && !media}Lance cette prise pour l’entendre ainsi.{:else if present.length > 1}Ces réglages ne changent que ton écoute.{/if}
			<button class="btn-link btn-link-muted" disabled={busy} onclick={() => (confirmDelete = true)}>Effacer pour tout le groupe</button>
		</p>
	{:else if working}
		<div class="progress">
			<p role="status">
				{#if server.state === 'queued'}En attente d’une autre séparation{:else}Séparation en cours, {percent} %{/if}
				{#if server.requested_by}<span>· demandée par {server.requested_by}</span>{/if}
			</p>
			<progress max="100" value={server.state === 'queued' ? 0 : percent} aria-label="Séparation"></progress>
			<p class="hint">Quelques minutes. Tu peux quitter la page, elle continue.</p>
			<button class="btn btn-secondary btn-sm" disabled={busy} onclick={drop}>Arrêter</button>
		</div>
	{:else}
		<div class="intro">
			{#if server.state === 'failed' && server.error}<p class="message-error">{server.error}</p>{/if}
			<p>Sépare la voix, la batterie, la basse et le reste du groupe, pour en couper une et jouer sa partie, ou l’écouter seule. Un instrument qui ne joue pas n’aura pas de piste.</p>
			<p class="hint">Quelques minutes de calcul, une seule fois pour tout le groupe. L’analyse de la prise en devient aussi un peu plus juste.</p>
			<button class="btn btn-primary" disabled={busy} onclick={separate}>Séparer les pistes</button>
		</div>
	{/if}
</section>

<ConfirmDialog
	open={confirmDelete}
	level="warning"
	title="Effacer les pistes séparées ?"
	message="Elles ne seront plus là pour personne dans le groupe. La prise reste, et on peut la séparer de nouveau."
	confirmLabel="Effacer les pistes"
	{busy}
	onConfirm={drop}
	onCancel={() => (confirmDelete = false)}
/>

<style>
	.take-stems {
		min-width: 0;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-md);
		background: var(--color-bg-subtle);
		container-type: inline-size;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: 0.4rem 0.6rem;
		border-bottom: 1px solid var(--color-border-light);
		font-size: var(--text-xs);
	}
	h2 { margin: 0; font-size: var(--text-xs); font-weight: 600; color: var(--color-text-secondary); }
	h2 span { font-weight: 400; }
	header .btn { margin-left: auto; }
	header .loading { margin: 0; }
	.message-error, p.loading { margin: var(--space-2) var(--space-3); }

	ul { margin: 0; padding: var(--space-1) var(--space-3); list-style: none; }
	li {
		display: grid;
		grid-template-columns: 9.5rem minmax(0, 1fr) 3rem auto;
		align-items: center;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-2) 0;
		font-size: var(--text-sm);
	}
	li + li { border-top: 1px solid var(--color-border-light); }
	.name { font-weight: 600; }
	.silent .name { color: var(--color-text-muted); font-weight: 400; }
	li input { width: 100%; margin: 0; accent-color: var(--color-accent); }
	.silent input { opacity: 0.45; }
	.level { font-size: var(--text-xs); color: var(--color-text-secondary); font-variant-numeric: tabular-nums; text-align: right; }
	.choices { display: flex; align-items: center; gap: 0.35rem; }
	.choices button {
		padding: 0.25rem 0.7rem;
		border: 1px solid var(--color-border-input);
		border-radius: var(--radius-pill);
		background: var(--color-bg);
		font: inherit;
		font-size: var(--text-xs);
		color: var(--color-text);
		cursor: pointer;
	}
	.choices button:hover { background: var(--color-bg-muted); }
	.choices button[aria-pressed='true'] { border-color: var(--color-primary); background: var(--color-primary); color: #fff; }
	.download { display: inline-flex; padding: 0.4rem; color: var(--color-text-secondary); }

	.absent { margin: 0; padding: var(--space-2) var(--space-3) 0; font-size: var(--text-xs); color: var(--color-text-secondary); }
	.foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-2); margin: 0; padding: 0 var(--space-3) var(--space-2); font-size: var(--text-xs); color: var(--color-text-secondary); }
	.intro, .progress { display: grid; justify-items: start; gap: var(--space-2); padding: var(--space-3); font-size: var(--text-sm); }
	.intro p, .progress p { margin: 0; color: var(--color-text-secondary); }
	.progress p:first-child { color: var(--color-text); }
	.progress progress { width: 100%; accent-color: var(--color-accent); }
	.hint { font-size: var(--text-xs); }

	/* Colonne étroite : le curseur passe sous le nom et ses boutons. */
	@container (max-width: 560px) {
		li { grid-template-columns: minmax(0, 1fr) auto 3rem; }
		.choices { grid-row: 1; grid-column: 2 / -1; }
		li input { grid-column: 1 / 3; }
		.choices button { min-height: 2.125rem; }
	}
</style>
