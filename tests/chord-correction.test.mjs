import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chordCount, correctChord, heirOf, moveChord, removeChord, sungAt, syllablesOf } from '../src/lib/chord-correction.ts'
import { chordNames, sameChord, spelling } from '../src/lib/chord-names.ts'
import { guitarShape } from '../src/lib/chord-shapes.ts'
import { midiNotes } from '../src/lib/chord-sound.ts'
import { classicShapes } from '../src/lib/guitar-positions.ts'
import { lineText, readMeasuredSheet } from '../src/lib/measured-sheet.ts'

const SONG = `\uFEFF{time: 4/4}\r
{define-guitar: Bm base-fret 2 frets x 1 3 3 2 1}\r
{comment: Intro}\r
|[Bm] | |[D] |[G]\r
| |[Bm] | |\r
  | le reste| |[D]\r

{start_of_chorus}
Le |[G]On re|[Em]part |[C]main[D]tenant
|[Bm][Bm][Bm][D] | |[F♯m]là
| |[Bm]
{end_of_chorus}
[Bm]|[G]

{chorus}`
const blocks = (source, second = '|[Bm] |[A]') => [{ label: 'Un', source }, { label: 'Libre', source: 'Bm partout' }, { label: 'Deux', source: second }]
const read = (sources) => readMeasuredSheet(blocks(sources[0], sources[2]))
const START = blocks(SONG).map(({ source }) => source)
const tiles = (sheet) => sheet.sections.flatMap((s) => s.lines.flatMap((line) => line.chords))
const words = (sheet) => sheet.sections.flatMap((s) => s.lines.map(lineText))
const X = 'E'

test('chaque accord sait où il est écrit', () => {
	const sheet = read(START)
	assert.deepEqual(sheet.errors, [])
	for (const chord of tiles(sheet)) for (const { block, from, to } of chord.marks) {
		const text = START[block].slice(from, to)
		if (from < to) assert.equal(text.replace('♯', '#'), `[${chord.symbol}]`)
		// Une mesure vide : juste après sa barre.
		else assert.equal(START[block][from - 1], '|')
	}
})

test('un accord corrigé seul : rien d’autre ne change, ni accord, ni parole, ni mesure', () => {
	const sheet = read(START)
	const all = tiles(sheet)
	for (const chord of all) {
		const after = read(correctChord(START, sheet, chord.symbol, { name: X }, chord))
		const same = all.filter((other) => other.marks[0].block === chord.marks[0].block && other.marks[0].from === chord.marks[0].from)
		const wanted = [...sheet.beats]
		for (const { at, beats } of same) wanted.fill(X, at, at + beats)
		assert.deepEqual(after.beats, wanted, `${chord.symbol} au temps ${chord.at}`)
		assert.deepEqual(after.bars, sheet.bars)
		assert.deepEqual(after.errors, [])
		assert.deepEqual(words(after), words(sheet))
		assert.equal(chordCount(sheet, chord.symbol, chord).here, same.length)
	}
})

test('un accord ajouté ne prend que ses temps, et ne perd aucune parole', () => {
	for (const extra of ['', '\n{time: 3/4}\n|[A]un deux trois quatre | |[A][D]cinq six']) {
		const start = [START[0], START[1], START[2] + extra]
		const sheet = read(start)
		const all = tiles(sheet)
		for (const chord of all) for (let from = chord.at; from < chord.at + chord.beats; from++) for (let to = from + 1; to <= chord.at + chord.beats; to++) {
			const after = read(correctChord(start, sheet, chord.symbol, { name: X }, chord, { from, to }))
			const wanted = [...sheet.beats]
			for (const { at, marks } of all) if (marks[0].block === chord.marks[0].block && marks[0].from === chord.marks[0].from) wanted.fill(X, at + from - chord.at, at + to - chord.at)
			assert.deepEqual(after.beats, wanted, `${chord.symbol} au temps ${chord.at}, de ${from} à ${to}`)
			assert.deepEqual(after.bars, sheet.bars)
			assert.deepEqual(after.errors, [])
			assert.deepEqual(words(after), words(sheet))
		}
	}
})

