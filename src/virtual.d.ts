// Fourni par le plugin `changelog-releases` de vite.config.ts.
declare module 'virtual:changelog-releases' {
	/** Versions publiées de CHANGELOG.md, la plus récente d'abord. */
	const releases: string[]
	export default releases
}
