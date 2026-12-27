import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto'
import { authSecret } from './config'

/**
 * Chiffre ce qui doit se relire sans être lisible en base : un `pg_dump` seul n'en dit rien,
 * la clé dérivant d'AUTH_SECRET. `purpose` sépare les usages, une valeur scellée pour l'un ne
 * s'ouvre pas pour un autre. Changer AUTH_SECRET rend tout illisible (`null`).
 */
export function sealer(purpose: string) {
	let key: Buffer | null = null
	const getKey = () => (key ??= Buffer.from(hkdfSync('sha256', authSecret(), '', purpose, 32)))

	return {
		/** `iv (12) | tag (16) | chiffré`, en base64url. */
		seal(value: string): string {
			const iv = randomBytes(12)
			const cipher = createCipheriv('aes-256-gcm', getKey(), iv)
			const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
			return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')
		},

		unseal(sealed: string | null): string | null {
			if (!sealed) return null
			try {
				const raw = Buffer.from(sealed, 'base64url')
				// Longueur imposée : sans elle, une étiquette tronquée serait acceptée.
				const decipher = createDecipheriv('aes-256-gcm', getKey(), raw.subarray(0, 12), { authTagLength: 16 })
				decipher.setAuthTag(raw.subarray(12, 28))
				return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
			} catch {
				return null
			}
		}
	}
}
