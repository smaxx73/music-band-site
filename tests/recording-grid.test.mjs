import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
	activeBar, approveChords, blankGrid, confirmParts, dropPart, movePart, partTitles, suggestParts, twins, gridDifference, gridFromProposal, gridToChordPro, mergeBar, meterFrom,
	moveBarStart, parseChordSymbol, parseGrid, partSpans, removeBar, setBar, setPart, shiftDownbeat, showChord,
	needsReview, setPulseChord, similarPassages, splitBar, translateGrid, trustDownbeat, usualMeter
} from '../src/lib/recording-grid.ts'

// Une vraie prise du groupe, dont la grille a été relue à la main.
const raw = JSON.parse(readFileSync(new URL('fixtures/grid-prise-5.json', import.meta.url), 'utf8'))
const take = () => { const read = parseGrid(structuredClone(raw)); assert.ok('grid' in read, read.error); return read.grid }
const four = { numerator: 4, denominator: 4 }
/** Quatre mesures de 2 s, un accord chacune. */
const small = (symbols = ['Am', 'F', 'C', 'G'], from = 1000) => gridFromProposal({
	duration_ms: 20000, key: 'Am',
	bars: symbols.map((symbol, i) => ({ start_ms: from + i * 2000, end_ms: from + (i + 1) * 2000, timing: 'estimated', chords: [{ offset_ms: 0, symbol }] }))
}, four)
const valid = (grid) => { const read = parseGrid(structuredClone(grid)); assert.ok('grid' in read, read.error); return grid }
const symbols = (grid) => grid.bars.map((bar) => bar.chords.map((c) => c.symbol).join('/'))

test('prise 5 : début libre, frontière exacte et fin hors grille', () => {
	const grid = take()
	assert.equal(grid.bars.length, 138)
	assert.equal(grid.parts.length, 15)
	for (const [at, index] of [[0, -1], [1999, -1], [2000, 0], [96499, 37], [96500, 38], [311499, 137], [311500, -1]])
		assert.equal(activeBar(grid.bars, at), index, String(at))
	const spans = partSpans(grid)
	assert.deepEqual([spans[4].label, spans[4].first, spans[4].last, spans[4].start_ms], ['Refrain 1', 38, 44, 96500])
	assert.equal(spans.at(-1).end_ms, 311500)
})

test('une mesure plus courte garde sa signature à elle', () => {
	const bar = (start_ms, end_ms, beats) => ({ start_ms, end_ms, timing: 'estimated', ...(beats ? { beats } : {}), chords: [{ offset_ms: 0, symbol: 'E' }] })
	const proposal = { duration_ms: 9000, key: null, bars: [bar(0, 2000), bar(2000, 3000, 2), bar(3000, 5000)] }
	const grid = valid(gridFromProposal(proposal, four))
	assert.deepEqual(grid.bars.map((b) => b.meter.numerator), [4, 2, 4])
	assert.equal(usualMeter(grid), '4/4')
	assert.deepEqual(gridFromProposal(proposal, { numerator: 12, denominator: 8 }).bars[1].meter, { numerator: 6, denominator: 8 })
})

for (const [name, mutate] of [
	['chevauchement', (g) => g.bars[1].start_ms--],
	['mesure après la fin', (g) => { g.duration_ms = 300000 }],
	['accord hors mesure', (g) => { g.bars[0].chords[0].offset_ms = 3250 }],
	['accord illisible', (g) => { g.bars[0].chords[0].symbol = '<b>' }],
	['nombre non fini', (g) => { g.bars[0].start_ms = null }],
	['section orpheline', (g) => { g.parts[0].first_bar_id = 'absent' }],
	['deux sections au même départ', (g) => { g.parts[1].first_bar_id = 'b1' }],
	['section sans nom', (g) => { g.parts[1].label = '  ' }],
	['identifiant en double', (g) => { g.bars[1].id = 'b1' }],
	['signature incohérente', (g) => { g.bars[2].meter.denominator = 0 }],
	['trop de mesures', (g) => { g.bars = Array(3001).fill(g.bars[0]) }],
	['autre version', (g) => { g.schema_version = 2 }]
]) test('rejet : ' + name, () => {
	const grid = structuredClone(raw)
	mutate(grid)
	assert.ok('error' in parseGrid(grid))
})

