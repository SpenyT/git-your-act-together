<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { labelName } from '#lib/labels.js';
	import Tooltip from './Tooltip.svelte';

	// A label: its colour and its name, written out (colours are user-chosen and may collide). Its note, when it has one, is the tooltip.
	let { label }: { label: Pick<Row<'labels'>, 'key' | 'name' | 'color' | 'note'> } = $props();
</script>

{#snippet chip()}
	<span class="lb"><i style="background: {label.color}"></i>{labelName(label)}</span>
{/snippet}

{#if label.note}
	<Tooltip>
		{#snippet tip()}
			<div class="h"><i class="sw round" style="background: {label.color}"></i>{labelName(label)}</div>
			<div class="sub">{label.note}</div>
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
	i {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}
</style>
