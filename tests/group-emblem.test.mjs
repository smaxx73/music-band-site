import test from 'node:test'
import assert from 'node:assert/strict'
import { fitText, textEm } from '../src/lib/display-title.ts'
import { groupInitial, isGroupEmblem } from '../src/lib/group-emblem.ts'

const box = { width: 146, height: 78, max: 32 }

test('tout nom de 80 caractères au plus tient dans le cadre', () => {
	for (const name of ['Nord', 'LES ORMES', 'THE ROLLING STONES TRIBUTE BAND', 'M'.repeat(80), 'a '.repeat(40), 'Fanfare municipale de Saint-Rémy-en-Bouzemont-Saint-Genest-et-Isson et environs']) {
		const { size, lines } = fitText(name, box)
		assert.ok(size > 0 && size <= box.max, name)
		assert.ok(lines.length * size <= box.height + 1, `hauteur : ${name}`)
		for (const line of lines) assert.ok(textEm(line.text) * size <= box.width + 0.01, `largeur : ${line.text}`)
		assert.equal(lines.map((l) => l.text).join(' '), name.trim(), 'rien ne se perd')
	}
})
test('un point d’interrogation ne reste pas seul sur sa ligne', () => {
	const { lines } = fitText('Est-ce que tu m’aimes encore un peu ce soir ?', { width: 128, height: 62, max: 32 })
	assert.ok(lines.every((l) => l.text !== '?'))
})
test('une seule ligne est centrée sur la ligne de base', () => {
	const { size, lines } = fitText('Nord', box)
	assert.equal(lines.length, 1)
	assert.ok(Math.abs(lines[0].y - size * 0.36) < 1e-9)
})
test("l'article ne fait pas l'initiale", () => {
	assert.equal(groupInitial('The Lambda'), 'L')
	assert.equal(groupInitial('Lambda'), 'L')
	assert.equal(groupInitial("L'Étincelle"), 'É')
	assert.equal(groupInitial('Les Ormes'), 'O')
	assert.equal(groupInitial('!!!'), '♪')
})
test('un visuel inconnu est refusé', () => {
	assert.ok(isGroupEmblem('tee'))
	assert.ok(!isGroupEmblem('drum') && !isGroupEmblem(null))
})
