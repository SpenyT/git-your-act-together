<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { labelName } from '#lib/labels.js';
	import Tooltip from './Tooltip.svelte';

	// A label: its colour and its name, written out (colours are user-chosen and may collide). A long name ends in an
	// ellipsis; the tooltip then has the whole name, with the note when there is one.
	let { label }: { label: Pick<Row<'labels'>, 'key' | 'name' | 'color' | 'note'> } = $props();
	const name = $derived(labelName(label));
	/** Past this many characters the chip cuts the name short (the .nm width below). */
	const SHOWN = 16;
</script>

{#snippet chip()}
	<span class="lb"><i style="background: {label.color}"></i><span class="nm">{name}</span></span>
{/snippet}

{#if label.note || name.length > SHOWN}
	<Tooltip>
		{#snippet tip()}
			<div class="h"><i class="sw round" style="background: {label.color}"></i>{name}</div>
			{#if label.note}<div class="sub">{label.note}</div>{/if}
		{/snippet}
		{@render chip()}
	</Tooltip>
{:else}
	{@render chip()}
{/if}

<style>
	.lb {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		padding: 1px 7px 1px 6px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--muted);
		font-size: 12px;
		white-space: nowrap;
	}
	.nm {
		max-width: 16ch;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	i {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}
</style>
