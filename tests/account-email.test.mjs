import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseEmailAddress } from '../src/lib/email-address.ts'
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, newPasswordError } from '../src/lib/password.ts'
import { addressChangedEmail, addressTakenEmail, groupInvitationEmail, passwordChangedEmail, resetPasswordEmail, verifyAddressEmail } from '../src/lib/server/email-templates.ts'

test('une adresse ordinaire est gardée telle quelle, sans ses espaces', () => {
	for (const ok of ['a@b.fr', 'prenom.nom+groupe@sous.domaine.example', 'Lea@Exemple.FR', 'élise@exemple.fr'])
		assert.equal(parseEmailAddress(`  ${ok} `), ok)
})

test('une saisie ne désigne jamais deux destinataires ni un nom', () => {
	for (const bad of [
		'', 'a', 'a@b', '@b.fr', 'a@.fr', 'a@b..fr', 'a@b.fr,c@d.fr', 'a@b.fr;c@d.fr', 'a b@c.fr', 'a@b@c.fr',
		'Léa <a@b.fr>', '"a"@b.fr', 'a@b.fr\nBcc: c@d.fr', `${'a'.repeat(65)}@b.fr`, `a@${'b'.repeat(260)}.fr`, null, 12
	]) assert.equal(parseEmailAddress(bad), null, String(bad))
})

test('longueur d\'un nouveau mot de passe', () => {
	assert.match(newPasswordError('x'.repeat(MIN_PASSWORD_LENGTH - 1)), /12 caractères/)
	assert.equal(newPasswordError('x'.repeat(MIN_PASSWORD_LENGTH)), null)
	assert.equal(newPasswordError('x'.repeat(MAX_PASSWORD_LENGTH)), null)
	assert.ok(newPasswordError('x'.repeat(MAX_PASSWORD_LENGTH + 1)))
	assert.ok(newPasswordError(null))
})

test('le lien est dans les deux versions, le pseudo ne devient jamais du HTML', () => {
	const url = 'https://exemple.fr/verifier-email/abc'
	const mail = verifyAddressEmail('<img src=x>', url)
	assert.ok(mail.text.includes(url) && mail.html.includes(`href="${url}"`))
	assert.ok(!mail.html.includes('<img'))
	assert.ok(mail.html.includes('&#60;img'))
})

test('un avertissement ne porte aucun lien à suivre', () => {
	for (const mail of [addressTakenEmail('Léa'), addressChangedEmail('Léa', 'contact@exemple.fr'), passwordChangedEmail('Léa', 'contact@exemple.fr')]) {
		assert.ok(!/https?:|href=/.test(mail.text + mail.html))
	}
})

test('le lien « mot de passe oublié » dit son délai et le pseudo pour se connecter', () => {
	const url = 'https://exemple.fr/reinitialiser/abc'
	const mail = resetPasswordEmail('Léa', url, 30)
	assert.ok(mail.text.includes(url) && mail.html.includes(`href="${url}"`))
	assert.match(mail.text, /30 minutes/)
	assert.match(mail.text, /Ton pseudo pour te connecter : Léa/)
})

test('une invitation dit qui invite, où, et ne met rien en HTML', () => {
	const url = 'https://exemple.fr/invitation/abc'
	const mail = groupInvitationEmail('Léa', '<b>Brume</b>', 'member', url, 7)
	assert.ok(mail.text.includes(url) && mail.html.includes(`href="${url}"`))
	assert.match(mail.text, /Léa t'invite/)
	assert.match(mail.text, /7 jours/)
	assert.ok(!mail.html.includes('<b>Brume'))
	assert.ok(!/administrateur/.test(mail.text))
	assert.match(groupInvitationEmail('Léa', 'Brume', 'admin', url, 7).text, /administrateur/)
})
