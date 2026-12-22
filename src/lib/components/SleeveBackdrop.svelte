<script lang="ts">
	import type { SessionType } from '$lib/types'

	// Fond des bandeaux « Pochette » (fiche session, prochaine activité) : la photo sous son
	// voile, ou le vinyle du groupe. L'appelant porte `.sleeve-banner` (src/app.css).
	// Le vinyle prend la couleur du type de la session ; sans type (groupe, écoute publique),
	// il garde l'orange de la marque. Le fond nuit, lui, reste commun.
	let { photoUrl, veil, groupName, groupLogo = null, type = 'repetition' }: {
		photoUrl: string | null; veil: number; groupName: string | null; type?: SessionType
		/** Sur l'étiquette du vinyle, à la place du nom : le surtitre le dit déjà. */
		groupLogo?: string | null
	} = $props()

	// Un logo qui ne charge pas laisse l'étiquette à son nom.
	let failedLogo = $state<string | null>(null)
	const logo = $derived(groupLogo !== failedLogo ? groupLogo : null)
</script>

{#if photoUrl}
	<img src={photoUrl} alt="" />
{:else}
	<div class="disc {type}" class:has-logo={logo} aria-hidden="true">
		<span>{logo ? '' : groupName}</span>
		{#if logo}<img class="logo" src={logo} alt="" onerror={() => (failedLogo = logo)} />{/if}
	</div>
{/if}
<div class="shade" class:photo={photoUrl} style:--veil={veil / 100}></div>

<style>
	img, .shade { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -2; }
	.shade { z-index: -1; background: linear-gradient(90deg, var(--sleeve-bg) 25%, color-mix(in srgb, var(--sleeve-bg) 87%, transparent) 50%, transparent 79%); }
	.shade.photo { background: linear-gradient(100deg, rgb(20 16 15 / var(--veil)), rgb(20 16 15 / calc(var(--veil) * .55))); }
	.disc {
		position: absolute; width: clamp(17rem, 42%, 32rem); aspect-ratio: 1; top: 50%; right: -4%;
		--tilt: -18deg; transform: translateY(-50%) rotate(var(--tilt)); border-radius: 50%; z-index: -2;
		background: repeating-radial-gradient(#fff1 0 1px, transparent 1px 4px),
			conic-gradient(#151315, #494142, #151315 27%, #191519 50%, #504042, #171316 78%, #151315);
		box-shadow: 0 0 0 4px #18141a, 0 0 0 14px var(--ring-1), 0 0 0 23px var(--ring-2),
			0 0 0 32px var(--ring-3), 0 0 0 42px var(--ring-4), 0 0 0 55px var(--ring-5);
	}
	/* Les anneaux vont du clair au fond nuit ; l'étiquette, du clair à la couleur du type. */
	.repetition {
		--ring-1: #f4ba72; --ring-2: #d66445; --ring-3: #aa4351; --ring-4: #753450; --ring-5: #512742;
		--label-1: #ffcc87; --label-2: #fe8251; --label-3: #e35e36;
	}
	.concert {
		--ring-1: #f6e3a6; --ring-2: #dcae4a; --ring-3: #a87828; --ring-4: #74512f; --ring-5: #513840;
		--label-1: #fbecb8; --label-2: #e5bb58; --label-3: #b5832a;
	}
	.studio {
		--ring-1: #f0bfd0; --ring-2: #c283bd; --ring-3: #935695; --ring-4: #6c3f78; --ring-5: #4e2d5b;
		--label-1: #f8cfd9; --label-2: #cb8cc6; --label-3: #9a5a9f;
	}
	.autre {
		--ring-1: #ddcfb6; --ring-2: #ab9e8b; --ring-3: #7f7368; --ring-4: #5f5157; --ring-5: #483b4a;
		--label-1: #ece0ca; --label-2: #c0b29b; --label-3: #8f877a;
	}
	.disc span {
		position: absolute; inset: 30%; border-radius: 50%; padding: 8% 5% 0; text-align: center;
		background: radial-gradient(circle,#231a24 4%,transparent 4.5%),linear-gradient(155deg,var(--label-1) 45%,var(--label-2) 45% 65%,var(--label-3) 65%);
		font: bold .7rem monospace; color: #452039; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
	}
	/* Le logo en rond, cerné par l'étiquette : la couleur du type reste visible autour. Fond
	   blanc, comme partout où un logo à fond transparent s'affiche. Droit sur le disque incliné :
	   un nom s'y lit, un paysage garde son horizon. */
	.disc .logo { inset: 33%; width: 34%; height: 34%; border-radius: 50%; background: #fff; z-index: auto; transform: rotate(calc(-1 * var(--tilt))); }
	@media (max-width: 640px) {
		.disc { width: 13rem; right: -5.8rem; top: 26%; }
		.disc span { font-size: 0; }
		/* Assez rentré pour que le logo se voie entier. */
		.disc.has-logo { right: -3.6rem; }
		.shade:not(.photo) { background: linear-gradient(0deg, var(--sleeve-bg) 5%, transparent 80%), linear-gradient(90deg, var(--sleeve-bg) 20%, color-mix(in srgb, var(--sleeve-bg) 74%, transparent) 58%, transparent); }
	}
</style>
