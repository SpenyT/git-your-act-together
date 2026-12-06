<script lang="ts">
	import { tick } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { projectColor } from '#lib/color.js';
	import Icon from '#lib/components/Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	// up to this many projects the chips all fit; past it they sit in a searchable list
	const INLINE = 6;
	const uid = $props.id();
	const active = $derived(filters.ids);
	// a chip per top-level project: picking one shows its sub-projects' work too
	const tops = $derived(data.projects.filter((c) => !c.parent_id));
	const many = $derived(tops.length > INLINE);
	const chips = $derived(many ? tops.filter((c) => active.includes(c.id)) : tops);
	let q = $state('');
	const found = $derived(tops.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(q.trim().toLowerCase())));
	let trigger = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();

	// under the button, or above it when there is no room, inside the viewport
	// the rows are only built while the list is open
	let isOpen = $state(false);
	async function place(e: ToggleEvent) {
		isOpen = e.newState === 'open';
		if (!isOpen || !trigger || !list) return;
		await tick(); // measured with its rows in
		q = '';
		const t = trigger.getBoundingClientRect();
		const h = list.offsetHeight;
		const top = t.bottom + 6 + h > innerHeight - 8 ? Math.max(8, t.top - 6 - h) : t.bottom + 6;
		list.style.top = `${top}px`;
		list.style.left = `${Math.min(Math.max(8, t.left), innerWidth - list.offsetWidth - 8)}px`;
		list.querySelector('input')?.focus();
	}
</script>

{#if tops.length > 1}
	<div class="filters" role="group" aria-label={m.filter_label()}>
		<button class="f" aria-pressed={!active.length} onclick={() => filters.set([])}>{m.filter_all()}</button>
		{#each chips as c (c.id)}
			<Tooltip text={c.name}><button class="f" aria-pressed={active.includes(c.id)} onclick={() => filters.toggle(c.id)}>
				<i style="background: {projectColor(c.color)}"></i>{c.code}
			</button></Tooltip>
		{/each}
		{#if many}
			<button bind:this={trigger} class="f more" popovertarget={uid} aria-haspopup="listbox">{m.filter_pick()}<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg></button>
		{/if}
	</div>
	{#if many}
		<div bind:this={list} id={uid} class="menu" popover="auto" ontoggle={place}>
			<input type="search" bind:value={q} placeholder={m.filter_find()} aria-label={m.filter_find()} maxlength="60" />
			<div class="rows" role="listbox" aria-multiselectable="true" aria-label={m.filter_label()}>
				{#each isOpen ? found : [] as c (c.id)}
					<button class="row" role="option" aria-selected={active.includes(c.id)} onclick={() => filters.toggle(c.id)}>
						<i style="background: {projectColor(c.color)}"></i>
						<b>{c.code}</b>
						<span>{c.name}</span>
						{#if active.includes(c.id)}<Icon name="check" size={14} />{/if}
					</button>
				{:else}
					{#if isOpen}<p>{m.filter_none()}</p>{/if}
				{/each}
			</div>
		</div>
	{/if}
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
	.f i,
	.row i {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 2px;
	}
	.chev {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.more {
		color: var(--text);
	}
	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 6px;
		width: min(320px, calc(100vw - 16px));
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.menu input {
		width: 100%;
		box-sizing: border-box;
		height: 32px;
		padding: 0 10px;
		margin-bottom: 4px;
		border: 1px solid var(--control-line);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}
	.rows {
		max-height: min(320px, 50dvh);
		overflow-y: auto;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		height: 32px;
		padding: 0 8px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		text-align: left;
	}
	.row:hover {
		background: var(--hover);
	}
	.row[aria-selected='true'] {
		color: var(--text);
	}
	.row b {
		font-weight: 600;
		color: var(--text);
	}
	.row span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.menu p {
		margin: 8px;
		color: var(--muted);
		font-size: 13px;
	}
</style>
