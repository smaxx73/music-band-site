import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frequencyOf, midiNotes, pluck } from '../src/lib/chord-sound.ts'
import { classicShapes } from '../src/lib/guitar-positions.ts'
import { guitarEdit, guitarLine, guitarShape, hasGuitarLine, keyboardShape, keysOf, noShapes, readShape } from '../src/lib/chord-shapes.ts'
import { chordRows, isMeasured, lyricLines, parseChordPro } from '../src/lib/chordpro.ts'
import { gridToChordPro, lineText, readMeasuredSheet, sheetGrid } from '../src/lib/measured-sheet.ts'
import { beatAt, beatTimes, chordNamer, followTake, lineAt, placedLines, sheetLoss, timeOfBeat } from '../src/lib/practice.ts'
import { lossMessage, sheetGap } from '../src/lib/sheet-versions.ts'
import { blankGrid, meterFrom, partSpans, setBar, setPart } from '../src/lib/recording-grid.ts'
import { pitchOf } from '../src/lib/song-grid.ts'
import { playBar } from '../src/lib/takes-grid.ts'

const read = (source) => readMeasuredSheet([{ label: 'Feuille', source }])
const SONG = `{time: 4/4}
{define-guitar: Bm base-fret 2 frets x 1 3 3 2 1 fingers x 1 3 4 2 1}
{comment: Intro}
|[Bm] | |[D] |[G]

{start_of_verse: Couplet 1}
Le |[Bm]matin se lève | |[D]sur la |[G]ville
|[Bm] |[D]
Une ligne sans place précise
{end_of_verse}

{start_of_chorus}
|[G]On re|[Em]part |[C]main[D]tenant
{end_of_chorus}

{comment: Pont}
|[Em] |[Bm] |[Em] |[Bm]

{chorus}`

/** Une grille de prise : ces accords, une mesure chacun, à partir de `start` ms. */
function take(chords, { start = 1000, bpm = 120 } = {}) {
	const length = 4 * 60000 / bpm
	let grid = blankGrid(start + chords.length * length, start, bpm, meterFrom('4/4'))
	const lead = grid.bars.findIndex((bar) => bar.start_ms >= start - 1)
	chords.forEach((chord, i) => { const bar = grid.bars[lead + i]; if (bar) grid = playBar(grid, bar.id, [chord].flat().length === 1 ? Array(4).fill([chord].flat()[0]) : chord) })
	return grid
}
const PLAYED = ['Bm', 'Bm', 'D', 'G', 'Bm', 'Bm', 'D', 'G', 'Bm', 'D', 'G', 'Em', ['C', 'C', 'D', 'D'], 'Em', 'Bm', 'Em', 'Bm', 'G', 'Em', ['C', 'C', 'D', 'D']]

test('une feuille se lit en mesures, avec ses paroles et ses schémas', () => {
	const sheet = read(SONG)
	assert.deepEqual(sheet.errors, [])
	assert.deepEqual(sheet.sections.map((s) => [s.name, (s.to - s.from) / 4]), [['Intro', 4], ['Couplet 1', 6], ['Refrain', 3], ['Pont', 4], ['Refrain', 3]])
	assert.equal(sheet.beats.length, 80)
	assert.equal(sheet.bars.length, 20)
	const [first, second] = sheet.sections[1].lines
	assert.equal(first.pickup, 'Le ')
	assert.equal(lineText(first), 'Le matin se lève sur la ville')
	assert.equal(second.under, 'Une ligne sans place précise')
	// Le refrain rappelé porte les mêmes paroles, plus loin.
	assert.equal(lineText(sheet.sections[4].lines[0]), 'On repart maintenant')
	assert.equal(sheet.sections[4].lines[0].chords[0].at, sheet.sections[4].from)
	assert.deepEqual(sheet.beats.slice(48, 52), ['C', 'C', 'D', 'D'])
	assert.equal(guitarShape('Bm', sheet.shapes).base, 2)
})

test('les mesures changent de longueur, un accord réécrit tient plus longtemps', () => {
	const sheet = read('{time: 6/8}\n{comment: A}\n|[Am] |[F]\n{time: 3/4}\n|[C][C][G] |[N.C.]')
	assert.deepEqual(sheet.errors, [])
	assert.deepEqual(sheet.bars, [0, 2, 4, 7])
	assert.deepEqual(sheet.sections[0].lines[1].chords.map((c) => [c.symbol, c.beats]), [['C', 2], ['G', 1], ['N', 3]])
})