test('les paroles se partagent au mot le plus proche', () => {
	const one = (source, from, to, name = 'D') => {
		const sheet = readMeasuredSheet([{ label: '', source }])
		return correctChord([source], sheet, 'Bm', { name }, tiles(sheet)[0], { from, to })?.[0] ?? null
	}
	assert.equal(one('|[Bm]Fat cats chase mice | |[G]', 2, 4), '|[Bm]Fat cats [D]chase mice |[Bm] |[G]')
	assert.equal(one('|[Bm]Fat cats chase mice |[G]', 3, 4), '|[Bm]Fat cats chase [Bm][Bm][D]mice |[G]')
	assert.equal(one('|[Bm]là | |[G]', 4, 8), '|[Bm]là |[D] |[G]')
	assert.equal(one('|[Bm]là | |[G]', 6, 8), '|[Bm]là |[Bm] [D]|[G]')
	assert.equal(one('|[Bm]là |[G]', 0, 2), '|[D]là [Bm]|[G]')
	// Même accord, autre position : une variante, le temps qu'elle dure.
	const sheet = read(START)
	const mine = { base: 7, frets: [1, 3, 3, 1, 1, 1], fingers: null }
	const after = read(correctChord(START, sheet, 'Bm', { name: 'Bm', shape: mine }, tiles(sheet)[0], { from: 2, to: 4 }))
	assert.deepEqual(after.beats.slice(0, 6), ['Bm', 'Bm', 'Bm(2)', 'Bm(2)', 'Bm', 'Bm'])
	assert.equal(one('|[Bm][Bm][Bm][Bm][D]', 0, 2), null)
})

test('un accord ajouté tombe sur la syllabe choisie', () => {
	const start = [START[0], START[1], START[2] + '\n|[A]maintenant | encore là |[G]tout [G][G][D]là-bas']
	const sheet = read(start)
	let tried = 0
	for (const chord of tiles(sheet)) for (let from = chord.at + 1; from < chord.at + chord.beats; from++) {
		const bit = sungAt(chord, from)
		if (bit) for (let cut = 0; cut <= bit.text.length; cut++) {
			tried++
			const after = read(correctChord(start, sheet, chord.symbol, { name: X }, chord, { from, to: bit.to, cut }))
			assert.deepEqual(words(after), words(sheet))
			assert.deepEqual(after.beats.slice(from, bit.to), Array(bit.to - from).fill(X))
			const put = tiles(after).find((other) => other.at === from)
			assert.equal(put.text.trim(), bit.text.slice(cut).trim().replace(/\s+/g, ' '))
		}
	}
	assert.ok(tried > 50)
	const one = '|[Bm]maintenant'
	const small = readMeasuredSheet([{ label: '', source: one }])
	assert.equal(correctChord([one], small, 'Bm', { name: 'D' }, tiles(small)[0], { from: 2, to: 4, cut: 4 })[0], '|[Bm]main[D]tenant')
})

test('un accord change de syllabe, jamais de temps', () => {
	const start = [START[0], START[1], START[2] + '\n|[A]maintenant | encore| |[G]tout [G][G][D]là-bas\n[C]Au revoir |[F] |[C]à [F][F]demain\nPuis |[G]rien| [D]du tout']
	const sheet = read(start)
	let tried = 0
	for (const chord of tiles(sheet)) {
		const found = syllablesOf(start, sheet, chord)
		if (!found) continue
		assert.deepEqual(moveChord(start, sheet, chord, found.cut).map((source) => read([source, '', ''])?.beats), start.map((source) => read([source, '', ''])?.beats))
		for (let cut = 0; cut <= found.text.length; cut++) {
			tried++
			const next = moveChord(start, sheet, chord, cut)
			const after = read(next)
			assert.deepEqual(after.beats, sheet.beats, `${chord.symbol} au temps ${chord.at}, lettre ${cut} : ${found.text}`)
			assert.deepEqual(after.bars, sheet.bars)
			assert.deepEqual(after.errors, [])
			assert.deepEqual(words(after), words(sheet), `${chord.symbol} au temps ${chord.at}, lettre ${cut} : ${found.text}`)
			// L'accord sait où il est : on peut le ramener.
			const there = tiles(after).find(({ at }) => at === chord.at)
			const plain = (text) => text.replace(/\s+/g, ' ').trim()
			if (there) assert.ok(plain(syllablesOf(next, after, there).text).includes(plain(found.text)))
		}
	}
	assert.ok(tried > 150)

	const one = (source, i, cut) => {
		const sheet = readMeasuredSheet([{ label: '', source }])
		return moveChord([source], sheet, tiles(sheet)[i], cut)[0]
	}
	assert.equal(one('|[Bm]Fat cats |[D]trying', 1, 4), '|[Bm]Fat |[D]cats trying')
	assert.equal(one('|[Bm]skinny [D]mice', 1, 4), '|[Bm]skin[D]ny mice')
	assert.equal(one('|[Bm]just | |[D]trying to', 1, 8), '|[Bm]just try||[D]ing to')
	assert.equal(one('With a |[G]shower [G][G][D7]of', 1, 3), 'With a |[G]sho[G][G][D7]wer of')
	assert.equal(one('With a |[G]shower', 0, 5), 'With |[G]a shower')
	assert.equal(one('[G]Le matin |[D]', 0, 3), 'Le |[G]matin |[D]')
	const under = readMeasuredSheet([{ label: '', source: '|[G] |[D]\nLe matin' }])
	assert.equal(syllablesOf(['|[G] |[D]\nLe matin'], under, tiles(under)[0]), null)
})

