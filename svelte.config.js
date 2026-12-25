import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
		// Écritures dépréciées par Svelte mais toujours prises en charge : leurs quelque 250
		// avertissements cacheraient les vrais. À retirer une fois le code migré.
		warningFilter: (warning) =>
			!['class_directive_deprecated', 'const_tag_deprecated', 'action_deprecated'].includes(warning.code)
	},
	kit: {
		adapter: adapter(),
		// Un onglet reste ouvert des jours (téléphone en répétition) : il interroge
		// `_app/version.json` pour savoir qu'un déploiement l'a rendu obsolète, et le
		// layout propose alors d'actualiser. Le nom de version est l'horodatage du build.
		version: {
			pollInterval: 5 * 60 * 1000
		},
		// Ce que le navigateur a le droit de charger. Une source nouvelle (script, image, vidéo
		// d'un autre site) s'ajoute ici, sinon elle est bloquée.
		csp: {
			mode: 'auto',
			directives: {
				'default-src': ['self'],
				// L'API du lecteur YouTube, chargée quand on lance une vidéo.
				// L'empreinte est celle de `this.__e=event`, que Svelte pose sur les images rendues par
				// le serveur pour rattraper un échec survenu avant l'hydratation (repli sur le disque,
				// les initiales) : seul ce gestionnaire en ligne est permis.
				'script-src': ['self', 'https://www.youtube.com', 'unsafe-hashes', 'sha256-7dQwUgLau1NFCCGjfn9FsYptB6ZtWxJin6VohGIu20I='],
				// Svelte écrit des styles dans les attributs (transitions, hauteurs des ondes).
				'style-src': ['self', 'unsafe-inline'],
				// Vignettes de YouTube, pochettes des résultats Deezer, aperçus d'images choisies.
				'img-src': ['self', 'data:', 'blob:', 'https://i.ytimg.com', 'https://*.dzcdn.net'],
				'media-src': ['self', 'blob:'],
				'connect-src': ['self', 'blob:'],
				'font-src': ['self', 'data:'],
				'frame-src': ['https://www.youtube-nocookie.com', 'https://www.youtube.com'],
				'object-src': ['none'],
				'base-uri': ['self'],
				'form-action': ['self'],
				'frame-ancestors': ['none']
			}
		},
		env: {
			publicPrefix: 'PUBLIC_'
		}
	}
};

export default config;
