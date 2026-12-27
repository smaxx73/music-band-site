/** Adresse du visiteur, pour limiter les essais. Vient de l'en-tête que pose Caddy (`ADDRESS_HEADER`). */
export function clientAddress(getClientAddress: () => string): string {
	try {
		return getClientAddress()
	} catch {
		// En-tête du proxy absent : requête faite sans passer par Caddy.
		return 'inconnue'
	}
}
