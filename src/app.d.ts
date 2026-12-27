// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Error {
			message: string
			// Posé quand le contenu visé appartient à un autre groupe de l'utilisateur et
			// que la requête ne permet pas de basculer d'office — voir group-scope.ts.
			switch_group?: { id: number; name: string }
		}
		interface Locals {
			user: {
				id: number
				nickname: string
				first_name: string | null
				last_name: string | null
				display_name_format: 'nickname' | 'first_name' | 'first_name_last_initial' | 'first_name_last_name'
				display_name: string
				/** Adresse vérifiée, `null` sans adresse. Au seul compte connecté : jamais celle d'un autre membre. */
				email: string | null
				/** Rôle effectif : `user` tant que le mode admin est éteint. C'est lui qui décide des droits. */
				role: 'user' | 'admin' | 'superadmin'
				/** Rôle du compte. Ne sert qu'à proposer le mode admin, jamais à autoriser. */
				granted_role: 'user' | 'admin' | 'superadmin'
				/** Fin du mode admin (ms), `null` s'il est éteint. */
				admin_until: number | null
				/** Version de la photo de profil (`avatarUrl`), `null` sans photo. */
				avatar_version: number | null
				current_group_id: number | null
				groups: { id: number; name: string; short_name: string | null; role: 'admin' | 'member'; logo_version: number | null }[]
			} | null
		}
		interface PageData {
			user?: {
				id: number
				nickname: string
				first_name: string | null
				last_name: string | null
				display_name_format: 'nickname' | 'first_name' | 'first_name_last_initial' | 'first_name_last_name'
				display_name: string
				/** Adresse vérifiée, `null` sans adresse. Au seul compte connecté : jamais celle d'un autre membre. */
				email: string | null
				/** Rôle effectif : `user` tant que le mode admin est éteint. C'est lui qui décide des droits. */
				role: 'user' | 'admin' | 'superadmin'
				/** Rôle du compte. Ne sert qu'à proposer le mode admin, jamais à autoriser. */
				granted_role: 'user' | 'admin' | 'superadmin'
				/** Fin du mode admin (ms), `null` s'il est éteint. */
				admin_until: number | null
				/** Version de la photo de profil (`avatarUrl`), `null` sans photo. */
				avatar_version: number | null
				current_group_id: number | null
				groups: { id: number; name: string; short_name: string | null; role: 'admin' | 'member'; logo_version: number | null }[]
			} | null
			unread_notifications?: number
			unread_by_group?: Record<number, number>
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {}
