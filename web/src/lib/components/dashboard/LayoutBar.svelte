<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Icon from '../Icon.svelte';

	/** The bar over the grid while Today is being arranged: cards that are off can be added back. */
	let {
		off,
		onadd,
		onreset,
		ondone
	}: { off: { id: string; name: string }[]; onadd: (id: string) => void; onreset: () => void; ondone: () => void } = $props();
</script>

<div class="bar" role="region" aria-label={m.layout_editing()}>
	<div class="what">
		<b>{m.layout_editing()}</b>
		<span class="hint">{m.layout_hint()}</span>
	</div>
	{#if off.length}
		<div class="tray" role="group" aria-label={m.layout_add()}>
			{#each off as c (c.id)}
				<button class="chip" onclick={() => onadd(c.id)}><Icon name="plus" size={14} />{c.name}</button>
			{/each}
		</div>
	{/if}
	<div class="end">
		<button class="btn" onclick={onreset}>{m.layout_reset()}</button>
		<button class="btn btn-primary" onclick={ondone}>{m.layout_done()}</button>
	</div>
</div>

<style>
	.bar {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 10px 16px;
		align-items: center;
		padding: 12px 14px;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		animation: drop 0.2s var(--ease-out-expo);
	}
	.what {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.hint {
		color: var(--muted);
		font-size: 13px;
	}
	.end {
		display: flex;
		gap: 8px;
		grid-row: 1;
		grid-column: 2;
	}
	.tray {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 28px;
		padding: 0 12px 0 9px;
		border: 1px dashed var(--line-strong);
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		font-size: 13px;
		cursor: pointer;
		transition:
			background-color 0.15s ease-out,
			color 0.15s ease-out,
			transform 0.15s var(--ease-out-expo);
	}
	.chip:hover {
		background: var(--hover);
		color: var(--text);
	}
	.chip:active {
		transform: scale(0.96);
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}
	@media (max-width: 640px) {
		.bar {
			grid-template-columns: 1fr;
		}
		.end {
			grid-row: auto;
			grid-column: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bar {
			animation: none;
		}
	}
</style>
