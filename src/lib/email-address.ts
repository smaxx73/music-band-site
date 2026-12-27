/**
 * Une adresse e-mail saisie, sans ses espaces de bord, ou `null` si elle n'en a pas la forme.
 * Volontairement large, la vraie vérification étant le lien envoyé. Les caractères qui séparent
 * ou nomment des destinataires (`,` `;` `<` `>` `"`) sont exclus : un seul destinataire par saisie.
 */
export function parseEmailAddress(raw: unknown): string | null {
	if (typeof raw !== 'string') return null
	const email = raw.trim()
	if (email.length > 254) return null
	return /^[^\s@,;:<>()[\]\\"]{1,64}@[^\s@,;:<>()[\]\\".]+(\.[^\s@,;:<>()[\]\\".]+)+$/.test(email) ? email : null
}