test('ce qui n’est pas dans le contrat est écarté', () => {
	const grid = structuredClone(raw)
	grid.intrus = 1
	grid.bars[0].intrus = 1
	const read = parseGrid(grid).grid
	assert.ok(!('intrus' in read) && !('intrus' in read.bars[0]))
	assert.ok('error' in parseGrid(null))
	assert.ok('error' in parseGrid([]))
})

test('un accord se tape comme on l’écrit', () => {
	for (const [typed, symbol] of [['f#m', 'F#m'], ['F♯m', 'F#m'], ['bb', 'Bb'], ['B', 'B'], ['am7', 'Am7'], ['Csus4', 'Csus4'], ['c/e', 'C/E'], ['Bbmaj7', 'Bbmaj7'], ['Fa#m', 'F#m'], ['Ré', 'D'], ['Mim', 'Em'], ['sib', 'Bb'], ['La/Do#', 'A/C#'], ['Sol7', 'G7'],
		['n.c.', 'N'], ['', null], ['?', null], ['H', undefined], ['Refrain', undefined], ['A<b>', undefined], ['A' + '7'.repeat(20), undefined]])
		assert.equal(parseChordSymbol(typed), symbol, typed)
	assert.equal(showChord('F#m'), 'F♯m')
	assert.equal(showChord('Bb/Eb'), 'B♭/E♭')
	assert.equal(showChord('N'), '–')
})

test('déplacer une barre : la mesure d’avant s’arrête là, l’accord d’ouverture suit', () => {
	const grid = valid(moveBarStart(small(), 'b2', 3200))
	assert.deepEqual([grid.bars[0].end_ms, grid.bars[1].start_ms, grid.bars[1].timing], [3200, 3200, 'confirmed'])
	assert.deepEqual(symbols(grid), ['Am', 'F', 'C', 'G'])
	// Ni recouvrement, ni mesure trop courte pour être touchée.
	assert.equal(valid(moveBarStart(small(), 'b2', 0)).bars[1].start_ms, 1200)
	assert.equal(valid(moveBarStart(small(), 'b2', 99999)).bars[1].start_ms, 4800)
	assert.equal(valid(moveBarStart(small(), 'b1', -5)).bars[0].start_ms, 0)
})

test('décaler le premier temps : une levée, des barres un temps plus loin, les accords à leur instant', () => {
	const grid = small()
	// Chaque accord change en vrai sur le deuxième temps des barres proposées.
	grid.bars = grid.bars.map((bar, i, all) => ({ ...bar, chords: [{ ...(all[i - 1]?.chords[0] ?? bar.chords[0]), symbol: ['N', 'Am', 'F', 'C'][i] }, { offset_ms: 500, symbol: ['Am', 'F', 'C', 'G'][i], review: 'suggested' }] }))
	const moved = valid(shiftDownbeat(valid(grid), 'b1', 1))
	assert.deepEqual(moved.bars.map((b) => b.start_ms), [1000, 1500, 3500, 5500, 7500])
	assert.deepEqual(symbols(moved), ['N', 'Am', 'F', 'C', 'G'])
	assert.deepEqual(moved.bars[0].meter, { numerator: 1, denominator: 4 })
	assert.deepEqual(moved.bars.at(-1).meter, { numerator: 3, denominator: 4 })
	assert.equal(shiftDownbeat(grid, 'b1', 4), grid)
})

test('un décalage s’arrête à la première borne posée à la main', () => {
	const grid = moveBarStart(small(), 'b3', 5010)
	const moved = valid(shiftDownbeat(grid, 'b1', 2))
	assert.equal(moved.bars.find((b) => b.id === 'b3').start_ms, 5010)
	assert.equal(moved.bars.find((b) => b.id === 'b4').start_ms, 7000)
	assert.equal(moved.bars.find((b) => b.id === 'b2').start_ms, 4005)
})

