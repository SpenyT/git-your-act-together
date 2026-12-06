<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The list part of a card. It takes the room its card has and cuts what does not fit (fading the cut)
	 * with a "View more" under it, instead of a scrollbar. Opening it tells the page (a bubbling `fold`
	 * event), which lets the card's tile grow to the whole list; "View less" folds it back.
	 */
	let { children }: { children: Snippet } = $props();
	let open = $state(false);
	let cut = $state(false);
	let clip = $state<HTMLElement>();
	let inner = $state<HTMLElement>();

	$effect(() => {
		if (!clip || !inner) return;
		const check = () => (cut = inner!.offsetHeight > clip!.clientHeight + 1);
		const ro = new ResizeObserver(check);
		ro.observe(clip);
		ro.observe(inner);
		return () => ro.disconnect();
	});

	function toggle() {
		open = !open;
		clip?.dispatchEvent(new CustomEvent('fold', { bubbles: true, detail: open }));
	}
</script>

<div class="fold" class:open>
	<div class="clip" class:cut={cut && !open} bind:this={clip}><div bind:this={inner}>{@render children()}</div></div>
	{#if cut || open}
		<button class="btn btn-ghost more" aria-expanded={open} onclick={toggle}>{open ? m.fold_less() : m.fold_more()}</button>
	{/if}
</div>

<style>
	.fold {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.clip {
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
	}
	.clip.cut {
		mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent);
	}
	/* open: the tile is as tall as the list, so nothing is cut and nothing needs a measured height */
	.open .clip {
		flex: none;
		overflow: visible;
	}
	.more {
		flex: none;
		align-self: stretch;
		margin-top: 4px;
	}
</style>
