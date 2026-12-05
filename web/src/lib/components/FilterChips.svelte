<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { projectColor } from '#lib/color.js';

	const active = $derived(filters.ids);
	// a chip per top-level project: picking one shows its sub-projects' work too
	const tops = $derived(data.projects.filter((c) => !c.parent_id));
</script>

{#if tops.length > 1}
	<div class="filters" role="group" aria-label={m.filter_label()}>
		<button class="f" aria-pressed={!active.length} onclick={() => filters.set([])}>{m.filter_all()}</button>
		{#each tops as c (c.id)}
			<button class="f" aria-pressed={active.includes(c.id)} onclick={() => filters.toggle(c.id)} title={c.name}>
				<i style="background: {projectColor(c.color)}"></i>{c.code}
			</button>
		{/each}
	</div>
{/if}

<style>
	.filters {
		display: flex;
		gap: 4px;
		overflow-x: auto;
		scrollbar-width: none;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		width: max-content;
		max-width: 100%;
		box-sizing: border-box;
	}
	.f {
		flex: none;
		height: 28px;
		padding: 0 10px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12.5px;
		font-weight: 500;
		transition:
			background-color 0.2s var(--ease-out-expo),
			color 0.2s var(--ease-out-expo);
	}
	.f:hover {
		color: var(--text);
	}
	.f[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	i {
		width: 7px;
		height: 7px;
		border-radius: 2px;
	}
</style>