test('couper, réunir et retirer gardent les accords et les sections', () => {
	const grid = setPart(setPart(small(), 'b1', 'Intro'), 'b3', 'Refrain')
	const cut = valid(splitBar(grid, 'b2'))
	assert.deepEqual(symbols(cut), ['Am', 'F', 'F', 'C', 'G'])
	assert.deepEqual(cut.bars.map((b) => b.id), ['b1', 'b2', 'b5', 'b3', 'b4'])
	assert.deepEqual(symbols(valid(mergeBar(cut, 'b2'))), ['Am', 'F', 'C', 'G'])
	const merged = valid(mergeBar(grid, 'b2'))
	assert.deepEqual(symbols(merged), ['Am', 'F/C', 'G'])
	// La mesure qui portait « Refrain » n'existe plus : la section passe à la suivante.
	assert.deepEqual(merged.parts.map((p) => [p.label, p.first_bar_id]), [['Intro', 'b1'], ['Refrain', 'b4']])
	assert.deepEqual(valid(removeBar(grid, 'b3')).parts.map((p) => p.first_bar_id), ['b1', 'b4'])
	assert.deepEqual(removeBar(removeBar(grid, 'b4'), 'b3').parts.map((p) => p.label), ['Intro'])
})

test('valider un accord écarte l’autre avis, pas celui de la section', () => {
	let grid = setPart(small(), 'b1', 'Couplet', 'suggested')
	grid = setBar(grid, 'b1', { chords: [{ offset_ms: 0, symbol: 'Am', review: 'suggested', alt: 'C' }] })
	const approved = valid(approveChords(valid(grid), 'b1'))
	assert.deepEqual(approved.bars[0].chords, [{ offset_ms: 0, symbol: 'Am', review: 'approved' }])
	assert.equal(approved.parts[0].review, 'suggested')
	assert.equal(setPart(approved, 'b1', '').parts.length, 0)
})

test('le son retrouve son début : la grille glisse avec lui, et ce qui sort est coupé', () => {
	const grid = take()
	const moved = valid(translateGrid(grid, 12345, grid.duration_ms + 20000))
	assert.equal(moved.bars[38].start_ms, 96500 + 12345)
	assert.deepEqual(moved.parts, grid.parts)
	assert.deepEqual(translateGrid(moved, -12345, grid.duration_ms), grid)
	const cut = valid(translateGrid(small(), -3500, 5000))
	assert.deepEqual(cut.bars.map((b) => [b.start_ms, b.end_ms]), [[0, 1500], [1500, 3500], [3500, 5000]])
	assert.deepEqual(symbols(cut), ['F', 'C', 'G'])
})

test('prise 5 : les reprises du refrain se retrouvent, jouées comme chantées', () => {
	const grid = take()
	const starts = similarPassages(grid, 38, 44).map((s) => s.first + 1)
	for (const bar of [67, 99, 115]) assert.ok(starts.some((s) => Math.abs(s - bar) <= 1), `${bar} absent de ${starts}`)
	// Le passage lui-même n'est pas sa propre reprise, et un accord tenu ne ressemble à rien.
	assert.ok(!starts.includes(39))
	assert.deepEqual(similarPassages(small(['Am', 'Am', 'Am', 'Am']), 0, 1), [])
	assert.deepEqual(similarPassages(small(), 2, 2), [])
})

test('une grille vide au tempo donné, sans dérive ni débordement', () => {
	const grid = valid(blankGrid(60000, 1500, 97, meterFrom('4/4')))
	const length = 4 * 60000 / 97
	assert.ok(Math.abs(grid.bars[20].start_ms - (1500 + 20 * length)) <= 1)
	assert.ok(grid.bars.at(-1).end_ms <= 60000)
	// En 6/8, on bat deux temps.
	assert.equal(blankGrid(60000, 0, 60, meterFrom('6/8')).bars[0].end_ms, 2000)
	assert.equal(meterFrom('5/3'), null)
})

test('les accords d’une grille, prêts à coller dans une feuille', () => {
	const grid = setPart(small(['Am', 'F', 'C', 'G', 'Am', 'N'].slice(0, 6)), 'b5', 'Refrain')
	assert.equal(gridToChordPro(grid), '[Am] | [F] | [C] | [G]\n\n{comment: Refrain}\n[Am] | –')
})

