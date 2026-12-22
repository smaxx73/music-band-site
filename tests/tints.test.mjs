import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { tintClass } from '../src/lib/songs.ts'

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8')

/** Contraste WCAG d'une couleur `#rrggbb` avec le blanc. */
function contrastWithWhite(hex) {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const v = parseInt(hex.slice(i, i + 2), 16) / 255
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
	})
	return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}

test('chaque teinte attribuée existe et porte du blanc', () => {
	const tints = new Map([...css.matchAll(/^\.(tint-\d+) \{ --tint: (#[0-9A-F]{6});/gim)].map((m) => [m[1], m[2]]))
	const used = new Set(Array.from({ length: 200 }, (_, id) => tintClass(id)))
	assert.deepEqual([...used].sort(), [...tints.keys()].sort())
	for (const [name, hex] of tints) assert.ok(contrastWithWhite(hex) >= 4.5, `${name} : ${contrastWithWhite(hex).toFixed(2)}`)
})

test('chaque type de session porte son texte, d’un bout à l’autre du dégradé et en pastille pâle', () => {
	const token = (name) => {
		const value = css.match(new RegExp(`--${name}:\\s*([^;]+);`))[1]
		if (value.startsWith('var(--')) return token(value.slice(6, -1))
		return value === '#fff' ? '#ffffff' : value
	}
	const contrast = (a, b) => {
		const ratio = contrastWithWhite(token(a)) / contrastWithWhite(token(b))
		return Math.max(ratio, 1 / ratio)
	}
	for (const type of ['repetition', 'concert', 'studio', 'autre']) {
		for (const [text, background] of [['on', 'from'], ['on', 'to'], ['text', 'bg']]) {
			const ratio = contrast(`type-${type}-${text}`, `type-${type}-${background}`)
			assert.ok(ratio >= 4.5, `${type}, ${text} sur ${background} : ${ratio.toFixed(2)}`)
		}
	}
})

test('le texte secondaire se lit sur la navigation, et les présences sur leur fond', () => {
	const token = (name) => {
		const value = css.match(new RegExp(`--${name}:\\s*([^;]+);`))[1]
		return value.startsWith('var(--') ? token(value.slice(6, -1)) : value
	}
	// Rapport de deux contrastes avec le blanc = contraste entre les deux couleurs.
	const contrast = (dark, light) => contrastWithWhite(token(dark)) / contrastWithWhite(token(light))
	assert.ok(contrast('color-nav', 'color-on-ink') >= 4.5)
	assert.ok(contrast('color-repertoire-text', 'color-green-light') >= 4.5)
	assert.ok(contrast('color-red-dark', 'color-red-light') >= 4.5)
})
