import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shiftLine } from '../src/lib/line-shift.ts'
import { lineText, readMeasuredSheet } from '../src/lib/measured-sheet.ts'

const read = (sources) => readMeasuredSheet(sources.map((source) => ({ label: '', source })))
/** « mesure:paroles » de chaque ligne chantée. */
const sung = (sheet) => sheet.sections.flatMap((part) => part.lines.filter(lineText).map((line) => `${sheet.bars.indexOf(line.from) + 1}:${lineText(line)}`))
const parts = (sheet) => sheet.sections.map(({ name, from }) => `${sheet.bars.indexOf(from) + 1}:${name}`)
function shift(source, line, by, rest = true) {
	const sheet = read([source])
	const next = shiftLine([source], sheet, line, { by, rest })
	if (!next) return null
	const after = read(next)
	// La musique ne bouge pas, quoi qu'il arrive.
	assert.deepEqual(after.errors, [], next[0])
	assert.deepEqual(after.beats, sheet.beats, next[0])
	assert.deepEqual(after.bars, sheet.bars, next[0])
	assert.deepEqual(after.meters, sheet.meters, next[0])
	return { source: next[0], sheet: after }
}

const UNDER = `{time: 4/4}
{comment: Intro}
|[E] |[A]

{start_of_verse: Couplet}
|[G]
Un
{time: 7/4}
|[C]
{time: 4/4}
|[D] |[E]
Deux
|[A] |[B]
Trois
|[C] |[D]
# à revoir
|[E] |
{end_of_verse}

{comment: Fin}
|[A]`

test('la suite de la partie glisse avec la ligne, et le titre suit la première', () => {
	const { sheet, source } = shift(UNDER, { section: 1, rank: 0 }, 1)
	assert.deepEqual(sung(sheet), ['4:Un', '6:Deux', '8:Trois'])
	assert.deepEqual(parts(sheet), ['1:Intro', '4:Couplet', '13:Fin'])
	assert.match(source, /# à revoir/)
	assert.deepEqual(sung(shift(UNDER, { section: 1, rank: 0 }, -1).sheet), ['2:Un', '4:Deux', '6:Trois'])
	// L'intro garde au moins une mesure.
	assert.equal(shift(UNDER, { section: 1, rank: 0 }, -2), null)
})

test('une ligne seule : les autres restent', () => {
	assert.deepEqual(sung(shift(UNDER, { section: 1, rank: 2 }, 1, false).sheet), ['3:Un', '6:Deux', '7:Trois'])
	assert.deepEqual(sung(shift(UNDER, { section: 1, rank: 2 }, -1, false).sheet), ['3:Un', '4:Deux', '7:Trois'])
	// Elle n'aurait plus de mesure à elle.
	assert.equal(shift(UNDER, { section: 1, rank: 2 }, 2, false), null)
	assert.equal(shift(UNDER, { section: 1, rank: 2 }, -2, false), null)
})

test('avancer puis reculer rend les paroles à leur place', () => {
	const later = shift(UNDER, { section: 1, rank: 0 }, 1)
	assert.deepEqual(sung(shift(later.source, { section: 1, rank: 0 }, -1).sheet), sung(read([UNDER])))
})

const INLINE = `{start_of_verse: Couplet}
|[G] |[D]
Le |[Bm]matin se |[G]lè[A]ve | |[D]là
Et |[Em]puis en|[A]core
|[D] |[G]
{end_of_verse}

{start_of_chorus: Refrain}
|[C]On chante |[D]tous
|[C]très |[D]fort
{end_of_chorus}

{chorus}`

test('des paroles posées sur leur syllabe gardent leurs mots et leur découpe', () => {
	const later = shift(INLINE, { section: 0, rank: 1 }, 1)
	assert.deepEqual(sung(later.sheet).slice(0, 2), ['4:Le matin se lève là', '8:Et puis encore'])
	const alone = shift(INLINE, { section: 0, rank: 2 }, -1, false)
	assert.deepEqual(sung(alone.sheet).slice(0, 2), ['3:Le matin se lève là', '6:Et puis encore'])
	// La ligne tient jusqu'à la suivante plutôt que de laisser une mesure orpheline.
	assert.match(later.source, /\|\[G\] \|\[D\]\n\|\[Bm\]\nLe |\|\[G\] \|\[D\]\s*\n?\|\[Bm\]/)
})

test('un refrain écrit une fois se décale à tous ses passages, sans déborder', () => {
	const { sheet } = shift(INLINE, { section: 2, rank: 1 }, 1)
	assert.deepEqual(sung(sheet).slice(2), ['11:On chante tous', '14:très fort', '15:On chante tous', '18:très fort'])
	assert.equal(shift(INLINE, { section: 1, rank: 0 }, -1), null)
	assert.deepEqual(sung(shift(INLINE, { section: 1, rank: 0 }, 1).sheet).slice(2), ['12:On chante tous', '14:très fort', '16:On chante tous', '18:très fort'])
})

test('aucun décalage ne touche à la musique ni ne perd un mot', () => {
	const words = (sheet) => sung(sheet).map((text) => text.replace(/^\d+:/, ''))
	for (const source of [UNDER, INLINE, INLINE.replaceAll('\n', '\r\n'), `\uFEFF${INLINE.replace(/^.*\n/, '')}`]) {
		const sheet = read([source])
		let made = 0
		sheet.sections.forEach((part, section) => part.lines.forEach((line, rank) => {
			for (const by of [-3, -2, -1, 1, 2, 3]) for (const rest of [true, false]) {
				const next = shift(source, { section, rank }, by, rest)
				if (!next) continue
				made++
				assert.ok(lineText(line))
				assert.deepEqual(words(next.sheet), words(sheet))
				assert.ok(sung(next.sheet).includes(`${sheet.bars.indexOf(line.from) + 1 + by}:${lineText(line)}`))
			}
		}))
		assert.ok(made > 5)
	}
})
