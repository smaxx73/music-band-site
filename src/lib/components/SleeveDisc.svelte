<script lang="ts">
	// Le grand vinyle d'un bandeau, à droite et coupé par son bord. Celui d'un morceau prend sa
	// teinte (`tint`, une classe `.tint-n`) et son initiale ; sans teinte, l'orange de la marque et le
	// nom ou le logo du groupe.
	let { label = '', logo = null, tint = null }: { label?: string | null; logo?: string | null; tint?: string | null } = $props()

	// Un logo qui ne charge pas laisse l'étiquette à son nom.
	let failedLogo = $state<string | null>(null)
	const shownLogo = $derived(logo !== failedLogo ? logo : null)
</script>

<div class="disc {tint ?? 'brand'}" class:has-logo={shownLogo} aria-hidden="true">
	<span>{shownLogo ? '' : label}</span>
	{#if shownLogo}<img class="logo" src={shownLogo} alt="" onerror={() => (failedLogo = shownLogo)} />{/if}
</div>

<style>
	.disc {
		position: absolute; width: clamp(17rem, 42%, 32rem); aspect-ratio: 1; top: 50%; right: -4%;
		--tilt: 0deg; transform: translateY(-50%) rotate(var(--tilt)); border-radius: 50%; z-index: -2; container-type: size;
		--ring-1: var(--tint-light); --ring-2: var(--tint); --ring-3: var(--tint-deep);
		--ring-4: color-mix(in srgb, var(--tint-deep) 60%, var(--sleeve-bg)); --ring-5: color-mix(in srgb, var(--tint-deep) 25%, var(--sleeve-bg));
		--label-1: var(--tint-light); --label-2: var(--tint); --label-3: var(--tint-deep);
		background: repeating-radial-gradient(#fff1 0 1px, transparent 1px 4px),
			conic-gradient(#151315, #494142, #151315 27%, #191519 50%, #504042, #171316 78%, #151315);
		box-shadow: 0 0 0 4px #18141a, 0 0 0 14px var(--ring-1), 0 0 0 23px var(--ring-2),
			0 0 0 32px var(--ring-3), 0 0 0 42px var(--ring-4), 0 0 0 55px var(--ring-5);
	}
	.brand {
		--tilt: -18deg;
		--ring-1: #f4ba72; --ring-2: #d66445; --ring-3: #aa4351; --ring-4: #753450; --ring-5: #512742;
		--label-1: #ffcc87; --label-2: #fe8251; --label-3: #e35e36;
	}
	span {
		position: absolute; inset: 30%; display: grid; place-items: center; border-radius: 50%; overflow: hidden;
		background: linear-gradient(155deg, var(--label-1) 62%, var(--label-2) 62% 80%, var(--label-3) 80%);
		color: var(--sleeve-bg-deep); font-weight: 800; font-size: 20cqmin; line-height: 1;
	}
	.brand span {
		display: block; padding: 8% 5% 0; text-align: center;
		background: radial-gradient(circle,#231a24 4%,transparent 4.5%),linear-gradient(155deg,var(--label-1) 45%,var(--label-2) 45% 65%,var(--label-3) 65%);
		font: bold .7rem monospace; color: #452039; text-transform: uppercase; white-space: nowrap; text-overflow: ellipsis;
	}
	/* Le logo en rond, cerné par l'étiquette. Fond blanc, comme partout où un logo à fond
	   transparent s'affiche. Droit sur le disque incliné : un nom s'y lit. */
	.logo { position: absolute; inset: 33%; width: 34%; height: 34%; border-radius: 50%; background: #fff; object-fit: cover; transform: rotate(calc(-1 * var(--tilt))); }
	@media (max-width: 640px) {
		/* Assez rentré pour que l'initiale ou le logo se voient entiers. */
		.disc { width: 13rem; right: -3.6rem; top: 38%; }
		.brand { top: 26%; }
		.brand:not(.has-logo) { right: -5.8rem; }
		.brand span { font-size: 0; }
	}
</style>
