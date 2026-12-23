<!-- Option de marque RE·CORD, écartée au profit de BANDSTASH et gardée en réserve : ce
     composant n'est affiché nulle part, comme static/brand/record*.svg et vinyle.svg.
     Les deux suffixes occupent les faces voisines d’un cube. Après un tour
     de présentation, la marque reste sur RE·CORD. -->
<div class="logo" role="img" aria-label="RE·CORD">
	<svg class="prefix" viewBox="0 0 132 80" aria-hidden="true">
		<path transform="translate(0)" d="M0 0H35Q66 0 66 27Q66 45 50 51L70 80H45L29 55H21V80H0ZM21 18V38H34Q45 38 45 28T34 18Z"/>
		<path transform="translate(74)" d="M0 0H58V18H21V31H54V48H21V62H58V80H0Z"/>
	</svg>
	<svg class="cord" viewBox="138 0 356 80" aria-hidden="true">
		<circle cx="153" cy="40" r="12" fill="#E25E36"/>
		<path transform="translate(176)" d="M76 14L62 28C49 11 22 17 22 40S49 69 62 52L76 66C52 96 0 82 0 40S52 -16 76 14Z"/>
		<g class="disc">
			<defs>
				<linearGradient id="recordLabel" x2="1" y2="1">
					<stop stop-color="#F07947"/>
					<stop offset="1" stop-color="#C94A24"/>
				</linearGradient>
			</defs>
			<circle cx="299" cy="40" r="42" fill="#1B1A19"/>
			<circle cx="299" cy="40" r="24" fill="none" stroke="#2E2D2A" stroke-width="1"/>
			<circle cx="299" cy="40" r="27" fill="none" stroke="#2E2D2A" stroke-width="1"/>
			<circle cx="299" cy="40" r="30" fill="none" stroke="#2E2D2A" stroke-width="1"/>
			<circle cx="299" cy="40" r="33" fill="none" stroke="#2E2D2A" stroke-width="1"/>
			<circle cx="299" cy="40" r="36" fill="none" stroke="#2E2D2A" stroke-width="1"/>
			<circle cx="299" cy="40" r="39" fill="none" stroke="#2E2D2A" stroke-width="1"/>
			<circle cx="299" cy="40" r="21.84" fill="url(#recordLabel)"/>
			<circle cx="299" cy="40" r="4" fill="#FAFAF7"/>
			<g class="reflections" transform="translate(299 40)" fill="#fff">
				<path opacity=".2" d="M-21 -35A41 41 0 0 1 -7 -40L-4 -22A22.4 22.4 0 0 0 -11.5 -19Z"/>
				<path opacity=".11" d="M21 35A41 41 0 0 1 7 40L4 22A22.4 22.4 0 0 0 11.5 19Z"/>
				<path d="M-17 0 A17 17 0 0 1 -6 -15.9" fill="none" stroke="#fff4dd" stroke-width="1.8" stroke-linecap="round"/>
				<circle cx="13" cy="8" r="1.7"/>
			</g>
		</g>
		<path transform="translate(346)" d="M0 0H35Q66 0 66 27Q66 45 50 51L70 80H45L29 55H21V80H0ZM21 18V38H34Q45 38 45 28T34 18Z"/>
		<path transform="translate(420)" d="M0 0H32C88 0 88 80 32 80H0ZM21 19V61H31C59 61 59 19 31 19Z"/>
	</svg>
	<svg class="play" viewBox="138 0 356 80" aria-hidden="true">
		<circle cx="153" cy="23" r="12" fill="#E25E36"/>
		<circle cx="153" cy="57" r="12" fill="#E25E36"/>
		<path transform="translate(176)" d="M0 0H35C78 0 78 57 35 57H21V80H0ZM21 18V39H34C49 39 49 18 34 18Z"/>
		<path transform="translate(260)" d="M0 0H21V61H56V80H0Z"/>
		<path transform="translate(333)" d="M0 80L30 0H52L82 80H60L55 65H26L21 80Z"/>
		<path fill="#E25E36" d="M365 24L387 38L365 52Z"/>
		<path transform="translate(412)" d="M0 0H24L40 29L56 0H80L50 49V80H29V49Z"/>
	</svg>
</div>

<style>
	.logo {
		position: relative;
		width: min(100%, 28rem);
		aspect-ratio: 494 / 80;
		margin: 1.25rem 0 1.75rem;
		container-type: inline-size;
	}

	svg {
		position: absolute;
		right: 0;
		height: 100%;
		overflow: visible;
		fill: var(--color-ink);
		fill-rule: evenodd;
	}

	.prefix { left: 0; right: auto; }
	.play, .reflections { opacity: 0; }

	@media (prefers-reduced-motion: no-preference) {
		@supports (width: 1cqw) {
			.cord, .play {
				transform-origin: center center -9.45cqw;
				animation: cord 6s cubic-bezier(.65, 0, .35, 1);
			}
			.play { animation-name: play; }
			.reflections { animation: highlights 6s; }
			.disc {
				transform-box: fill-box;
				transform-origin: center;
				animation: spin 2s linear 3;
			}
		}
	}

	@keyframes highlights {
		0%, 96% { opacity: 1; }
		100% { opacity: 0; }
	}

	@keyframes spin {
		to { transform: rotate(360deg); }
	}

	@keyframes cord {
		0%, 24% { transform: rotateX(0); opacity: 1; }
		42% { transform: rotateX(90deg); opacity: 1; }
		42.01% { transform: rotateX(90deg); opacity: 0; }
		73.99% { transform: rotateX(-90deg); opacity: 0; }
		74% { transform: rotateX(-90deg); opacity: 1; }
		92%, 100% { transform: rotateX(0); opacity: 1; }
	}

	@keyframes play {
		0%, 24% { transform: rotateX(-90deg); opacity: 1; }
		42%, 74% { transform: rotateX(0); opacity: 1; }
		92%, 100% { transform: rotateX(90deg); opacity: 1; }
	}
</style>
