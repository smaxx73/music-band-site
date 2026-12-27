import { encode } from 'uqr'

export type QrCode = { size: number; path: string }

/**
 * QR code en un seul tracé SVG, à dessiner dans un carré de `size` unités. Fabriqué sur le
 * serveur : la clé qu'il porte ne passe par aucun service, et la page n'embarque pas de quoi
 * le calculer. Marge de 4 modules, celle que la norme demande pour qu'un appareil le repère.
 */
export function qrCode(text: string): QrCode {
	const { data, size } = encode(text, { ecc: 'M', border: 4 })
	let path = ''
	data.forEach((row, y) => row.forEach((dark, x) => {
		if (dark) path += `M${x} ${y}h1v1h-1z`
	}))
	return { size, path }
}
