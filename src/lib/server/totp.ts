import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto'

// Codes à 6 chiffres d'une application d'authentification (TOTP, RFC 6238), aux réglages que
// toutes comprennent : SHA-1, 6 chiffres, 30 secondes.

const STEP_S = 30
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
/** Sans 0/O ni 1/I/L : ces codes se recopient à la main. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const RECOVERY_LENGTH = 12

export function toBase32(bytes: Buffer): string {
	let bits = 0
	let value = 0
	let out = ''
	for (const byte of bytes) {
		value = ((value << 8) | byte) & 0xfff
		bits += 8
		while (bits >= 5) {
			bits -= 5
			out += BASE32[(value >> bits) & 31]
		}
	}
	return bits > 0 ? out + BASE32[(value << (5 - bits)) & 31] : out
}

export function fromBase32(text: string): Buffer {
	let bits = 0
	let value = 0
	const out: number[] = []
	for (const char of text) {
		const index = BASE32.indexOf(char)
		if (index === -1) throw new Error('Clé base32 invalide.')
		value = ((value << 5) | index) & 0xfff
		bits += 5
		if (bits >= 8) {
			bits -= 8
			out.push((value >> bits) & 255)
		}
	}
	return Buffer.from(out)
}

/** 160 bits, la taille que recommande la RFC 4226. */
export function newTotpSecret(): string {
	return toBase32(randomBytes(20))
}

export function totpStep(now = Date.now()): number {
	return Math.floor(now / 1000 / STEP_S)
}

export function totpCode(secret: string, step: number): string {
	const counter = Buffer.alloc(8)
	counter.writeBigUInt64BE(BigInt(step))
	const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest()
	const offset = mac[mac.length - 1] & 15
	return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/**
 * La période du code saisi, ou `null`. Une période de part et d'autre est admise : l'horloge
 * d'un téléphone dérive, et l'on finit souvent de taper un code qui vient de changer. C'est à
 * l'appelant de refuser une période déjà servie.
 */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
	if (!/^\d{6}$/.test(code)) return null
	const current = totpStep(now)
	for (const step of [current, current - 1, current + 1]) {
		if (timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step
	}
	return null
}

/** Ouvre l'application d'authentification avec la clé déjà remplie. */
export function totpUri(secret: string, account: string): string {
	return `otpauth://totp/${encodeURIComponent(`BandStash:${account}`)}?secret=${secret}&issuer=BandStash`
}

/** « ABCD-EFGH-JKMN » : 59 bits, à usage unique. */
export function newRecoveryCode(): string {
	const chars = Array.from({ length: RECOVERY_LENGTH }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)])
	return chars.join('').replace(/(.{4})(?=.)/g, '$1-')
}

/** Saisie tolérante (casse, espaces, tirets) ; `null` si ce n'est pas la forme d'un code de secours. */
export function normalizeRecoveryCode(input: string): string | null {
	const code = input.toUpperCase().replace(/[\s-]/g, '')
	return code.length === RECOVERY_LENGTH && [...code].every((c) => RECOVERY_ALPHABET.includes(c)) ? code : null
}