test('une feuille ordinaire n’est pas lue, une faute se dit avec sa ligne', () => {
	for (const source of ['[C]Bonjour [G]tout le monde', '|---3---|---5---|', 'la | la | la', '']) {
		assert.equal(isMeasured(source), false)
		assert.equal(read(source), null)
	}
	const sheet = read('{comment: A}\n|[Bm] |[Zut]\n[C]Sans barre\n{define-guitar: C frets 1 2 3}\n{time: quatre}\n{chorus}')
	assert.deepEqual(sheet.errors.map((e) => e.match(/^Ligne (\d)/)?.[1]), ['2', '3', '4', '5', '6'])
	// Les blocs sans barres ne comptent pas : on y garde ce qu'on veut.
	const two = readMeasuredSheet([{ label: 'Paroles', source: 'Bonjour' }, { label: 'Grille', source: '[Am] | [F]' }])
	assert.deepEqual([two.errors, two.sections[0].name, two.beats.length], [[], 'Grille', 8])
})

test('hors de l’écran « Jouer », les barres ne gênent pas la lecture', () => {
	assert.deepEqual(lyricLines(SONG).filter((l) => l.kind === 'lyrics').map((l) => l.text),
		['Le matin se lève sur la ville', 'Une ligne sans place précise', 'On repart maintenant'])
	const rows = chordRows(SONG).filter((r) => r.kind === 'chords')
	assert.deepEqual(rows[0].bars, [['Bm'], [], ['D'], ['G']])
	assert.ok(!parseChordPro(SONG).some((line) => line.kind === 'line' && line.source.includes('define')))
	// Une feuille sans mesures garde ses traits et ses rangées.
	assert.equal(lyricLines('a | b')[0].text, 'a | b')
	assert.equal(chordRows('[C]a [G]b')[0].bars, undefined)
})

test('une grille s’écrit dans ce format, et se relit pareille', () => {
	let grid = take(PLAYED, { start: 0 })
	for (const [bar, name] of [[1, 'Intro'], [5, 'Couplet'], [11, 'Refrain'], [14, 'Pont'], [18, 'Refrain']]) grid = setPart(grid, `b${bar}`, name)
	const text = gridToChordPro(grid)
	assert.match(text, /\{comment: Intro\}\n\|\[Bm\] \| \|\[D\] \|\[G\]\n/)
	// Le refrain identique n'est qu'un rappel.
	assert.equal(text.match(/\{chorus\}/g).length, 1)
	const sheet = read(text)
	assert.deepEqual(sheet.errors, [])
	assert.deepEqual(sheet.beats, PLAYED.flatMap((bar) => Array.isArray(bar) ? bar : Array(4).fill(bar)))
	assert.deepEqual(sheet.sections.map((s) => s.name), ['Intro', 'Couplet', 'Refrain', 'Pont', 'Refrain'])
	// Trois temps puis un, une mesure à deux temps, un passage libre.
	grid = playBar(grid, 'b2', ['Bm', 'Bm', 'Bm', 'A'])
	grid = setBar(grid, 'b3', { meter: meterFrom('2/4') })
	grid = setBar(grid, 'b4', { meter: null })
	const again = read(gridToChordPro(grid))
	assert.deepEqual(again.errors, [])
	assert.deepEqual(again.beats.slice(0, 14), ['Bm', 'Bm', 'Bm', 'Bm', 'Bm', 'Bm', 'Bm', 'A', 'D', 'D', 'Bm', 'Bm', 'Bm', 'Bm'])
	assert.deepEqual(read(gridToChordPro(take(['Am', 'F', 'C', 'G'], { start: 0 }))).beats.length, 16)
})

test('chaque temps de la feuille retrouve son instant dans la prise', () => {
	const sheet = read(SONG)
	const timing = followTake(sheet, take(PLAYED))
	assert.ok(timing.match > .95)
	assert.equal(timing.shift, 0)
	assert.deepEqual(timing.played, [true, true, true, true, true])
	timing.at.forEach((t, i) => assert.ok(Math.abs(t - (1000 + i * 500)) <= 2, `temps ${i} : ${t}`))
})

