<script lang="ts">
	// Fond des bandeaux « Pochette » (fiche session, prochaine activité) : la photo sous son
	// voile, ou le vinyle du groupe. L'appelant porte `.sleeve-banner` (src/app.css).
	let { photoUrl, veil, groupName }: { photoUrl: string | null; veil: number; groupName: string | null } = $props()
</script>

{#if photoUrl}
	<img src={photoUrl} alt="" />
{:else}
	<div class="disc" aria-hidden="true"><span>{groupName}</span></div>
{/if}
<div class="shade" class:photo={photoUrl} style:--veil={veil / 100}></div>

<style>
	img, .shade { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -2; }
	.shade { z-index: -1; background: linear-gradient(90deg, var(--sleeve-bg) 25%, color-mix(in srgb, var(--sleeve-bg) 87%, transparent) 50%, transparent 79%); }
	.shade.photo { background: linear-gradient(100deg, rgb(20 16 15 / var(--veil)), rgb(20 16 15 / calc(var(--veil) * .55))); }
	.disc {
		position: absolute; width: clamp(17rem, 42%, 32rem); aspect-ratio: 1; top: 50%; right: -4%;
		transform: translateY(-50%) rotate(-18deg); border-radius: 50%; z-index: -2;
		background: repeating-radial-gradient(#fff1 0 1px, transparent 1px 4px),
			conic-gradient(#151315, #494142, #151315 27%, #191519 50%, #504042, #171316 78%, #151315);
		box-shadow: 0 0 0 4px #18141a, 0 0 0 14px #f4ba72, 0 0 0 23px #d66445,
			0 0 0 32px #aa4351, 0 0 0 42px #753450, 0 0 0 55px #512742;
	}
	.disc span {
		position: absolute; inset: 30%; border-radius: 50%; padding: 8% 5% 0; text-align: center;
		background: radial-gradient(circle,#231a24 4%,transparent 4.5%),linear-gradient(155deg,#ffcc87 45%,#fe8251 45% 65%,#e35e36 65%);
		font: bold .7rem monospace; color: #452039; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
	}
	@media (max-width: 640px) {
		.disc { width: 13rem; right: -5.8rem; top: 26%; }
		.disc span { font-size: 0; }
		.shade:not(.photo) { background: linear-gradient(0deg, var(--sleeve-bg) 5%, transparent 80%), linear-gradient(90deg, var(--sleeve-bg) 20%, color-mix(in srgb, var(--sleeve-bg) 74%, transparent) 58%, transparent); }
	}
</style>
