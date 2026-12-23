import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, calendarDayUrl, calendarOrigin, calendarUrl, dayForKey, daysBetween, gridRange, isDay, parseCalendarView, periodLabel, periodRange, placeOnDay, sessionUrl, shiftPeriod, slotTime } from '../src/lib/calendar-period.ts'

const at = (start_time, duration_min = null) => ({ start_time, duration_min })
const lanes = (items) => placeOnDay(items).map((p) => [p.item.start_time, p.lane, p.lanes])

test('la semaine va du lundi au lundi suivant, à cheval sur deux années', () => {
	assert.deepEqual(periodRange('semaine', '2026-12-31'), { from: '2026-12-28', to: '2027-01-04' })
	assert.deepEqual(periodRange('semaine', '2026-12-27'), { from: '2026-12-21', to: '2026-12-28' })
	assert.deepEqual(periodRange('semaine', '2026-12-28'), { from: '2026-12-28', to: '2027-01-04' })
	assert.equal(daysBetween('2026-12-28', '2027-01-04').length, 7)
})

test('mois et jour, décembre et février compris', () => {
	assert.deepEqual(periodRange('mois', '2026-12-15'), { from: '2026-12-01', to: '2027-01-01' })
	assert.deepEqual(periodRange('mois', '2028-02-29'), { from: '2028-02-01', to: '2028-03-01' })
	assert.deepEqual(periodRange('jour', '2026-12-31'), { from: '2026-12-31', to: '2027-01-01' })
})

test('précédent et suivant, sans sauter de mois ni buter sur l’heure d’été', () => {
	assert.equal(shiftPeriod('mois', '2026-01-31', 1), '2026-02-01')
	assert.equal(shiftPeriod('mois', '2026-01-31', -1), '2025-12-01')
	assert.equal(shiftPeriod('semaine', '2026-12-28', 1), '2027-01-04')
	assert.equal(shiftPeriod('jour', '2027-01-01', -1), '2026-12-31')
	assert.equal(addDays('2026-03-28', 2), '2026-03-30')
	assert.equal(addDays('2026-10-24', 2), '2026-10-26')
})

test('la grille du mois tient en semaines entières', () => {
	assert.deepEqual(gridRange('mois', '2026-12-15'), { from: '2026-11-30', to: '2027-01-04' })
	assert.deepEqual(gridRange('mois', '2027-02-10'), { from: '2027-02-01', to: '2027-03-01' })
	assert.deepEqual(gridRange('jour', '2026-12-15'), { from: '2026-12-15', to: '2026-12-16' })
})

test('au clavier, d’un jour, d’une semaine ou d’un mois à l’autre', () => {
	assert.equal(dayForKey('ArrowRight', '2026-12-31'), '2027-01-01')
	assert.equal(dayForKey('ArrowUp', '2027-01-03'), '2026-12-27')
	assert.equal(dayForKey('Home', '2026-12-24'), '2026-12-21')
	assert.equal(dayForKey('End', '2026-12-24'), '2026-12-27')
	assert.equal(dayForKey('PageDown', '2027-01-31'), '2027-02-28')
	assert.equal(dayForKey('PageUp', '2027-01-15'), '2026-12-15')
	assert.equal(dayForKey('Enter', '2027-01-15'), null)
})

test('adresses du calendrier, et origine d’une session', () => {
	assert.equal(calendarUrl('mois', '2026-12-24'), '/agenda?month=2026-12')
	assert.equal(calendarUrl('semaine', '2026-12-24'), '/agenda?vue=semaine&date=2026-12-24')
	assert.equal(calendarDayUrl('mois', '2026-12-24'), '/agenda?date=2026-12-24')
	assert.equal(calendarDayUrl('semaine', '2026-12-24'), '/agenda?vue=semaine&date=2026-12-24&ouvrir')
	assert.equal(calendarDayUrl('jour', '2026-12-24'), '/agenda?vue=jour&date=2026-12-24')
	assert.equal(sessionUrl(4, null), '/sessions/4')
	assert.equal(calendarOrigin(new URL(sessionUrl(4, 'semaine'), 'http://x')), 'semaine')
	assert.equal(calendarOrigin(new URL('http://x/sessions/4?depuis=ailleurs')), null)
})

test('libellés de période', () => {
	assert.equal(periodLabel('semaine', '2026-12-24'), '21 – 27 décembre 2026')
	assert.equal(periodLabel('semaine', '2026-12-31'), '28 déc. 2026 – 3 janv. 2027')
	assert.equal(periodLabel('semaine', '2026-12-01'), '30 nov. – 6 déc. 2026')
	assert.equal(periodLabel('jour', '2026-12-24'), 'jeu. 24 déc. 2026')
	assert.equal(periodLabel('mois', '2026-12-24'), 'décembre 2026')
})

test('une adresse invalide retombe sur le mois, un faux jour est refusé', () => {
	assert.equal(parseCalendarView('annee'), 'mois')
	assert.equal(parseCalendarView('jour'), 'jour')
	for (const bad of [null, '', '2026-02-31', '2026-13-01', '24/12/2026']) assert.equal(isDay(bad), false)
	assert.equal(isDay('2028-02-29'), true)
})

test('les dates qui se chevauchent se partagent la largeur, les autres la gardent', () => {
	assert.deepEqual(lanes([at('19:00', 120), at('20:00', 120), at('22:00', 60)]), [['19:00', 0, 2], ['20:00', 1, 2], ['22:00', 0, 1]])
	// La troisième reprend le couloir libéré par la première.
	assert.deepEqual(lanes([at('09:00', 60), at('09:30', 120), at('10:00', 60)]), [['09:00', 0, 2], ['09:30', 1, 2], ['10:00', 0, 2]])
})

test('durée absente, trop courte, ou qui passe minuit', () => {
	assert.deepEqual(placeOnDay([at('10:00'), at('12:00', 5), at('23:00', 180)]).map((p) => [p.top, p.height]), [[600, 60], [720, 30], [1380, 60]])
	assert.deepEqual(placeOnDay([at(null)]), [])
})

test('un créneau s’arrondit à la demi-heure en dessous', () => {
	assert.equal(slotTime(1184), '19:30')
	assert.equal(slotTime(-3), '00:00')
	assert.equal(slotTime(1440), '23:30')
})
