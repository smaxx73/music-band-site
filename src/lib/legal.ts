/**
 * Informations légales affichées par /mentions-legales et /confidentialite.
 *
 * Regroupées ici pour qu'un changement de bureau, d'adresse ou d'hébergeur se corrige
 * à un seul endroit. Les champs valant `TO_COMPLETE` sont exigés par la loi (LCEN
 * art. 1-1, RGPD art. 13) mais inconnus au moment de l'écriture : ils s'affichent tels
 * quels tant qu'ils ne sont pas renseignés, plutôt que d'inventer une valeur.
 */

export const TO_COMPLETE = '[à compléter]'

export const LEGAL = {
	siteName: 'BandStash',
	siteUrl: 'https://bandstash.app',
	// Domaine réservé aux liens d'écoute publics (`PUBLIC_SHARE_ORIGIN`, voir deploy.md) :
	// il ne sert que `/ecoute/*`, pas l'application.
	publicListenUrl: 'https://ecoute.bandstash.app',
	lastUpdated: '25 décembre 2026',

	publisher: {
		name: 'Rock and More',
		legalForm: 'Association loi 1901',
		website: 'https://rockandmore.org',
		// Ville seule, par choix. À revoir si le siège change, ou si BandStash devient payant.
		address: 'Guichen (35580)',
		rna: 'W352006491',
		siren: '988 190 054',
		email: 'contact@bandstash.app'
	},

	// Représentant légal de l'association, en principe son président ou sa présidente.
	publicationDirector: 'Maxime Nguyen',

	host: {
		name: 'IONOS SARL',
		address: '7 place de la Gare, BP 70109, 57201 Sarreguemines Cedex, France',
		phone: '09 70 80 89 11',
		website: 'https://www.ionos.fr',
		// L'espace client IONOS ne dit que « Europe », pas le pays. Ne pas écrire « Union
		// européenne » sans confirmation d'IONOS : un centre au Royaume-Uni n'en ferait pas partie.
		serverLocation: 'Europe'
	},

	// Journaux de Caddy : 30 jours par fichier, gardé 60 jours ensuite (vps-rockandmore/Caddyfile).
	accessLogRetentionDays: 90,

	// KEEP_DAYS de scripts/backup-prod.sh.
	backupRetentionDays: 30
} as const

/**
 * À mettre devant un lien vers le reste du site : son adresse complète depuis le domaine
 * d'écoute public, où un chemin relatif répond « Introuvable », rien ailleurs.
 */
export function siteOrigin(url: URL): string {
	return url.host === new URL(LEGAL.publicListenUrl).host ? LEGAL.siteUrl : ''
}
