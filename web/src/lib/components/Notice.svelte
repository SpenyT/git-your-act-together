<script lang="ts">
	// A short heads-up that matters (the catch with a passphrase, what losing a key means).
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let { children }: { children: Snippet } = $props();
</script>

<p class="notice"><Icon name="alert" size={16} /><span>{@render children()}</span></p>

<style>
	.notice {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		margin: 0;
		padding: 10px 12px;
		border: 1px solid color-mix(in srgb, var(--warn) 38%, var(--line));
		border-radius: 8px;
		background: color-mix(in srgb, var(--warn) 8%, transparent);
		color: var(--text);
		font-size: 13.5px;
		line-height: 1.45;
	}
	.notice :global(svg) {
		flex: none;
		margin-top: 1px;
		color: var(--warn);
	}
</style>
