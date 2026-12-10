<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { theme, toggleTheme } from '#lib/state/theme.svelte.js';
	import { GO } from '#lib/shortcuts.js';
	import { organizeSections, settingsSections } from '#lib/settings-index.js';
	import { fold, rank, titlesOf, type Entry, type Group } from '#lib/search.js';
	import { daysBetween, dayMonth, localDate } from '#lib/date.js';
	import { labelName } from '#lib/labels.js';
	import Icon from './Icon.svelte';

	let dialog: HTMLDialogElement;
	let input = $state<HTMLInputElement>();
	let q = $state('');
	let active = $state(0);

	$effect(() => {
		if (ui.search && !dialog.open) {
			q = '';
			active = 0;
			dialog.showModal();
			input?.focus();
		} else if (!ui.search && dialog.open) dialog.close();
	});

	// What can be found. Built only while the box is open, and once per change to the data, never per keystroke.
	const index = $derived.by((): Entry[] => {
		if (!ui.search) return [];
		const out: Entry[] = [];
		for (const i of data.items) {
			const parent = i.parent_id ? data.itemById.get(i.parent_id) : undefined;
			const title = parent ? `${parent.title} › ${i.title}` : i.title;
			const project = data.projectById.get(i.project_id);
			const due = localDate(i.due_at);
			out.push({
				group: 'items',
				id: i.id,
				title,
				hint: [project?.code, dayMonth(due)].filter(Boolean).join(' · '),
				hay: fold(`${title} ${project?.code ?? ''} ${project?.name ?? ''} ${data.labelsOf(i.id).map(labelName).join(' ')}`),
				// open work first, the soonest (or most overdue) deadline first
				weight: i.done_at ? -1000 : 1000 - Math.min(999, Math.abs(daysBetween(data.today, due)))
			});
		}
		for (const c of data.liveProjects) out.push({ group: 'projects', id: c.id, title: c.code, hint: c.name, hay: fold(`${c.code} ${c.name}`), weight: 0 });
		for (const g of GO) out.push({ group: 'pages', id: g.href, title: g.label(), hay: fold(g.label()), weight: 0 });
		for (const s of settingsSections()) out.push({ group: 'settings', id: s.id, title: s.title, hay: s.hay, weight: 0 });
		for (const s of organizeSections()) out.push({ group: 'settings', id: `org-${s.id}`, title: s.title, hay: s.hay, weight: 0 });
		const action = (id: string, title: string) => out.push({ group: 'actions', id, title, hay: fold(title), weight: 0 });
		action('new', m.nav_new_item());
		action('project', m.proj_new());
		action('theme', theme.current === 'dark' ? m.nav_light_mode() : m.nav_dark_mode());
		action('layout', m.layout_edit());
		action('keys', m.kb_title());
		return out;
	});
	const titles = $derived(titlesOf(index));
	const results = $derived(rank(index, titles, q));
	const flat = $derived(results.flatMap((g) => g.entries));
	const label: Record<Group, () => string> = {
		items: m.search_group_items,
		projects: m.search_group_projects,
		pages: m.search_group_pages,
		settings: m.search_group_settings,
		actions: m.search_group_actions
	};

	function open(e: Entry | undefined) {
		if (!e) return;
		ui.search = false;
		if (e.group === 'items') ui.editing = e.id;
		else if (e.group === 'projects') void goto(`/?c=${e.id}`);
		else if (e.group === 'pages') void goto(e.id);
		else if (e.group === 'settings') void goto(e.id.startsWith('org-') ? `/organize/${e.id.slice(4)}` : `/settings#set-${e.id}`);
		else if (e.id === 'new') ui.adding = true;
		else if (e.id === 'project') ui.project = {};
		else if (e.id === 'theme') toggleTheme();
		else if (e.id === 'layout') {
			ui.layoutEdit = true;
			if (page.url.pathname !== '/') void goto('/');
		}
		else ui.keys = true;
	}

	function onkeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			ui.search = false;
		} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			if (flat.length) active = (active + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length;
			document.getElementById(`sr-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (e.key === 'Enter') {
			e.preventDefault();
			open(flat[active]);
		}
	}
</script>

<dialog bind:this={dialog} aria-label={m.search_open()} onclose={() => (ui.search = false)} onclick={(e) => e.target === dialog && (ui.search = false)}>
	<div class="bar">
		<Icon name="search" size={18} />
		<input
			bind:this={input}
			bind:value={q}
			oninput={() => (active = 0)}
			{onkeydown}
			role="combobox"
			aria-expanded={flat.length > 0}
			aria-controls="sr-list"
			aria-activedescendant={flat.length ? `sr-${active}` : undefined}
			aria-autocomplete="list"
			autocomplete="off"
			spellcheck="false"
			placeholder={m.search_placeholder()}
			aria-label={m.search_placeholder()}
		/>
		<kbd>Esc</kbd>
	</div>
	<div class="list" id="sr-list" role="listbox" aria-label={m.search_open()}>
		{#each results as g (g.group)}
			<div role="group" aria-label={label[g.group]()}>
				<div class="gh" aria-hidden="true">{label[g.group]()}</div>
				{#each g.entries as e (e.group + e.id)}
					{@const i = flat.indexOf(e)}
					<div id="sr-{i}" class="row" class:on={i === active} role="option" aria-selected={i === active} tabindex="-1" onpointermove={() => (active = i)} onclick={() => open(e)} onkeydown={() => {}}>
						<span class="t">{e.title}</span>
						{#if e.hint}<span class="h">{e.hint}</span>{/if}
					</div>
				{/each}
			</div>
		{/each}
		{#if q.trim() && !flat.length}<p class="none" role="status">{m.search_none({ q: q.trim() })}</p>{/if}
	</div>
</dialog>

<style>
	dialog {
		width: min(600px, calc(100vw - 24px));
		max-height: min(70dvh, 560px);
		margin: 10vh auto auto;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 16px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		overflow: hidden;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
		animation: pop 0.22s var(--ease-out-expo);
	}
	dialog::backdrop {
		background: var(--overlay);
	}
	@keyframes pop {
		from {
			transform: translateY(-6px) scale(0.985);
			opacity: 0;
		}
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 16px;
		height: 54px;
		border-bottom: 1px solid var(--line);
		color: var(--muted);
	}
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 16px;
	}
	input:focus-visible {
		outline: none;
	}
	input::placeholder {
		color: var(--faint);
	}
	kbd {
		padding: 1px 6px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--bg), var(--text) 6%);
		font: inherit;
		font-size: 11.5px;
	}
	.list {
		overflow-y: auto;
		padding: 6px;
	}
	.list:empty {
		display: none;
	}
	.gh {
		margin: 8px 10px 4px;
		color: var(--faint);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
		padding: 9px 10px;
		border-radius: 9px;
		cursor: pointer;
	}
	.row.on {
		background: var(--hover);
	}
	.t {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.h {
		flex: none;
		color: var(--muted);
		font-size: 12.5px;
	}
	.none {
		margin: 0;
		padding: 18px 12px;
		color: var(--muted);
		text-align: center;
	}
	@media (max-width: 899px) {
		dialog {
			margin-top: 6vh;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		dialog[open] {
			animation: none;
		}
	}
</style>
