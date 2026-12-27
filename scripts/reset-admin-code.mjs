#!/usr/bin/env node
/**
 * Dernier recours : téléphone et codes de secours perdus, ou AUTH_SECRET changé. Délie
 * l'application d'un admin, qui en reliera une autre avec son mot de passe.
 * Usage : node scripts/reset-admin-code.mjs --nickname=Alice
 */
import postgres from 'postgres'

const nickname = process.argv.slice(2).join(' ').match(/^--nickname=(.+)$/)?.[1].trim()
if (!nickname) {
	console.error('Usage : node scripts/reset-admin-code.mjs --nickname=<pseudo>')
	process.exit(1)
}
if (!process.env.DATABASE_URL) {
	console.error('Erreur : DATABASE_URL non défini.')
	process.exit(1)
}

const sql = postgres(process.env.DATABASE_URL, { ssl: false })
try {
	const removed = await sql`
		DELETE FROM admin_second_factors f USING users u
		WHERE u.id = f.user_id AND u.nickname = ${nickname}
		RETURNING u.nickname
	`
	if (removed.length) console.log(`Application déliée pour ${nickname}. Il faut en relier une autre sans tarder.`)
	else {
		console.error(`Aucune application reliée pour « ${nickname} ».`)
		process.exitCode = 1
	}
} finally {
	await sql.end()
}
