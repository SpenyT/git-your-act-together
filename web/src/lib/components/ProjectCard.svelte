<script lang="ts">
	import type { Snippet } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { projectColor } from '#lib/color.js';
	import ProjectTag from './ProjectTag.svelte';

	/**
	 * One project on the board: its item cards sit inside, and it names the project once for all of them.
	 * The bar is how much of the project is done.
	 */
	let { id, children }: { id: string; children: Snippet } = $props();

	const project = $derived(data.projectById.get(id));
	const all = $derived(data.topByProject.get(id) ?? []);
	const done = $derived(all.filter((t) => t.status === 'done').length);
</script>

{#if project}
	<section class="pc" style="--c: {projectColor(project.color)}" aria-label={data.pathOf(id)}>
		<header>
			<ProjectTag {project} path={data.pathOf(id)} />
			<span class="bar" role="img" aria-label="{done}/{all.length}"><b style="width: {all.length ? Math.round((done / all.length) * 100) : 0}%"></b></span>
			<span class="n num">{done}/{all.length}</span>
		</header>
		<div class="in">{@render children()}</div>
	</section>
{/if}

<style>
	.pc {
		/* off screen, the project and its cards are not laid out (see .tk in TicketCard) */
		content-visibility: auto;
		contain-intrinsic-size: auto 240px;
		border: 1px solid var(--line);
		border-left: 3px solid var(--c);
		border-radius: 12px;
		background: var(--surface);
		/* clip, not hidden: hidden would make the card a scroller of its own and its header could not stick */
		overflow: clip;
		overflow-clip-margin: 3px; /* room for the header's own copy of the edge, below */
	}
	/* where the board scrolls in its columns (it sets --stick, below its column names) the header stays in
	   view while its cards pass, and leaves with the last of them */
	header {
		position: var(--stick-as, static);
		top: var(--stick, 0px);
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 11px;
		/* the card's own top edge and corners, laid over it: stuck, it still looks like the top of the card,
		   and the corners the rounding leaves show the column, not the cards passing under */
		margin: -1px -1px 0 -3px;
		border: 1px solid var(--line);
		border-left: 3px solid var(--c);
		border-radius: 12px 12px 0 0;
		background: var(--surface);
		box-shadow: 0 -12px 0 var(--surface);
	}
	/* the bar takes only the room the name leaves: on a narrow column it goes before the name does */
	.bar {
		flex: 1 1 0;
		min-width: 0;
		height: 3px;
		border-radius: 2px;
		background: var(--line);
		overflow: hidden;
	}
	.bar b {
		display: block;
		height: 100%;
		background: var(--accent-fill);
		transition: width 0.4s var(--ease-out-expo);
	}
	.n {
		color: var(--muted);
		font-size: 12px;
	}
	.in {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px;
		background: var(--bg);
	}
</style>