test('un pont sauté, un autre ton, un tempo compté à moitié', () => {
	const sheet = read(SONG)
	const cut = followTake(sheet, take([...PLAYED.slice(0, 13), ...PLAYED.slice(17)]))
	assert.deepEqual(cut.played, [true, true, true, false, true])
	assert.deepEqual(cut.loose, [false, false, false, false, false])
	// Joué, mais sans pulsation nette : la prise lui laisse son temps, elle ne l'a pas sauté.
	const whole = take(PLAYED)
	const free = followTake(sheet, { ...whole, bars: whole.bars.map((bar, i) => (i >= 13 && i < 17 ? { ...bar, meter: null } : bar)) })
	assert.deepEqual(free.played, [true, true, true, false, true])
	assert.deepEqual(free.loose, [false, false, false, true, false])
	const up = { Bm: 'C#m', D: 'E', G: 'A', Em: 'F#m', C: 'D' }
	const high = followTake(sheet, take(PLAYED.map((bar) => Array.isArray(bar) ? bar.map((c) => up[c]) : up[bar])))
	assert.equal(high.shift, 2)
	assert.ok(high.match > .95)
	// Deux mesures lues en une seule : les accords y tiennent deux temps.
	const beats = PLAYED.flatMap((bar) => Array.isArray(bar) ? bar : Array(4).fill(bar))
	const half = Array.from({ length: 10 }, (_, b) => [0, 2, 4, 6].map((k) => beats[b * 8 + k]))
	const slow = followTake(sheet, take(half, { bpm: 60 }))
	assert.ok(slow.match > .9, String(slow.match))
	assert.ok(Math.abs(slow.at[79] - (1000 + 79 * 500)) <= 510)
	assert.ok(followTake(sheet, take(Array(20).fill('Ab'))).match < .62)
})

test('les schémas : le doigté s’écrit, le clavier se déduit', () => {
	const shapes = noShapes()
	assert.equal(readShape('guitar', 'Bm(2) base-fret 7 frets 1 3 3 1 1 1 display Bm', shapes), null)
	assert.equal(guitarShape('Bm(2)', shapes).base, 7)
	assert.deepEqual(guitarShape('C', shapes).frets, [null, 3, 2, 0, 1, 0], 'sans schéma écrit, le classique')
	assert.equal(guitarShape('C7b9', shapes), null)
	assert.deepEqual([...keysOf('Bm', keyboardShape('Bm(2)', shapes)).keys()], [11, 14, 18])
	assert.equal(readShape('keyboard', 'G keys 4 7 12', shapes), null)
	assert.deepEqual([...keysOf('G', keyboardShape('G', shapes))], [[11, false], [14, false], [19, true]])
	assert.equal(keyboardShape('C7b13', shapes), null)
	for (const [kind, body] of [['guitar', 'C frets 1 2 3'], ['ukulele', 'C frets 0 0 0 3'], ['keyboard', 'C keys 40'], [undefined, 'H frets x x x x x x']])
		assert.equal(typeof readShape(kind, body, shapes), 'string')
})

test('les positions classiques font bien entendre leur accord', () => {
	const strings = [4, 9, 2, 7, 11, 4]
	const roots = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
	const kinds = ['', 'm', '7', 'm7', 'maj7', '5', 'sus2', 'sus4', '7sus4', '6', 'm6', 'add9', '9', 'dim', 'dim7', 'm7b5', 'aug']
	const names = [...roots.flatMap((root) => kinds.map((kind) => root + kind)), 'C/E', 'C/G', 'D/F#', 'D/A', 'G/B', 'G/D', 'A/C#', 'A/E', 'E/G#', 'F/C', 'Am/G']
	for (const name of names) {
		const shapes = classicShapes(name)
		assert.ok(shapes.length, name)
		const [chord, bass] = name.split('/')
		const wanted = keyboardShape(chord, noShapes()).keys.map((key) => key % 12)
		for (const { base, frets, fingers } of shapes) {
			const label = `${name} ${base} ${frets}`
			const heard = frets.flatMap((fret, i) => (fret === null ? [] : [(strings[i] + (fret ? fret + base - 1 : 0)) % 12]))
			const degrees = heard.map((note) => (note - pitchOf(chord) + 12) % 12)
			assert.equal(heard[0], pitchOf(bass ?? chord), `basse de ${label}`)
			assert.ok(degrees.every((degree) => wanted.includes(degree) || (bass && degree === (pitchOf(bass) - pitchOf(chord) + 12) % 12)), `note étrangère dans ${label}`)
			// Seule la quinte se laisse de côté.
			assert.ok(wanted.every((degree) => degree === 7 || degrees.includes(degree)), `note manquante dans ${label}`)
			assert.equal(readShape('guitar', guitarLine(chord, { base, frets, fingers }).slice(15, -1), noShapes()), null, label)
			assert.ok(frets.every((fret, i) => !!fret === (fingers[i] !== null)), `doigts de ${label}`)
			// Un doigt ne tient pas deux cases.
			for (const finger of [1, 2, 3, 4]) assert.ok(new Set(frets.filter((_, i) => fingers[i] === finger)).size <= 1, `doigt ${finger} de ${label}`)
		}
	}
	assert.deepEqual(classicShapes('Bm').map((shape) => shape.base), [2, 7])
	assert.deepEqual(classicShapes('Bmin'), classicShapes('Bm'))
	assert.deepEqual(classicShapes('C7b9'), [])
})

