<script lang="ts">
	import { tick } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { projectColor } from '#lib/color.js';
	import Icon from '#lib/components/Icon.svelte';

	// One button for any number of projects; its menu stays open while several are ticked.
	// Past this many projects the menu gets a search box.
	const SEARCH_FROM = 7;
	const uid = $props.id();
	const active = $derived(filters.ids);
	// a row per top-level project: picking one shows its sub-projects' work too
	const tops = $derived(data.projects.filter((c) => !c.parent_id));
	const picked = $derived(tops.filter((c) => active.includes(c.id)));
	const label = $derived(!picked.length ? m.filter_all_projects() : picked.length === 1 ? picked[0].code : m.filter_count({ count: picked.length }));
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
		list.style.left = `${Math.min(Math.max(8, t.right - list.offsetWidth), innerWidth - list.offsetWidth - 8)}px`;
		(list.querySelector('input') ?? list.querySelector<HTMLElement>('[role="option"]'))?.focus();
	}
</script>

{#if tops.length > 1}
	<button bind:this={trigger} class="btn pick" class:on={picked.length > 0} popovertarget={uid} aria-haspopup="listbox" aria-expanded={isOpen}>
		{#if picked.length}
			<span class="dots" aria-hidden="true">{#each picked.slice(0, 3) as c (c.id)}<i style="background: {projectColor(c.color)}"></i>{/each}</span>
		{/if}
		{label}
		<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
	</button>
	<div bind:this={list} id={uid} class="menu" popover="auto" ontoggle={place}>
		{#if tops.length >= SEARCH_FROM}
			<input type="search" bind:value={q} placeholder={m.filter_find()} aria-label={m.filter_find()} maxlength="60" />
		{/if}
		<div class="rows" role="listbox" aria-multiselectable="true" aria-label={m.filter_label()}>
			{#each isOpen ? found : [] as c (c.id)}
				{@const on = active.includes(c.id)}
				<button class="row" role="option" aria-selected={on} onclick={() => filters.toggle(c.id)}>
					<span class="box" class:on aria-hidden="true">{#if on}<Icon name="check" size={12} />{/if}</span>
					<i style="background: {projectColor(c.color)}"></i>
					<b>{c.code}</b>
					<span class="nm">{c.name}</span>
				</button>
			{:else}
				{#if isOpen}<p>{m.filter_none()}</p>{/if}
			{/each}
		</div>
		{#if picked.length}
			<div class="foot"><button class="btn btn-ghost" onclick={() => filters.set([])}>{m.filter_clear()}</button></div>
		{/if}
	</div>
{/if}

<style>
	.pick {
		flex: none;
		gap: 7px;
		max-width: 220px;
	}
	.pick.on {
		border-color: var(--line-strong);
		background: var(--raised);
	}
	.dots {
		display: inline-flex;
	}
	.dots i {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		box-shadow: 0 0 0 2px var(--raised);
	}
	.dots i + i {
		margin-left: -3px;
	}
	.chev {
		flex: none;
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
		color: var(--muted);
		transition: transform 0.2s var(--ease-out-expo);
	}
	.pick[aria-expanded='true'] .chev {
		transform: rotate(180deg);
	}
	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 6px;
		width: min(320px, calc(100vw - 16px));
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.menu:popover-open {
		animation: menu-in 0.22s var(--ease-out-expo);
	}
	@keyframes menu-in {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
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
		max-height: min(340px, 50dvh);
		overflow-y: auto;
	}
	.row {
		display: grid;
		grid-template-columns: 16px 8px auto minmax(0, 1fr);
		align-items: center;
		gap: 9px;
		width: 100%;
		height: 34px;
		padding: 0 8px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.15s ease-out;
	}
	.row:hover {
		background: var(--hover);
	}
	.box {
		width: 16px;
		height: 16px;
		box-sizing: border-box;
		border-radius: 4px;
		border: 1.5px solid var(--control-line);
		display: grid;
		place-items: center;
		color: var(--on-accent);
		transition:
			background-color 0.15s ease-out,
			border-color 0.15s ease-out;
	}
	.box.on {
		background: var(--accent);
		border-color: var(--accent);
	}
	.row i {
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.row b {
		font-weight: 600;
		color: var(--text);
	}
	.nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.foot {
		display: flex;
		justify-content: flex-end;
		margin-top: 4px;
		padding-top: 4px;
		border-top: 1px solid var(--line);
	}
	.foot .btn {
		height: 28px;
		font-size: 12.5px;
	}
	.menu p {
		margin: 8px;
		color: var(--muted);
		font-size: 13px;
	}
</style>
