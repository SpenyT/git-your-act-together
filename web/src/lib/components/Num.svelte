<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { expoOut } from 'svelte/easing';

	// A number that counts to its value on arrival and glides when it changes.
	let { value, format = (n: number) => String(Math.round(n)) }: { value: number; format?: (n: number) => string } =
		$props();

	const tween = new Tween(0, { easing: expoOut });
	$effect(() => {
		tween.set(value, { duration: prefersReducedMotion.current ? 0 : 900 });
	});
</script>

<span class="num">{format(tween.current)}</span>
