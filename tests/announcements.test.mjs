import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eligibleAnnouncements, nextAnnouncement } from '../src/lib/server/announcement-rules.ts'

const profile = {
	id: 'profil', message: 'Profil', link: { href: '/profile#informations', label: 'Compléter' },
	since: '2026-12-20', until: '2026-12-31', appliesTo: user => !user.first_name
}
const news = { id: 'news', message: 'Nouveauté', since: '2026-12-20', news: true }

test('annonces ciblées, bornes incluses et page de destination exclue', () => {
	const eligible = (day, user = {}, path = '/') => eligibleAnnouncements([profile], user, path, day)
	assert.deepEqual(eligible('2026-12-19'), [])
	assert.deepEqual(eligible('2026-12-20'), [profile])
	assert.deepEqual(eligible('2026-12-31'), [profile])
	assert.deepEqual(eligible('2027-01-01'), [])
	assert.deepEqual(eligible('2026-12-20', { first_name: 'Léa' }), [])
	assert.deepEqual(eligible('2026-12-20', {}, '/profile'), [])
})

test('priorité, fermeture par compte et projection des seuls champs publics', () => {
	const next = dismissed => nextAnnouncement([profile, news], { created_on: '2026-12-01', dismissed })
	assert.deepEqual(next([]), { id: 'profil', message: 'Profil', link: profile.link })
	assert.equal(next(['profil']).id, 'news')
	assert.equal(next(['profil', 'news']), null)
	assert.equal(next([]).id, 'profil')
})

test('une nouveauté épargne les nouveaux comptes sans masquer le conseil suivant', () => {
	for (const created_on of ['2026-12-20', '2026-12-21']) {
		assert.equal(nextAnnouncement([news, profile], { created_on, dismissed: [] }).id, 'profil')
	}
})
