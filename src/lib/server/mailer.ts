import { dev } from '$app/environment'
import { env } from '$env/dynamic/private'
import { createTransport, type Transporter } from 'nodemailer'
import type { EmailContent } from './email-templates'

// Seul point d'envoi des e-mails, par SMTP. En dev, RIEN ne part, même configuré : la base y est
// souvent une copie de la prod, avec les vraies adresses. Le message s'affiche dans le terminal.

function settings() {
	const host = env.SMTP_HOST?.trim()
	const user = env.SMTP_USER?.trim()
	const pass = env.SMTP_PASSWORD?.trim()
	return host && user && pass ? { host, user, pass, port: Number(env.SMTP_PORT) || 465 } : null
}

/** Faux tant que SMTP_* manque au `.env` : l'écran ne propose alors rien qui échouerait. */
export function canSendMail(): boolean {
	return dev || settings() !== null
}

let transport: Transporter | null = null

/** Envoie, ou lève une erreur. À l'appelant de dire l'échec, ou de le journaliser. */
export async function sendMail(to: string, content: EmailContent): Promise<void> {
	if (dev) {
		console.log(`\n[e-mail non envoyé, mode dev]\nÀ : ${to}\nObjet : ${content.subject}\n\n${content.text}\n`)
		return
	}
	const smtp = settings()
	if (!smtp) throw new Error('SMTP_HOST, SMTP_USER et SMTP_PASSWORD doivent être définis.')
	transport ??= createTransport({
		host: smtp.host,
		port: smtp.port,
		// 465 : chiffré d'emblée. Sinon le chiffrement est négocié, et exigé.
		secure: smtp.port === 465,
		requireTLS: smtp.port !== 465,
		auth: { user: smtp.user, pass: smtp.pass },
		// Quelqu'un attend devant l'écran : mieux vaut échouer vite que tourner deux minutes.
		connectionTimeout: 10_000,
		greetingTimeout: 10_000,
		socketTimeout: 15_000
	})
	await transport.sendMail({
		from: { name: 'BandStash', address: smtp.user },
		// En objet et non en texte : la saisie ne peut pas ajouter de destinataire.
		to: { name: '', address: to },
		subject: content.subject,
		text: content.text,
		html: content.html,
		// Dit aux répondeurs automatiques de ne pas répondre.
		headers: { 'Auto-Submitted': 'auto-generated' }
	})
}

/** Pour un simple avertissement : son échec ne doit pas faire échouer le geste qu'il annonce. */
export function sendMailQuietly(to: string, content: EmailContent): void {
	sendMail(to, content).catch((err) => console.error('[mail]', mailErrorLabel(err)))
}

/** De quoi comprendre un échec dans les journaux, sans adresse ni contenu. */
export function mailErrorLabel(err: unknown): string {
	const { code, responseCode, command } = (err ?? {}) as { code?: string; responseCode?: number; command?: string }
	return [code ?? 'échec', responseCode, command].filter(Boolean).join(' ')
}
