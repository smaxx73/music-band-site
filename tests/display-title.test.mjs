import test from 'node:test'
import assert from 'node:assert/strict'
import { widestWordEm } from '../src/lib/display-title.ts'

test('le mot le plus long décide, pas la longueur du titre', () => {
	assert.equal(widestWordEm('Le Temps'), widestWordEm('Temps'))
	assert.ok(widestWordEm('Anticonstitutionnellement') > widestWordEm('Dis quand reviendras-tu, dis'))
})
test('des capitales prennent plus de place', () => assert.ok(widestWordEm('INCONTOURNABLES') > widestWordEm('incontournables')))
test('un titre vide ne divise pas par zéro', () => assert.ok(widestWordEm('') > 0))
