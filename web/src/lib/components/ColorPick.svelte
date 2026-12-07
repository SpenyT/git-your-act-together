<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { PALETTE } from '#lib/state/data.svelte.js';
	import Tooltip from '#lib/components/Tooltip.svelte';

	// The palette as swatches, plus any other colour. The value is lowercase "#rrggbb".
	let { value = $bindable() }: { value: string } = $props();
	const SWATCHES = PALETTE.map((c) => c.toLowerCase());
	const name = $props.id();
</script>

<fieldset>
	<legend class="label">{m.proj_color()}</legend>
	<div class="swatches">
		{#each SWATCHES as c (c)}
			<label class="sw" style="--c: {c}"><input type="radio" {name} value={c} bind:group={value} aria-label={c} /></label>
		{/each}
		<Tooltip text={m.proj_color_custom()}><label class="sw custom" class:on={!SWATCHES.includes(value)} style="--c: {value}"><input type="color" bind:value aria-label={m.proj_color_custom()} /></label></Tooltip>
	</div>
</fieldset>

<style>
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.sw {
		position: relative;
		width: 26px;
		height: 26px;
		border-radius: 7px;
		background: var(--c);
		cursor: pointer;
	}
	.sw input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.sw:has(input[type='radio']:checked),
	.sw.on,
	.sw:has(input:focus-visible) {
		outline: 2px solid var(--text);
		outline-offset: 2px;
	}
	.custom:not(.on) {
		background: conic-gradient(#f07ab0, #d9c27a, #3cc8c8, #6e8bff, #b18cff, #f07ab0);
	}
</style>
