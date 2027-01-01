import assert from 'node:assert/strict'
import test from 'node:test'
import {
	commentsText, concertsText, concertsTitle, datesText, dayText, fillDigits, groupsTitle, hasReview, inkAt, monthRange,
	musicText, nextText, playedText, reviewDay, reviewScenes, songText, typeCounts
} from '../src/lib/year-review.ts'
import { twoInks } from '../src/lib/two-inks.ts'

const months = (counts) => Array.from({ length: 12 }, (_, m) => Array(counts[m + 1] ?? 0).fill('repetition'))
const group = (name, dates, instruments = [], extract = null) => ({ id: name.length, name, dates, instruments, extract })
const photo = (id) => ({ id, url: `/p/${id}`, date: '2026-10-02' })

/** Une année bien remplie ; chaque test n'en change que ce qu'il regarde. */
const year = (changes = {}) => ({
	year: 2026, own: true, months: months({ 9: 11, 10: 13 }), first: '2026-09-01',
	groups: [group('Brume', 25, ['Piano'], 'Jimmy'), group('The Lambda', 9, ['Claviers'])],
	takes: 325, songs: 49, seconds: 66000,
	song: { title: 'Mysteries', group: 'Brume', cover: null, takes: 28, dates: 12, seconds: 3960 },
	concerts: [{ id: 1, title: 'A', date: '2026-04-22', group: 'The Lambda', photo: null }],
	bigDay: { date: '2026-11-11', type: 'studio', group: 'The Lambda', takes: 23, tie: null, photo: null, songs: [] },
	comments: { total: 148, takes: 78, anchored: 16 }, photos: [1, 2, 3, 4].map(photo), highlight: null, next: null, ...changes
})

test('une année pleine montre toutes les scènes, dans l’ordre', () => {
	assert.deepEqual(reviewScenes(year()), ['opening', 'dates', 'groups', 'music', 'song', 'concerts', 'day', 'comments', 'album', 'end'])
})

test('une scène qui n’a presque rien à dire est sautée', () => {
	const short = year({
		groups: [group('Brume', 2)], takes: 0, song: { ...year().song, takes: 2 }, concerts: [], bigDay: { ...year().bigDay, takes: 7 },
		comments: { total: 9, takes: 3, anchored: 0 }, photos: [1, 2, 3].map(photo)
	})
	assert.deepEqual(reviewScenes(short), ['opening', 'dates', 'end'])
	// Un seul groupe : sa scène ne vaut que pour son extrait.
	assert.ok(reviewScenes(year({ groups: [group('Brume', 2, [], 'Jimmy')] })).includes('groups'))
})

test('sans présence notée, c’est l’année du groupe, et jamais « zéro »', () => {
	const scenes = reviewScenes(year({ own: false }))
	assert.ok(scenes.includes('band') && !scenes.includes('dates') && !scenes.includes('groups'))
	assert.match(songText(year({ own: false }), '1 h 06'), /^Votre morceau de l’année, avec Brume/)
	assert.equal(hasReview(year({ months: months({}) })), false)
})

test('le mois le plus rempli ne se dit que s’il l’est nettement', () => {
	assert.match(datesText(year()), /^Octobre .* 13 rendez-vous/)
	assert.match(datesText(year({ months: months({ 9: 5, 10: 5 }) })), /^La première de l’année\u00a0: le 1er\u00a0septembre\.$/)
	assert.match(datesText(year({ months: months({ 10: 3 }) })), /^La première/)
})

test('les dates et les mois s’accordent', () => {
	assert.equal(reviewDay('2026-11-11'), '11\u00a0novembre')
	assert.equal(monthRange(['2026-11-02', '2026-04-22']), 'd’avril à novembre')
	assert.equal(monthRange(['2026-09-02', '2026-10-22']), 'de septembre à octobre')
	assert.equal(monthRange(['2026-10-02', '2026-10-22']), 'en octobre')
	assert.deepEqual(typeCounts(year({ months: [['concert'], ['autre', 'autre'], ...months({}).slice(2)] })).map((t) => t.label), ['1 concert', '2 autres dates'])
})

