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
	const all = $derived(data.tickets.filter((t) => t.project_id === id && !t.parent_id));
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
		border: 1px solid var(--line);
		border-left: 3px solid var(--c);
		border-radius: 12px;
		background: var(--surface);
		overflow: hidden;
	}
	header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 11px;
		border-bottom: 1px solid var(--line);
	}
	.bar {
		flex: 1;
		min-width: 24px;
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
