<!-- Logo de l'accueil, celui de static/brand/bandstash.svg en groupes animables : le bac se
     pose, le vinyle y tombe, l'onde se dresse, le nom sort de part et d'autre. Une seule
     fois. Sans animation, le dessin est déjà le logo fini. -->
<svg class="logo" viewBox="0 -3 772 86" role="img" aria-label="BandStash">
	<defs>
		<!-- Le nom reste caché tant qu'il n'a pas dépassé le bac ; le disque, sous son bord. -->
		<clipPath id="logo-left"><rect x="-10" y="-20" width="322" height="120" /></clipPath>
		<clipPath id="logo-right"><rect x="413" y="-20" width="380" height="120" /></clipPath>
		<clipPath id="logo-rim"><rect x="-60" y="-300" width="210" height="332" /></clipPath>
	</defs>
	<g clip-path="url(#logo-left)">
		<g class="band">
			<g transform="translate(0)"><path d="M0 0H38C55 0 64 8 64 21Q64 33 53 38Q68 42 68 57C68 72 56 80 38 80H0ZM21 17V32H35C46 32 46 17 35 17ZM21 47V63H37C50 63 50 47 37 47Z"/></g>
			<g transform="translate(69)"><path d="M0 80L30 0H52L82 80H60L55 65H26L21 80ZM32 48H49L40.5 23Z"/></g>
			<g transform="translate(155)"><path d="M0 80V0H19L51 43V0H72V80H54L21 36V80Z"/></g>
			<g transform="translate(234)"><path d="M0 0H32C88 0 88 80 32 80H0ZM21 19V61H31C59 61 59 19 31 19Z"/></g>
		</g>
	</g>
	<g clip-path="url(#logo-right)">
		<g class="stash">
			<g transform="translate(417)"><path d="M0 68L11 53C19 60 28 64 38 64C44 64 47 62 47 58C47 54 43 53 31 50C14 46 3 41 3 25C3 9 16 -1.5 34 -1.5Q53 -1.5 67 9L56 25Q45 17 33 17C27 17 24 19 24 22C24 26 28 27 41 30C60 35 68 41 68 55C68 72 55 81.5 36 81.5Q14 81.5 0 68Z"/></g>
			<g transform="translate(488)"><path d="M0 0H69V19H45V80H24V19H0Z"/></g>
			<g transform="translate(544)"><path d="M0 80L30 0H52L82 80H60L55 65H26L21 80ZM32 48H49L40.5 23Z"/></g>
			<g transform="translate(626)"><path d="M0 68L11 53C19 60 28 64 38 64C44 64 47 62 47 58C47 54 43 53 31 50C14 46 3 41 3 25C3 9 16 -1.5 34 -1.5Q53 -1.5 67 9L56 25Q45 17 33 17C27 17 24 19 24 22C24 26 28 27 41 30C60 35 68 41 68 55C68 72 55 81.5 36 81.5Q14 81.5 0 68Z"/></g>
			<g transform="translate(701)"><path d="M0 0H21V30H50V0H71V80H50V49H21V80H0Z"/></g>
		</g>
	</g>
	<g transform="translate(319)">
		<g class="crate">
			<g class="settle">
				<g clip-path="url(#logo-rim)">
					<g class="disc">
						<circle cx="44" cy="35.33" r="37.15" fill="#1B1A19"/>
						<circle cx="44" cy="36" r="21" fill="none" stroke="#373531" stroke-width="1"/>
						<circle cx="44" cy="36" r="25" fill="none" stroke="#373531" stroke-width="1"/>
						<circle cx="44" cy="36" r="29" fill="none" stroke="#373531" stroke-width="1"/>
						<circle cx="44" cy="36" r="33" fill="none" stroke="#373531" stroke-width="1"/>
						<circle cx="44" cy="36" r="18" fill="#E25E36"/>
						<circle cx="44" cy="36" r="6" fill="#1B1A19"/>
					</g>
				</g>
				<path fill="#E25E36" d="M0 37H88L84 73Q83 80 76 80H12Q5 80 4 73Z"/>
				<rect class="bar" style="--i: 0" x="14" y="53.0" width="6" height="10" rx="3" fill="#FAFAF7"/>
				<rect class="bar" style="--i: 1" x="23" y="47.5" width="6" height="21" rx="3" fill="#FAFAF7"/>
				<rect class="bar" style="--i: 2" x="32" y="51.0" width="6" height="14" rx="3" fill="#FAFAF7"/>
				<rect class="bar" style="--i: 3" x="41" y="43.0" width="6" height="30" rx="3" fill="#FAFAF7"/>
				<rect class="bar" style="--i: 4" x="50" y="48.5" width="6" height="19" rx="3" fill="#FAFAF7"/>
				<rect class="bar" style="--i: 5" x="59" y="46.0" width="6" height="24" rx="3" fill="#FAFAF7"/>
				<rect class="bar" style="--i: 6" x="68" y="53.0" width="6" height="10" rx="3" fill="#FAFAF7"/>
			</g>
		</g>
	</g>
</svg>

<style>
	.logo {
		display: block;
		width: min(100%, 28rem);
		height: auto;
		margin: 1.25rem 0 1.75rem;
		overflow: visible;
		fill: var(--color-ink);
		fill-rule: evenodd;
	}

	.crate, .bar { transform-box: fill-box; }
	.crate { transform-origin: 50% 100%; }
	.bar { transform-origin: center; }

	/* `backwards` : l'état de départ tient pendant le délai, l'état final est le dessin. */
	@media (prefers-reduced-motion: no-preference) {
		.crate { animation: crate 0.4s cubic-bezier(0.34, 1.4, 0.64, 1) 0.2s backwards; }
		.disc { animation: disc 0.45s cubic-bezier(0.5, 0, 0.9, 0.6) 0.55s backwards; }
		.settle { animation: settle 0.35s ease-out 1s; }
		.bar { animation: bar 0.4s cubic-bezier(0.34, 1.4, 0.64, 1) calc(1.02s + var(--i) * 0.04s) backwards; }
		.band, .stash { animation: name 0.7s cubic-bezier(0.16, 1, 0.3, 1) 1.1s backwards; }
		.band { --from: 325px; }
		.stash { --from: -370px; }
	}

	@keyframes crate {
		from { transform: scale(0.2); opacity: 0; }
	}

	@keyframes disc {
		from { transform: translateY(-160px); opacity: 0; }
		40% { opacity: 1; }
	}

	@keyframes settle {
		20% { transform: translateY(7px); }
	}

	@keyframes bar {
		from { transform: scaleY(0); }
	}

	@keyframes name {
		from { transform: translateX(var(--from)); }
	}
</style>
