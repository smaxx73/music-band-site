import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chordOnly } from '../src/lib/chordpro.ts'
import { placeLyrics, readLyrics, sheetFromLyrics } from '../src/lib/lyric-placement.ts'
import { readMeasuredSheet } from '../src/lib/measured-sheet.ts'
import { blankGrid, meterFrom, setPart } from '../src/lib/recording-grid.ts'
import { beatsOf } from '../src/lib/song-grid.ts'
import { playBar } from '../src/lib/takes-grid.ts'

const BEAT = 500
/** `chords` : une mesure à 4 temps par accord (« D/G » : deux temps chacun) ; `parts` : première mesure et nom. */
function gridOf(chords, parts) {
	let grid = blankGrid(chords.length * 4 * BEAT, 0, 120, meterFrom('4/4'))
	const ids = grid.bars.map((bar) => bar.id)
	chords.forEach((text, i) => {
		const split = text.split('/')
		grid = playBar(grid, ids[i], Array.from({ length: 4 }, (_, k) => split[Math.floor((k * split.length) / 4)]))
	})
	for (const [first, label] of parts) grid = setPart(grid, ids[first], label)
	return grid
}
const VERSE = ['Bm', 'D', 'G', 'A', 'Bm', 'D', 'G', 'A']
const CHORUS = ['G', 'A', 'D', 'D', 'G', 'A', 'Bm', 'Bm']
const SONG = gridOf(['Em', 'Em', 'F#', 'F#', ...VERSE, ...CHORUS, ...VERSE, ...CHORUS], [[0, 'Intro'], [4, 'Couplet'], [12, 'Refrain'], [20, 'Couplet'], [28, 'Refrain']])
const WORDS = `Couplet 1
Le matin vient
Sur la grand route

Refrain :
On chante encore
Jusqu'au soir

Couplet 2
Le midi passe
Sur la rivière

Refrain
On chante encore
Jusqu'au soir`
const starts = (grid, source) => placeLyrics(grid, readLyrics(source)).map(({ from }) => from)
const played = (bars) => { let held = null; return bars.flatMap((beats) => beats.map((symbol) => (held = symbol ?? held))) }

test('une ligne d’accords se reconnaît, un mot court non', () => {
	assert.ok(chordOnly('Bm – D – G'))
	assert.ok(chordOnly('Fa - Mi - Ré#'))
	assert.ok(!chordOnly('La mer'))
	assert.ok(!chordOnly('A'))
})

test('titres en toutes lettres, en ChordPro, titre du morceau à part', () => {
	const read = readLyrics('MON MORCEAU\n\n{start_of_verse: Couplet 1}\n[Bm]Le matin\n{end_of_verse}\n\n[G] [A]\nREFRAIN :\nOn chante')
	assert.deepEqual(read.remarks, ['MON MORCEAU'])
	assert.deepEqual(read.lines.map(({ source }) => source), ['[Bm]Le matin', 'On chante'])
	assert.deepEqual(read.sections.map(({ kind }) => kind).filter(Boolean), ['verse', 'chorus'])
})

test('chaque partie du texte tombe sur sa section', () => {
	assert.deepEqual(starts(SONG, WORDS), [4, 8, 12, 16, 20, 24, 28, 32])
})

test('la feuille écrite garde les mesures et les accords de la grille', () => {
	const { source, placed, total } = sheetFromLyrics(SONG, WORDS)
	assert.deepEqual([placed, total], [8, 8])
	const sheet = readMeasuredSheet([{ label: '', source }])
	assert.deepEqual(sheet.errors, [])
	assert.equal(sheet.bars.length, SONG.bars.length)
	assert.deepEqual(sheet.beats, played(SONG.bars.map(beatsOf)))
	assert.deepEqual(sheet.sections.map(({ name }) => name), ['Intro', 'Couplet 1', 'Refrain', 'Couplet 2', 'Refrain'])
})

test('les accords du texte restent sur leur syllabe quand les mesures les ont', () => {
	const { source } = sheetFromLyrics(SONG, WORDS.replace('Le matin vient', '[Bm]Le ma[D]tin [G]vi[A]ent'))
	assert.match(source, /\|\[Bm\]Le ma\|\[D\]tin \|\[G\]vi\|\[A\]ent/)
	// Un accord que la prise n'a pas : la ligne va sous ses mesures, avec les accords entendus.
	const other = sheetFromLyrics(SONG, WORDS.replace('Le matin vient', '[Bm]Le ma[C]tin vient')).source
	assert.match(other, /\|\[Bm\] \|\[D\] \|\[G\] \|\[A\]\nLe matin vient/)
})

test('une ligne ne déborde jamais sur deux sections', () => {
	const cut = gridOf([...VERSE, ...CHORUS], [[0, 'Couplet'], [3, 'Refrain'], [10, 'Pont']])
	const { source } = sheetFromLyrics(cut, 'une ligne\nune autre\nla suite\net la fin')
	const sheet = readMeasuredSheet([{ label: '', source }])
	assert.equal(sheet.bars.length, 16)
	assert.deepEqual(sheet.beats, played(cut.bars.map(beatsOf)))
})

test('trop de lignes pour les mesures : la grille seule, sans rien perdre du compte', () => {
	const short = gridOf(['Bm', 'D'], [[0, 'Couplet']])
	const { source, placed, total } = sheetFromLyrics(short, 'un\ndeux\ntrois')
	assert.deepEqual([placed, total], [0, 3])
	assert.equal(readMeasuredSheet([{ label: '', source }]).bars.length, 2)
	assert.equal(sheetFromLyrics(short, '').placed, 0)
})
