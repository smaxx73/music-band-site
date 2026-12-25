/**
 * Limite des essais répétés (connexion, mot de passe actuel) sur une fenêtre de temps.
 *
 * En mémoire : l'application tourne dans un seul processus, et repartir de zéro à un
 * déploiement ne donne que quelques essais de plus. Rien n'est écrit en base.
 */
export class AttemptLimiter {
	private entries = new Map<string, { count: number; resetAt: number }>()
	private max: number
	private windowMs: number
	private maxKeys: number

	constructor(max: number, windowMs: number, maxKeys = 5000) {
		this.max = max
		this.windowMs = windowMs
		this.maxKeys = maxKeys
	}

	/** Temps à attendre avant un nouvel essai, en ms ; 0 = permis. */
	waitMs(key: string, now = Date.now()): number {
		const entry = this.entries.get(key)
		if (!entry || entry.resetAt <= now || entry.count < this.max) return 0
		return entry.resetAt - now
	}

	/**
	 * Compte un essai AVANT de vérifier le mot de passe : compté après, cent requêtes
	 * lancées ensemble passeraient toutes. Un essai réussi se rend par `release`.
	 */
	take(key: string, now = Date.now()): void {
		const entry = this.entries.get(key)
		if (entry && entry.resetAt > now) {
			entry.count += 1
			return
		}
		this.entries.delete(key)
		this.makeRoom(now)
		this.entries.set(key, { count: 1, resetAt: now + this.windowMs })
	}

	/** Rend un essai : le bon mot de passe n'en était pas un de trop. */
	release(key: string): void {
		const entry = this.entries.get(key)
		if (!entry) return
		entry.count -= 1
		if (entry.count <= 0) this.entries.delete(key)
	}

	/** Oublie tous les essais d'une clé. */
	clear(key: string): void {
		this.entries.delete(key)
	}

	get size(): number {
		return this.entries.size
	}

	/** Des clés inventées à la chaîne ne doivent pas remplir la mémoire. */
	private makeRoom(now: number): void {
		if (this.entries.size < this.maxKeys) return
		for (const [key, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(key)
		for (const key of this.entries.keys()) {
			if (this.entries.size < this.maxKeys) break
			this.entries.delete(key)
		}
	}
}

/** « 1 minute », « 12 minutes » : arrondi au-dessus, pour ne pas inviter trop tôt. */
export function formatWait(ms: number): string {
	const minutes = Math.max(1, Math.ceil(ms / 60_000))
	return minutes === 1 ? '1 minute' : `${minutes} minutes`
}
