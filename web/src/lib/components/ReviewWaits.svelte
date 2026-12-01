<script lang="ts">
	// What an imported row or subtask waits for: a chip for each (× drops it) and a menu to add another.
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';

	let {
		after,
		options,
		titleOf,
		onadd,
		onremove
	}: {
		after: string[];
		/** What could be added: a value to hand back, how to show it, and the group it is listed under. */
		options: { value: string; label: string; group?: string }[];
		titleOf: (ref: string) => string;
		onadd: (value: string) => void;
		onremove: (ref: string) => void;
	} = $props();

	let pick = $state('');
</script>

<span class="waits">
	{#each after as a (a)}
		<span class="chip">
			{m.imp_after({ title: titleOf(a) })}
			<button type="button" class="x" aria-label={m.imp_wait_remove({ title: titleOf(a) })} onclick={() => onremove(a)}><Icon name="x" size={12} /></button>
		</span>
	{/each}
	{#if options.length}
		<span class="add">
			<Select
				bind:value={pick}
				ariaLabel={m.imp_wait_add()}
				options={[{ value: '', label: m.imp_wait_add(), disabled: true }, ...options]}
				onchange={(v) => {
					onadd(v);
					pick = '';
				}}
			/>
		</span>
	{/if}
</span>

<style>
	.waits {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 4px 2px 9px;
		border-radius: 999px;
		background: var(--accent-wash);
		color: var(--accent-text);
		font-size: 12.5px;
	}
	.x {
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.x:hover {
		background: color-mix(in srgb, var(--accent-text) 18%, transparent);
	}
	.add {
		width: 190px;
		max-width: 100%;
	}
	.add :global(button.input) {
		min-height: 28px;
		padding: 2px 26px 2px 10px;
		font-size: 12.5px;
		color: var(--muted);
	}
</style>