test('un accord retiré laisse sa place au voisin, et ses paroles restent', () => {
	const start = [START[0], START[1], START[2] + '\n{time: 3/4}\n|[A]un deux [E]trois [D]quatre | |[A][D]cinq six\n| |[D][D][A] | |']
	const sheet = read(start)
	const all = tiles(sheet)
	let removed = 0
	for (const chord of all) {
		const heir = heirOf(sheet, chord)
		const next = removeChord(start, sheet, chord)
		if (typeof heir === 'string') { assert.equal(next, null); continue }
		removed++
		const after = read(next)
		const wanted = [...sheet.beats]
		for (const { at, beats, marks } of all) if (marks[0].block === chord.marks[0].block && marks[0].from === chord.marks[0].from) wanted.fill(heir.chord.symbol, at, at + beats)
		assert.deepEqual(after.beats, wanted, `${chord.symbol} au temps ${chord.at}`)
		assert.deepEqual(after.bars, sheet.bars)
		assert.deepEqual(after.errors, [])
		assert.deepEqual(words(after), words(sheet))
	}
	assert.ok(removed > 10)

	const one = (source, i) => {
		const sheet = readMeasuredSheet([{ label: '', source }])
		return removeChord([source], sheet, tiles(sheet)[i])?.[0] ?? null
	}
	// Ajouté puis retiré : il ne reste qu'un accord à l'écran, comme avant.
	assert.equal(one('|[Bm]Fat cats chase [F#m]skinny mice |[Bm] |[G]', 1), '|[Bm]Fat cats chase skinny mice | |[G]')
	assert.equal(one('|[Bm]là |[D]ou là |[G]', 1), '|[Bm]là |ou là |[G]')
	assert.equal(one('|[Bm]là |[D]ou là |[G]', 0), '|[D]là |ou là |[G]')
	assert.equal(one('|[Bm] | |', 0), null)
	assert.equal(one('{define-guitar: F# frets 2 4 4 3 2 2}\n|[Bm][F#] |[G]', 1), '|[Bm] |[G]')
})

test('tous les mêmes d’un coup, blocs et refrains compris', () => {
	const sheet = read(START)
	for (const symbol of ['Bm', 'D', 'G', 'F#m', 'A']) {
		const after = read(correctChord(START, sheet, symbol, { name: 'Bm7' }))
		assert.deepEqual(after.beats, sheet.beats.map((beat) => (beat === symbol ? 'Bm7' : beat)))
		assert.deepEqual(words(after), words(sheet))
	}
	assert.equal(correctChord(START, sheet, 'D', { name: 'N' })[0].includes('[N.C.]'), true)
	// Un nom inchangé, sans position dessinée : la feuille reste la même, à l'octet.
	assert.deepEqual(correctChord(START, sheet, 'Bm', { name: 'Bm' }), START)
})

test('une position dessinée va à tous, ou prend une variante pour un seul', () => {
	const sheet = read(START)
	const mine = { base: 7, frets: [1, 3, 3, 1, 1, 1], fingers: null }
	const everywhere = read(correctChord(START, sheet, 'Bm', { name: 'Bm', shape: mine }))
	assert.deepEqual(everywhere.shapes.guitar, { Bm: mine })
	assert.deepEqual(everywhere.beats, sheet.beats)

	const [first] = tiles(sheet)
	const once = correctChord(START, sheet, 'Bm', { name: 'Bm', shape: mine }, first)
	const alone = read(once)
	assert.equal(alone.beats[0], 'Bm(2)')
	assert.equal(alone.shapes.names['Bm(2)'], 'Bm')
	assert.deepEqual(guitarShape('Bm(2)', alone.shapes), mine)
	assert.deepEqual(alone.shapes.guitar.Bm, sheet.shapes.guitar.Bm)
	// La même position ailleurs reprend la variante ; une autre en prend une nouvelle.
	const later = tiles(alone).findLast((chord) => chord.symbol === 'Bm')
	assert.equal((correctChord(once, alone, 'Bm', { name: 'Bm', shape: mine }, later).join().match(/define-guitar/g)).length, 2)
	const third = read(correctChord(once, alone, 'Bm', { name: 'Bm', shape: { ...mine, frets: [null, 3, 3, 1, 1, 1] } }, later))
	assert.equal(third.shapes.names['Bm(3)'], 'Bm')
	// Redessinée seule, une variante se corrige sur place.
	const again = read(correctChord(once, alone, 'Bm(2)', { name: 'Bm', shape: { ...mine, base: 8 } }))
	assert.deepEqual(Object.keys(again.shapes.guitar).sort(), ['Bm', 'Bm(2)'])
	assert.equal(again.shapes.guitar['Bm(2)'].base, 8)
})

