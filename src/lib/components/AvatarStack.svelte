<script lang="ts">
	import Avatar from './Avatar.svelte'

	// Des membres en pastilles qui se recouvrent. Avec un état (« tu viens ? »), une réponse se
	// lit au contour : plein pour présent, en tirets pour peut-être et sans réponse, éteint pour
	// absent. Décoratif : l'appelant écrit à côté ce que la pile montre.
	type Person = {
		user_id: number | null
		name: string
		avatar_version?: number | null
		state?: 'present' | 'maybe' | 'pending' | 'absent'
	}
	let { people, max = 5, size = '2rem' }: { people: Person[]; max?: number; size?: string } = $props()
	const STATE_LABELS = { present: 'présent', maybe: 'peut-être', pending: 'sans réponse', absent: 'absent' }
</script>

{#if people.length}
	<span class="stack">
		{#each people.slice(0, max) as person}
			<span class="person {person.state ?? 'plain'}" title={person.state ? `${person.name} : ${STATE_LABELS[person.state]}` : person.name}>
				<Avatar userId={person.user_id} name={person.name} version={person.avatar_version} {size} />
			</span>
		{/each}
		{#if people.length > max}<span class="more">+{people.length - max}</span>{/if}
	</span>
{/if}

<style>
	/* Le contour prend la couleur du fond où la pile est posée (`--stack-ring`). De petites
	   pastilles se recouvrent moins (`--stack-overlap`), sans quoi leurs initiales sont rognées. */
	.stack { display: inline-flex; align-items: center; flex-shrink: 0; }
	.person { position: relative; display: inline-flex; border-radius: 50%; text-shadow: none; box-shadow: 0 0 0 2px var(--stack-ring, var(--color-bg)); }
	.person + .person { margin-left: calc(-1 * var(--stack-overlap, .4rem)); }
	.plain:nth-child(3n + 2) { --avatar-bg: var(--color-green-light); --avatar-fg: var(--color-repertoire-text); }
	.plain:nth-child(3n) { --avatar-bg: var(--color-purple-light); --avatar-fg: var(--color-purple); }
	.maybe, .pending { box-shadow: none; outline: 2px dashed color-mix(in srgb, currentColor 70%, transparent); outline-offset: -1px; }
	.maybe :global(.avatar) { opacity: .75; }
	.pending { --avatar-bg: transparent; --avatar-fg: currentColor; }
	.pending :global(.avatar) { opacity: .7; }
	.absent { box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 33%, transparent); }
	.absent :global(.avatar) { opacity: .4; filter: grayscale(1); }
	.more { margin-left: .4rem; font-size: var(--text-sm); }
</style>
