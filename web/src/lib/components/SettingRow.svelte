<script lang="ts">
	// One line in a settings card: what it is and what it does on the left, its action on the right
	// (below on a phone). Cards stack these so every setting reads the same way.
	import type { Snippet } from 'svelte';

	let { title, hint, children }: { title: string; hint?: string; children: Snippet } = $props();
</script>

<div class="row">
	<div class="txt">
		<h3 class="t">{title}</h3>
		{#if hint}<span class="h">{hint}</span>{/if}
	</div>
	<div class="act">{@render children()}</div>
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px 20px;
		padding: 14px 0;
		border-top: 1px solid var(--line);
	}
	.txt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.t {
		margin: 0;
		font-size: 14px;
		font-weight: 500;
	}
	.h {
		font-size: 13px;
		line-height: 1.45;
		color: var(--muted);
		max-width: 58ch;
	}
	.act {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: flex-end;
	}
	.act :global(.btn) {
		min-width: 124px;
	}
	@media (max-width: 560px) {
		.row {
			grid-template-columns: minmax(0, 1fr);
		}
		.act {
			justify-content: flex-start;
		}
	}
</style>
