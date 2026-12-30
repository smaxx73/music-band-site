import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chordProTitle, fullChart, parseChordPro } from '../src/lib/chordpro.ts'

test('importe les variantes courantes de directives sans perdre les paroles', () => {
	const source = '\uFEFF{t: Mon morceau}\n{soc: Refrain}\n[C]Bonjour [G]tout le monde\n{eoc}\n{start-of-verse label="Couplet 2"}\n[Am]Suite\n{c: À deux voix}\n{key: Am}\n{chorus: Final}\n# note interne\n{directive_inconnue: garder}'
	assert.equal(chordProTitle(source), 'Mon morceau')
	const lines = parseChordPro(source)
	assert.deepEqual(lines.filter((line) => line.kind === 'section').map((line) => line.label), ['Refrain', 'Couplet 2', 'À deux voix', 'Final'])
	assert.deepEqual(lines.filter((line) => line.kind === 'line').map((line) => line.source), ['[C]Bonjour [G]tout le monde', '[Am]Suite', '{directive_inconnue: garder}'])
})

test('fullChart place chaque accord au-dessus du texte qui le suit', () => {
	const [section] = fullChart('{c: Couplet}\n[C]Bonjour [G]tout le monde\nSans accord')
	assert.equal(section.heading, 'Couplet')
	assert.deepEqual(section.lines, [
		{ kind: 'words', tokens: [{ chord: 'C', text: 'Bonjour ' }, { chord: 'G', text: 'tout le monde' }], chorded: true },
		{ kind: 'words', tokens: [{ chord: null, text: 'Sans accord' }], chorded: false }
	])
})

test('fullChart retire les barres des paroles, et rend en mesures une ligne d’accords seuls', () => {
	const lines = fullChart('{c: Intro}\n|[Bm] | |[D] [G]\n|[Bm]Le matin se |[D]lève').flatMap((section) => section.lines)
	assert.deepEqual(lines[0], { kind: 'bars', bars: [['Bm'], [], ['D', 'G']] })
	assert.equal(lines[1].kind, 'words')
	assert.equal(lines[1].tokens.map((token) => token.text).join(''), 'Le matin se lève')
	assert.deepEqual(lines[1].tokens.map((token) => token.chord), ['Bm', 'D'])
})