test('un schéma s’écrit dans la feuille, se remplace et se retire', () => {
	const apply = (source, symbol, line) => { const edit = guitarEdit(source, symbol, line); return edit ? source.slice(0, edit.from) + edit.text + source.slice(edit.to) : source }
	const [open] = classicShapes('G')
	const line = guitarLine('G', open)
	assert.equal(line, '{define-guitar: G frets 3 2 0 0 0 3 fingers 2 1 x x x 3}')
	assert.equal(guitarLine('Bm(2)', { base: 7, frets: [1, 3, 3, 1, 1, 1], fingers: null }, 'Bm'), '{define-guitar: Bm(2) base-fret 7 frets 1 3 3 1 1 1 display Bm}')
	const song = '{title: X}\n{time: 4/4}\n\n{comment: A}\n|[G]a |[Bm]b'
	const once = apply(song, 'G', line)
	assert.equal(once, `{title: X}\n{time: 4/4}\n${line}\n\n{comment: A}\n|[G]a |[Bm]b`)
	assert.ok(hasGuitarLine(once, 'G') && !hasGuitarLine(once, 'Bm'))
	assert.equal(apply(once, 'G', null), song)
	assert.equal(apply('|[G]a', 'G', line), `${line}\n|[G]a`)
	assert.equal(apply('{define: Bm frets x x x x x x}\n|[G]a', 'G', line), `{define: Bm frets x x x x x x}\n${line}\n|[G]a`)
	// Un schéma de clavier du même accord n'est pas touché ; un doublon ne reste pas.
	const twice = '{define: G keys 0 4 7}\n{define-guitar: Sol frets 3 2 0 0 3 3}\n# gardé\n{define: G frets 3 2 0 0 0 3}\n|[G]a'
	assert.equal(apply(twice, 'G', line), `{define: G keys 0 4 7}\n# gardé\n${line}\n|[G]a`)
	assert.equal(apply(twice, 'G', null), '{define: G keys 0 4 7}\n# gardé\n|[G]a')
	assert.equal(guitarEdit(song, 'G', null), null)
})

test('une position s’entend : ses notes, et des cordes justes', () => {
	assert.deepEqual(midiNotes(classicShapes('G')[0]), [43, 47, 50, 55, 59, 67])
	assert.deepEqual(midiNotes(classicShapes('Bm')[0]), [47, 54, 59, 62, 66])
	assert.deepEqual(midiNotes({ base: 5, frets: [null, 0, null, 1, null, null] }), [45, 60])
	assert.equal(frequencyOf(69), 440)
	const rate = 48000
	for (const note of [40, 52, 64, 76, 83]) {
		const wanted = frequencyOf(note)
		const sound = pluck(wanted, rate, 1.5)
		// La phase du fondamental, à une demi-seconde d'écart, dit la fréquence réelle.
		const phase = (from) => {
			let re = 0, im = 0
			for (let n = 0; n < 9600; n++) {
				const angle = (2 * Math.PI * wanted * (from + n)) / rate
				const window = 1 - Math.cos((2 * Math.PI * n) / 9600)
				re += sound[from + n] * window * Math.cos(angle)
				im -= sound[from + n] * window * Math.sin(angle)
			}
			return Math.atan2(im, re)
		}
		const turn = (phase(9600) - phase(4800)) / (2 * Math.PI)
		const heard = wanted + (turn - Math.round(turn)) * 10
		const cents = 1200 * Math.log2(heard / wanted)
		assert.ok(Math.abs(cents) < 4, `${note} : ${cents.toFixed(1)} cents`)
		assert.ok(sound.every((value) => Math.abs(value) <= 1), 'sans saturer')
	}
})