test('les instruments se disent en français, même hors de la liste', () => {
	assert.equal(playedText(['Basse', 'Violon']), 'à la basse et au violon')
	assert.equal(playedText(['Bandonéon']), 'bandonéon')
	assert.equal(playedText([]), '')
	assert.equal(groupsTitle(year()), 'Deux groupes, deux rôles')
	assert.equal(groupsTitle(year({ groups: [group('A', 1, ['Piano']), group('B', 1, ['Piano'])] })), 'Deux groupes')
})

test('les phrases des autres scènes', () => {
	assert.match(musicText(year()), /26 vinyles/)
	assert.doesNotMatch(musicText(year({ seconds: 1800 })), /vinyle/)
	assert.match(songText(year(), '1 h 06'), /28 prises en 12 dates, et 1 h 06 passée dessus/)
	assert.match(songText(year(), '45 min'), /passées dessus/)
	const concert = (g) => ({ ...year().concerts[0], group: g })
	const three = year({ concerts: [concert('The Lambda'), concert('Réan'), concert('The Lambda')] })
	assert.equal(concertsTitle(three), 'Trois concerts')
	assert.equal(concertsText(three), 'Deux avec The Lambda, un avec Réan.')
	assert.equal(concertsText(year()), 'Avec The Lambda.')
	assert.match(dayText(year({ bigDay: { ...year().bigDay, tie: '2026-12-21' } })), /^23 prises en studio avec The Lambda\. Autant que le 21\u00a0décembre\.$/)
	assert.match(commentsText(year()), /16 visent/)
	assert.match(nextText(year({ next: { type: 'concert', group: 'Brume', date: '2027-01-28' } })), /concert avec Brume le\u00a028\u00a0janvier/)
})

test('chaque photo a sa place dans les chiffres, la plus parlante au pied du premier « 2 »', () => {
	for (const n of [4, 5, 17, 20, 24]) {
		const filled = fillDigits('2026', Array.from({ length: n }, (_, i) => i))
		assert.deepEqual(filled.flat().sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i))
		assert.ok(Math.max(...filled.map((d) => d.length)) - Math.min(...filled.map((d) => d.length)) <= 1)
		assert.equal(filled[0].at(-1), 0)
	}
	assert.equal(fillDigits('2026', Array.from({ length: 60 }, (_, i) => i)).flat().length, 24)
})

test('deux photos voisines n’ont jamais la même encre', () => {
	for (let digit = 0; digit < 4; digit++) for (let row = 0; row < 6; row++) {
		assert.notEqual(inkAt(digit, row), inkAt(digit, row + 1))
		assert.notEqual(inkAt(digit, row), inkAt(digit + 1, row))
	}
})

test('deux encres : du sombre au clair, et rien en dehors', () => {
	const w = 64, h = 16
	const rgba = new Uint8ClampedArray(4 * w * h)
	for (let i = 0; i < w * h; i++) rgba.fill((i % w) * 4, 4 * i, 4 * i + 3)
	const out = twoInks(rgba, w, h, ['#000000', '#FF8000'], 8)
	const mean = (from, to) => { let s = 0, n = 0; for (let i = 0; i < w * h; i++) if (i % w >= from && i % w < to) { s += out[4 * i]; n++ } return s / n }
	assert.ok(mean(0, 8) < 30 && mean(56, 64) > 200)
	assert.ok(out.every((v, i) => (i % 4 === 2 ? v === 0 : i % 4 === 3 ? v === 255 : true)))
	// Une photo unie ne fait pas de division par zéro.
	assert.ok(twoInks(new Uint8ClampedArray(64).fill(90), 4, 4, ['#000000', '#ffffff'], 8).every((v) => Number.isFinite(v)))
})
