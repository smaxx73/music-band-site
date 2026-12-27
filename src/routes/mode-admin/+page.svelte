<script lang="ts">
	import type { ActionData, PageData } from './$types'
	import { enhance } from '$app/forms'
	import Icon from '$lib/components/Icon.svelte'

	let { data, form }: { data: PageData; form: ActionData } = $props()

	const active = $derived(!!data.user?.admin_until)
	const pending = $derived(form?.action === 'link' ? form : null)
	const recoveryCodes = $derived(form?.action === 'linked' ? form.recoveryCodes : null)

	/** Changer d'application, mode admin allumé. */
	let relinking = $state(false)
	let useRecovery = $state(false)
	let sending = $state(false)
	let copied = $state(false)

	const submit = () => {
		sending = true
		return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
			await update()
			sending = false
		}
	}

	async function copyCodes() {
		if (!recoveryCodes) return
		try {
			await navigator.clipboard.writeText(recoveryCodes.join('\n'))
			copied = true
		} catch {
			// Presse-papiers refusé : les codes restent à l'écran, à noter à la main.
		}
	}
</script>

<svelte:head>
	<title>Mode admin</title>
</svelte:head>

{#snippet passwordForm(label: string)}
	<form method="POST" action="?/start" use:enhance={submit} class="stack">
		<!-- Pour le gestionnaire de mots de passe : il sait alors de quel compte il s'agit. -->
		<input type="hidden" name="username" autocomplete="username" value={data.user?.nickname} />
		<label class="form-label">
			Mot de passe de ton compte
			<input class="form-input" type="password" name="password" required autocomplete="current-password" />
		</label>
		{#if form?.action === 'start' && form.error}<p class="message-error" role="alert">{form.error}</p>{/if}
		<div class="form-actions">
			<button type="submit" class="btn btn-primary" disabled={sending}>{label}</button>
			{#if relinking}
				<button type="button" class="btn btn-secondary" onclick={() => (relinking = false)}>Annuler</button>
			{/if}
		</div>
	</form>
{/snippet}

<main class="page page-narrow">
	<nav class="breadcrumb">
		<a href="/">Tableau de bord</a> /
		<span>Mode admin</span>
	</nav>
	<h1>Mode admin</h1>

	{#if recoveryCodes}
		<p class="message-success" role="status">Ton application est reliée, et le mode admin est activé.</p>
		<section class="section">
			<h2 class="section-title">Garde tes codes de secours</h2>
			<p>
				Si tu perds ton téléphone, un de ces codes remplace celui de l'application. Chacun sert une
				seule fois. Garde-les ailleurs que sur ce téléphone : <strong>ils ne s'afficheront plus</strong>.
			</p>
			<ul class="codes">
				{#each recoveryCodes as code (code)}<li><code>{code}</code></li>{/each}
			</ul>
			<div class="form-actions">
				<button type="button" class="btn btn-secondary" onclick={copyCodes}>{copied ? 'Copiés' : 'Copier les codes'}</button>
				<a class="btn btn-primary" href={data.destination}>C'est noté, continuer</a>
			</div>
		</section>
	{:else if pending}
		<section class="section">
			<h2 class="section-title">Relie ton application</h2>
			<ol class="steps">
				<li>
					Dans ton application d'authentification (Proton Authenticator, Aegis, 2FAS…), ajoute un compte
					et scanne ce QR code :
					<svg class="qr" viewBox="0 0 {pending.qr.size} {pending.qr.size}" role="img" aria-label="QR code à scanner avec ton application d'authentification" shape-rendering="crispEdges">
						<path d={pending.qr.path} />
					</svg>
					<a class="link-more" href={pending.uri}>Déjà sur ton téléphone ? Ouvrir l'application <Icon name="chevron-right" /></a>
					<details>
						<summary>Impossible de scanner ? Saisir la clé</summary>
						<code class="secret">{pending.secret.replace(/(.{4})(?=.)/g, '$1 ')}</code>
					</details>
				</li>
				<li>Entre le code à 6 chiffres qu'elle affiche.</li>
			</ol>
			<form method="POST" action="?/confirm" use:enhance={submit} class="stack">
				<input type="hidden" name="enrolment" value={pending.enrolment} />
				<label class="form-label">
					Code à 6 chiffres
					<input class="form-input code-input" name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="7" />
				</label>
				{#if pending.error}<p class="message-error" role="alert">{pending.error}</p>{/if}
				<button type="submit" class="btn btn-primary" disabled={sending}>Relier et activer</button>
			</form>
		</section>
	{:else if active}
		<section class="section">
			<p>Le mode admin est activé. Il s'éteint de lui-même, ou par « Quitter » dans le bandeau.</p>
			<div class="form-actions"><a class="btn btn-primary" href="/admin">Ouvrir l'administration</a></div>
		</section>
		<section class="section">
			<h2 class="section-title">Ton application</h2>
			<p>
				Il te reste {data.recoveryLeft} code{data.recoveryLeft > 1 ? 's' : ''} de secours. Relier une
				nouvelle application en donne dix autres, et l'ancienne cesse de fonctionner.
			</p>
			{#if relinking}
				{@render passwordForm('Continuer')}
			{:else}
				<button type="button" class="btn btn-secondary" onclick={() => (relinking = true)}>Relier une nouvelle application</button>
			{/if}
		</section>
	{:else if data.linked}
		<section class="section">
			<p>
				Tu utilises BandStash comme un simple membre. Le mode admin te rend tes droits d'administration
				pendant 30 minutes.
			</p>
			<form method="POST" action="?/activate&redirectTo={encodeURIComponent(data.destination)}" use:enhance={submit} class="stack">
				<!-- svelte-ignore a11y_autofocus -->
				{#if useRecovery}
					<label class="form-label">
						Code de secours
						<input class="form-input code-input" name="code" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCD-EFGH-JKMN" autofocus />
					</label>
				{:else}
					<label class="form-label">
						Code à 6 chiffres de ton application
						<input class="form-input code-input" name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="7" autofocus />
					</label>
				{/if}
				{#if form?.action === 'activate'}<p class="message-error" role="alert">{form.error}</p>{/if}
				<button type="submit" class="btn btn-primary" disabled={sending}>Passer en mode admin</button>
				<button type="button" class="btn-link" onclick={() => (useRecovery = !useRecovery)}>
					{useRecovery ? "Utiliser l'application" : 'Téléphone perdu ? Utiliser un code de secours'}
				</button>
			</form>
		</section>
	{:else}
		<section class="section">
			<h2 class="section-title">Première activation</h2>
			<p>
				Au quotidien, ton compte est celui d'un simple membre. Tes droits d'administration s'activent par
				un code à 6 chiffres, donné par une application d'authentification sur ton téléphone, et
				s'éteignent au bout de 30 minutes.
			</p>
			{@render passwordForm('Relier mon application')}
		</section>
	{/if}
</main>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
		margin-top: 1rem;
	}
	.form-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1rem; }
	.stack .form-actions { margin-top: 0; }
	.stack .form-label { width: 100%; max-width: 320px; }
	.code-input { letter-spacing: 0.1em; font-variant-numeric: tabular-nums; }

	.steps {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding-left: 1.25rem;
	}

	/* Noir sur blanc quoi qu'il arrive : c'est un appareil qui le lit. */
	.qr {
		display: block;
		width: 220px;
		max-width: 100%;
		margin: 0.75rem 0;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		background: #fff;
		fill: #000;
	}
	details { margin-top: 0.5rem; }
	summary { min-height: 34px; align-content: center; font-size: var(--text-sm); cursor: pointer; }

	.secret {
		display: block;
		margin: 0.5rem 0;
		padding: 0.75rem;
		border: 1px solid var(--color-border-light);
		border-radius: var(--radius-card);
		background: var(--color-bg-subtle);
		font-size: var(--text-base);
		overflow-wrap: anywhere;
		user-select: all;
	}

	.codes {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: 0.5rem;
		margin: 1rem 0;
		padding: 0.75rem;
		border-radius: var(--radius-card);
		background: var(--color-bg-subtle);
		list-style: none;
	}
	.codes code { font-size: var(--text-base); }
</style>
