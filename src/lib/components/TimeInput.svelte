<script lang="ts">
	import { formatTimeTyping, parseTypedTime } from '$lib/event-time'

	// Une heure qui se tape : « 1930 » s'écrit « 19:30 ». Le sélecteur natif (`type="time"`)
	// oblige, au téléphone, à régler des roulettes ou un cadran.
	let { value = $bindable(''), example = '19:30', disabled = false, oncommit }: {
		/** « HH:MM », ou vide. */
		value: string
		example?: string
		disabled?: boolean
		/** À la sortie du champ. */
		oncommit?: () => void
	} = $props()

	// Ce qu'on est en train d'écrire. Il s'efface devant une valeur posée d'ailleurs (pastille).
	let typing = $state<string | null>(null)
	const shown = $derived(typing !== null && (parseTypedTime(typing) ?? '') === value ? typing : value)
	const invalid = $derived(parseTypedTime(shown) === null)

	let input: HTMLInputElement | undefined = $state()
	let left = $state(false)
	$effect(() => input?.setCustomValidity(invalid ? 'Heure à écrire comme 19:30.' : ''))

	function type(event: Event & { currentTarget: HTMLInputElement }) {
		const field = event.currentTarget
		// En effaçant, on ne remet pas le « : » que l'on vient d'enlever.
		const erasing = event instanceof InputEvent && event.inputType.startsWith('delete')
		const text = erasing ? field.value : formatTimeTyping(field.value)
		if (field.value !== text) field.value = text
		left = false
		typing = text
		value = parseTypedTime(text) ?? ''
	}

	function commit() {
		// Une saisie illisible reste affichée, pour être corrigée.
		if (!invalid) typing = null
		left = true
		oncommit?.()
	}
</script>

<input
	bind:this={input}
	class="form-input"
	class:invalid={invalid && left}
	type="text"
	inputmode="numeric"
	autocomplete="off"
	placeholder="ex : {example}"
	aria-invalid={invalid && left}
	value={shown}
	{disabled}
	oninput={type}
	onfocus={(e) => e.currentTarget.select()}
	onblur={commit}
/>

<style>
	input { width: 100%; min-width: 0; font-variant-numeric: tabular-nums; }
	.invalid { border-color: var(--color-error); }
</style>
