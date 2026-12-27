/** Pour tout nouveau mot de passe. Ceux d'avant la 3.35.0, plus courts, restent valables. */
export const MIN_PASSWORD_LENGTH = 12
/** Une limite, pour ne pas hacher des mégaoctets ; bien au-delà d'une phrase de passe. */
export const MAX_PASSWORD_LENGTH = 200

/** Ce qui ne va pas dans un nouveau mot de passe, ou `null`. */
export function newPasswordError(password: string | null | undefined): string | null {
	if (!password || password.length < MIN_PASSWORD_LENGTH)
		return `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères.`
	if (password.length > MAX_PASSWORD_LENGTH)
		return `Le mot de passe ne peut pas dépasser ${MAX_PASSWORD_LENGTH} caractères.`
	return null
}
