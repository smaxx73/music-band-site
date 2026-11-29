import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig, type Plugin } from 'vite'
import { parseChangelog } from './src/lib/changelog-parse'

const CHANGELOG_PATH = fileURLToPath(new URL('./CHANGELOG.md', import.meta.url))
const RELEASES_ID = 'virtual:changelog-releases'

// Le bandeau « Du nouveau » est sur toutes les pages, mais n'a besoin que des numéros de
// version publiés. Importer CHANGELOG.md pour lui mettait tout le journal (≈ 37 kB) dans
// le code chargé partout ; le texte, lui, ne sert qu'à /nouveautes.
function changelogReleases(): Plugin {
	return {
		name: 'changelog-releases',
		resolveId: (id) => (id === RELEASES_ID ? `\0${RELEASES_ID}` : undefined),
		load(id) {
			if (id !== `\0${RELEASES_ID}`) return
			this.addWatchFile(CHANGELOG_PATH)
			const versions = parseChangelog(readFileSync(CHANGELOG_PATH, 'utf8')).map((entry) => entry.version)
			return `export default ${JSON.stringify(versions)}`
		}
	}
}

export default defineConfig({
	plugins: [changelogReleases(), sveltekit()]
})
