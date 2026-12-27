// Le texte des e-mails. Sans base ni configuration : ce module se teste seul.

export type EmailContent = { subject: string; text: string; html: string }

function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/**
 * Un message court : des paragraphes, au plus un bouton, et la version texte qui dit la même
 * chose. Aucune image ni ressource distante : rien ne signale l'ouverture, et rien n'est bloqué.
 */
function compose(subject: string, nickname: string | null, before: string[], action?: { label: string; url: string }, after: string[] = []): EmailContent {
	const hello = nickname ? `Bonjour ${nickname},` : 'Bonjour,'
	const text = [hello, ...before, ...(action ? [`${action.label} :\n${action.url}`] : []), ...after, 'BandStash'].join('\n\n')

	const paragraph = (value: string) => `<p style="margin:0 0 16px">${escapeHtml(value)}</p>`
	const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#f6f3ef">
<div style="max-width:520px;margin:0 auto;padding:24px;background:#fff;border-radius:12px;font:16px/1.5 system-ui,sans-serif;color:#2b2130">
${[hello, ...before].map(paragraph).join('\n')}
${action ? `<p style="margin:0 0 16px"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#351e38;color:#fff;text-decoration:none;font-weight:600">${escapeHtml(action.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#6b6070">Si le bouton ne marche pas, copie cette adresse dans ton navigateur :<br><span style="word-break:break-all">${escapeHtml(action.url)}</span></p>` : ''}
${after.map(paragraph).join('\n')}
<p style="margin:0;color:#6b6070">BandStash</p>
</div></body></html>`
	return { subject, text, html }
}

export function verifyAddressEmail(nickname: string, url: string): EmailContent {
	return compose(
		'Confirme ton adresse e-mail',
		nickname,
		['Confirme cette adresse pour la relier à ton compte BandStash.'],
		{ label: 'Confirmer mon adresse', url },
		["Ce lien est valable 24 heures. Si tu n'as rien demandé, ignore ce message : rien ne changera."]
	)
}

/** À une adresse déjà reliée ailleurs : à l'écran, rien ne le dit à qui l'a saisie. */
export function addressTakenEmail(nickname: string): EmailContent {
	return compose('Ton adresse e-mail est déjà utilisée', nickname, [
		"Quelqu'un a voulu relier cette adresse à un autre compte BandStash. Elle l'est déjà au tien, et rien n'a changé.",
		"Si c'était toi, retire-la d'abord de ce compte, dans « Mon profil ». Sinon, tu n'as rien à faire."
	])
}

/** À l'ancienne adresse : c'est par elle que le propriétaire apprend un changement qu'il n'a pas fait. */
export function addressChangedEmail(nickname: string, contact: string): EmailContent {
	return compose('Ton adresse e-mail a changé', nickname, [
		"Cette adresse n'est plus reliée à ton compte BandStash.",
		`Si ce n'est pas toi, change tout de suite ton mot de passe et écris-nous à ${contact}.`
	])
}

export function resetPasswordEmail(nickname: string, url: string, minutes: number): EmailContent {
	return compose(
		'Choisis un nouveau mot de passe',
		nickname,
		[`Voici de quoi choisir un nouveau mot de passe BandStash. Ton pseudo pour te connecter : ${nickname}`],
		{ label: 'Choisir un mot de passe', url },
		[`Ce lien est valable ${minutes} minutes et ne sert qu'une fois. Si tu n'as rien demandé, ignore ce message : ton mot de passe ne change pas.`]
	)
}

/** Après tout changement, d'où qu'il vienne : c'est ainsi qu'on apprend celui qu'on n'a pas fait. */
export function passwordChangedEmail(nickname: string, contact: string): EmailContent {
	return compose('Ton mot de passe a changé', nickname, [
		"Le mot de passe de ton compte BandStash vient d'être changé. Les appareils qui y étaient connectés ne le sont plus.",
		`Si ce n'est pas toi, ni un administrateur à ta demande, choisis-en un autre avec « Mot de passe oublié ? » sur la page de connexion, et écris-nous à ${contact}.`
	])
}

/** À une personne qui n'a peut-être rien à voir avec BandStash : dire qui l'invite, et ce que devient son adresse. */
export function groupInvitationEmail(inviter: string, group: string, role: 'admin' | 'member', url: string, days: number): EmailContent {
	return compose(
		`${inviter} t'invite à rejoindre ${group}`,
		null,
		[
			`${inviter} t'invite à rejoindre le groupe ${group}${role === 'admin' ? ', pour en être administrateur,' : ''} sur BandStash.`,
			'BandStash est un espace privé pour partager les enregistrements de répétition, les morceaux et les dates du groupe.'
		],
		{ label: "Voir l'invitation", url },
		[
			`Ce lien est valable ${days} jours et ne sert qu'une fois.`,
			"Ton adresse n'a servi qu'à t'envoyer cette invitation. Sans réponse de ta part, elle sera effacée : tu peux ignorer ce message."
		]
	)
}