test('un accord rechiffré emporte sa position, sans toucher à ceux qui portaient déjà ce nom', () => {
	const sheet = read(START)
	const drawn = { base: 1, frets: [null, 2, 0, 2, 0, 2], fingers: null }
	const fixed = read(correctChord(START, sheet, 'Bm', { name: 'Bm7', shape: drawn }))
	// L'ancien schéma part avec le dernier Bm, et reste s'il en reste un.
	assert.deepEqual(fixed.shapes.guitar, { Bm7: drawn })
	assert.ok(read(correctChord(START, sheet, 'Bm', { name: 'Bm7', shape: drawn }, tiles(sheet)[0])).shapes.guitar.Bm)
	const taken = read(correctChord(START, sheet, 'Bm', { name: 'D', shape: drawn }))
	assert.deepEqual(taken.shapes.guitar['D(2)'], drawn)
	assert.equal(taken.shapes.guitar.D, undefined)
	const slash = read(correctChord(START, sheet, 'D', { name: 'D/F#', shape: drawn }, tiles(sheet).find((chord) => chord.symbol === 'D')))
	assert.deepEqual(slash.shapes.guitar['D/F#'], drawn)
	// Retour au classique : la feuille n'a plus rien à en dire.
	const classic = read(correctChord(START, sheet, 'Bm', { name: 'Bm', shape: classicShapes('Bm')[0] }))
	assert.deepEqual(guitarShape('Bm', classic.shapes), classicShapes('Bm')[0])
	assert.deepEqual(read(correctChord(START, sheet, 'Bm', { name: 'Bm', shape: null })).shapes.guitar, {})
})

test('les notes disent le nom de l’accord', () => {
	const spell = spelling(['Bm', 'D', 'F#'])
	const names = (base, frets) => chordNames(midiNotes({ base, frets }), spell)
	assert.equal(names(1, [null, 2, 0, 2, 0, 2])[0], 'Bm7')
	assert.equal(names(2, [null, 1, 3, 3, 2, 1])[0], 'Bm')
	assert.equal(names(1, [2, 0, 0, 2, 3, 2])[0], 'D/F#')
	assert.deepEqual(names(3, [null, 1, 3, 3, 3, 3]), ['C6', 'Am7/C'])
	assert.equal(names(1, [null, 0, 0, 0, 0, 3])[0], 'G/A')
	assert.equal(names(1, [3, 2, 0, 0, 1, 3])[0], 'Gadd11')
	assert.deepEqual(names(1, [null, null, null, null, null, 1]), [])
	assert.deepEqual(names(1, [1, 2, 3, 4, null, null]), [])
	assert.deepEqual(chordNames([], spell), [])
	assert.equal(spelling(['Bb', 'Eb'])(8), 'Ab')
	assert.equal(spelling(['Bb', 'F#'])(6), 'F#')
	assert.equal(sameChord('A#m7', 'Bbmin7'), true)
	assert.equal(sameChord('C/E', 'C'), false)
})

test('chaque position classique se reconnaît sous son nom', () => {
	const roots = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
	const missed = []
	for (const root of roots) for (const quality of ['', 'm', '7', 'm7', 'maj7', '5', 'sus4', 'sus2', '7sus4', '6', 'm6', 'add9', '9', 'dim', 'dim7', 'm7b5', 'aug', '/E', '/G', '/F#', '/B', '/C#', '/A', '/D', '/G#', '/C'])
		for (const shape of classicShapes(root + quality)) {
			const names = chordNames(midiNotes(shape), spelling([]))
			if (!names.some((name) => sameChord(name, root + quality))) missed.push(`${root + quality} → ${names}`)
		}
	assert.deepEqual(missed, [])
})