test('un conflit dit ce qui diffère', () => {
	const grid = small()
	assert.deepEqual(gridDifference(grid, structuredClone(grid)), { bars: 0, parts: 0 })
	const other = setPart(setBar(grid, 'b2', { chords: [{ offset_ms: 0, symbol: 'Dm', review: 'edited' }] }), 'b1', 'Intro')
	assert.deepEqual(gridDifference(grid, other), { bars: 1, parts: 1 })
})

test('un temps se réécrit sans toucher aux autres, et un premier temps validé vaut pour la suite', () => {
	const grid = blankGrid(20_000, 0, 120, { numerator: 4, denominator: 4 })
	let next = setPulseChord(grid, 'b1', 0, 'A')
	next = setPulseChord(next, 'b1', 2, 'E')
	assert.deepEqual(next.bars[0].chords.map((c) => [c.offset_ms, c.symbol]), [[0, 'A'], [1000, 'E']])
	next = setPulseChord(next, 'b1', 2, undefined)
	assert.deepEqual(next.bars[0].chords.map((c) => c.symbol), ['A'])
	assert.ok(next.bars.every(needsReview))
	next = trustDownbeat(next, 'b2')
	assert.deepEqual(next.bars.slice(0, 3).map((bar) => bar.timing), ['uncertain', 'confirmed', 'estimated'])
	assert.ok('grid' in parseGrid(next))
})

const structured = () => valid(gridFromProposal({
	duration_ms: 40000, key: 'Am',
	bars: Array.from({ length: 16 }, (_, i) => ({ start_ms: i * 2000, end_ms: (i + 1) * 2000, timing: 'estimated', chords: [{ offset_ms: 0, symbol: 'A' }] })),
	parts: [{ start_ms: 0, label: 'Couplet', group: 'g1' }, { start_ms: 8000, label: 'Refrain', group: 'g2' }, { start_ms: 16100, label: 'Couplet', group: 'g1' }, { start_ms: 24000, label: 'Partie A', group: 'g3' }]
}, four))

test('les sections proposées attendent une validation, seules ou avec leurs reprises', () => {
	const grid = structured()
	assert.deepEqual(grid.parts.map((part) => [part.first_bar_id, part.review]), [['b1', 'suggested'], ['b5', 'suggested'], ['b9', 'suggested'], ['b13', 'suggested']])
	assert.deepEqual([...partTitles(grid).values()], ['Couplet 1', 'Refrain', 'Couplet 2', 'Partie A'])
	assert.deepEqual(twins(grid, 'p1').map((part) => part.id), ['p3'])
	const next = valid(confirmParts(grid, ['p1', 'p3'], 'Refrain'))
	assert.deepEqual(next.parts.map((part) => part.review), ['edited', 'suggested', 'edited', 'suggested'])
	assert.deepEqual(twins(next, 'p1'), [])
	assert.equal(confirmParts(grid, ['p2']).parts[1].review, 'approved')
	// L'intro qui joue le couplet ne le rebaptise pas.
	assert.deepEqual(twins(confirmParts(grid, ['p1'], 'Intro'), 'p1'), [])
})

test('un début de section se déplace sans passer ses voisines, et de nouvelles sections respectent les validées', () => {
	const grid = structured()
	assert.equal(movePart(grid, 'p2', -1).parts[1].first_bar_id, 'b4')
	assert.equal(movePart(grid, 'p1', -1), grid)
	assert.equal(movePart(grid, 'p2', 4), grid)
	assert.equal(dropPart(grid, 'p2').parts.length, 3)
	const mine = confirmParts(grid, ['p2'], 'Pont')
	const next = valid(suggestParts(mine, [{ start_ms: 300, label: 'Intro' }, { start_ms: 8200, label: 'Refrain' }, { start_ms: 20000, label: 'Fin' }]))
	assert.deepEqual(next.parts.map((part) => [part.first_bar_id, part.label, part.review]), [['b1', 'Intro', 'suggested'], ['b5', 'Pont', 'edited'], ['b11', 'Fin', 'suggested']])
})