test('ce qu’un enregistrement ferait perdre à « Jouer »', () => {
	const read = (source) => readMeasuredSheet([{ label: 'x', source }])
	const verse = '|[C] |[Am] |[F] |[G]\n|[C] |[Am] |[Dm] |[G]'
	const chorus = '|[F] |[G] |[Em] |[Am]\n|[F] |[G] |[C] |[E]'
	const song = `{comment: Couplet}\n${verse}\n{comment: Refrain}\n${chorus}`
	const before = read(song)
	const grid = blankGrid(34000, 0, 120, { numerator: 4, denominator: 4 })
	const played = { ...grid, bars: grid.bars.slice(0, 16).map((bar, i) => ({ ...bar, chords: [{ ...bar.chords[0], pulse: 0, symbol: before.beats[i * 4] }] })) }
	const timing = (sheet) => followTake(sheet, played)
	const loss = (after) => sheetLoss(before, after, { take: 3, before: timing(before), after: after ? timing(after) : null })
	assert.ok(timing(before).covered > .95, String(timing(before).covered))
	assert.equal(loss(before), null)
	// Un accord corrigé, des paroles posées : rien à demander.
	assert.equal(loss(read(song.replace('[Dm]', '[F]'))), null)
	// Un refrain effacé : la ressemblance de ce qui reste ne le dirait pas.
	const cut = loss(read(`{comment: Couplet}\n${verse}`))
	assert.deepEqual(cut.bars, { before: 16, after: 8 })
	assert.ok(cut.take.after < .6)
	assert.match(lossMessage(cut), /contre \d+ % avant\. Elle compte 8 mesures au lieu de 16\./)
	const faulty = loss(read(song.replace('[Dm]', '[Zut]')))
	assert.equal(faulty.faults, 1)
	assert.equal(loss(null).unmeasured, true)
	// Elle ne suivait rien, ou aucune prise ne le dit : on enregistre sans question.
	assert.equal(sheetLoss(null, before, null), null)
	assert.equal(sheetLoss(before, read(`{comment: A}\n${verse}`), null), null)
})

test('deux versions d’une feuille se comparent par lignes', () => {
	const sheet = (text, label = 'A') => ({ manifest: [{ id: 1, type: 'chordpro', label }], contents: { 1: text } })
	assert.equal(sheetGap(sheet('a\nb\n\nc'), sheet('a\r\nb\r\nc')), 0)
	assert.equal(sheetGap(sheet('a\nb\nc'), sheet('a\nB\nc')), 1)
	assert.equal(sheetGap(sheet('a'), sheet('a\nb\nc', 'B')), 3)
	assert.equal(sheetGap(sheet('a\nb'), sheet('b\na')), 1, 'l’ordre compte')
})

test('une feuille se montre en grille', () => {
	const sheet = read('{start_of_chorus: Refrain}\n|[Bm]Le matin | se |[D][G]lève\n{end_of_chorus}\n{time: 3/4}\n{comment: Pont}\n|[Em(2)]\n{chorus}\n{define-guitar: Em(2) base-fret 7 frets x 1 3 3 2 1 display Em}')
	assert.deepEqual(sheet.errors, [])
	const grid = sheetGrid(sheet, (symbol) => sheet.shapes.names[symbol] ?? symbol)
	assert.deepEqual(grid.bars.map((bar) => bar.chords.map((chord) => chord.symbol).join(' ')), ['Bm', 'Bm', 'D G', 'Em', 'Bm', 'Bm', 'D G'])
	// Le refrain rappelé garde sa mesure à lui.
	assert.deepEqual(grid.bars.map((bar) => bar.meter.numerator), [4, 4, 4, 3, 4, 4, 4])
	assert.deepEqual(partSpans(grid).map(({ label, first, last }) => [label, first, last]), [['Refrain', 0, 2], ['Pont', 3, 3], ['Refrain', 4, 6]])
})

test('un instant de la prise donne le temps, la ligne, et l’inverse', () => {
	const sheet = readMeasuredSheet([{ label: '', source: '{start_of_verse: Couplet}\n|[C]Un |[F]deux\n|[Bb]Trois |[C]quatre\n{end_of_verse}\n{comment: Fin}\n|[C] |[C]' }])
	// Les quatre premiers temps ne sont pas joués, ni la fin.
	const at = sheet.beats.map((_, i) => (i < 4 || i >= 16 ? null : i * 500))
	const times = beatTimes({ at })
	assert.equal(beatAt(times, 1.9), -1)
	assert.equal(beatAt(times, 2), 4)
	assert.equal(beatAt(times, 5.74), 11)
	assert.equal(beatAt(times, 60), 15)
	const lines = placedLines(sheet)
	assert.deepEqual([-1, 0, 7, 8, 15, 16].map((beat) => lineAt(lines, beat)), [-1, 0, 0, 1, 1, 2])
	assert.equal(timeOfBeat(sheet, times, 0), 2)
	assert.equal(timeOfBeat(sheet, times, 8), 4)
	// Une partie que la prise ne joue pas n'emprunte pas l'instant d'une autre.
	assert.equal(timeOfBeat(sheet, times, 16), null)
	assert.deepEqual(['Bb', 'C', null].map(chordNamer(sheet, 2)), ['C', 'D', null])
})
