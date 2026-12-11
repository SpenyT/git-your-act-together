<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import { byCode, projectOptions, projectSummaries, projectTree, type ProjectSummary } from '#lib/projects.js';
	import { forecast } from '#lib/metrics.js';
	import { fmtMinutes, relativeDay } from '#lib/date.js';
	import { projectColor } from '#lib/color.js';
	import { building, smoothHeight } from '#lib/animate.js';
	import { archive } from '#lib/state/archive.js';
	import { askRemove } from '#lib/state/remove.js';
	import { act, ui } from '#lib/state/ui.svelte.js';
	import type { Row } from '#lib/supabase.js';

	type Project = Row<'projects'>;
	type Sort = 'code' | 'status' | 'next' | 'left';

	// Cards or List (R3-C1 / R3-C2), remembered on this device. Both show the same facts.
	let view = $state<'cards' | 'list'>(localStorage.getItem('projects-view') === 'list' ? 'list' : 'cards');
	const setView = (v: typeof view) => localStorage.setItem('projects-view', (view = v));
	let q = $state('');
	let sort = $state<Sort>('code');
	const folded = new SvelteSet<string>();
	let editing = $state(false);
	const picked = new SvelteSet<string>();

	/** Status, next deadline, two weeks of planned time and done counts, sub-projects counted in. */
	const sums = $derived(
		projectSummaries(data.liveProjects, data.live, forecast(data.plan, data.items, data.logs, data.today, (id) => data.isExam(id)), data.plan, data.today)
	);
	const sumOf = (id: string): ProjectSummary => sums.get(id) ?? { status: null, next: null, heat: [], done: 0, total: 0 };
	const left = (id: string) => data.facts.projects[id]?.remaining ?? 0;
	const RANK = { short: 0, tight: 1, 'on-track': 2 } as const;
	const ORDER: Record<Sort, (a: Project, b: Project) => number> = {
		code: (a, b) => byCode.compare(a.code, b.code),
		status: (a, b) => RANK[sumOf(a.id).status ?? 'on-track'] + +!sumOf(a.id).status - (RANK[sumOf(b.id).status ?? 'on-track'] + +!sumOf(b.id).status) || ORDER.code(a, b),
		next: (a, b) => (sumOf(a.id).next?.due_at ?? '~').localeCompare(sumOf(b.id).next?.due_at ?? '~') || ORDER.code(a, b),
		left: (a, b) => left(b.id) - left(a.id) || ORDER.code(a, b)
	};
	const tree = $derived(projectTree(data.liveProjects, ORDER[sort]));

	/** A search keeps what matches and the projects it sits in; otherwise what is inside a folded project hides. */
	const shown = $derived.by(() => {
		const needle = q.trim().toLowerCase();
		if (needle) {
			const keep = new Set<string>();
			for (const { project: p } of tree)
				if (p.code.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle))
					for (let x: Project | undefined = p, d = 0; x && d < 32; x = data.projectById.get(x.parent_id), d++) keep.add(x.id);
			return tree.filter(({ project }) => keep.has(project.id));
		}
		if (!folded.size) return tree;
		const hidden = new Set<string>();
		return tree.filter(({ project: p }) => {
			if (p.parent_id && (folded.has(p.parent_id) || hidden.has(p.parent_id))) return !hidden.add(p.id);
			return true;
		});
	});
	/** Cards are the top-level projects (what is inside shows on each project's page), or every match of a search. */
	const cards = $derived(q.trim() ? shown : shown.filter((r) => r.depth === 0));
	const hasKids = $derived(new Set(data.liveProjects.map((p) => p.parent_id)));

	// The rows that fill the window come with the page, the rest 20 a frame after: all 60 of a busy account in the task
	// that opened the page was one long task (4x CPU). Once all are built, the list is whole again.
	let built = $state(Math.max(12, Math.ceil(innerHeight / 46)));
	let whole = $state(false);
	const all = $derived(view === 'cards' ? cards : shown);
	$effect(() => {
		if (whole) return;
		if (built >= all.length) return void (whole = true);
		let t = 0;
		const f = requestAnimationFrame(() => (t = setTimeout(() => (building(), (built += 20)))));
		return () => (cancelAnimationFrame(f), clearTimeout(t));
	});
	const rows = $derived(whole ? all : all.slice(0, built));

	/** What was archived itself (what is inside it went with it): projects, then items whose project is still out. */
	const shelved = $derived([
		...data.projects.filter((p) => p.archived).map((p) => ({ id: p.id, project: p, title: p.name })),
		...data.tickets.filter((t) => t.archived && !data.isArchived(t.project_id ?? '')).map((t) => ({ id: t.id, project: data.projectById.get(t.project_id ?? ''), title: t.title }))
	]);

	const STATUS = { 'on-track': m.track_status_on_track, tight: m.track_status_tight, short: m.track_status_short };
	const COLS: [Sort | null, () => string][] = [
		['code', m.proj_col_project],
		['status', m.proj_col_status],
		['next', m.proj_col_next],
		[null, m.proj_col_heat],
		['left', m.proj_col_left]
	];
	const due = (s: ProjectSummary) => (s.next?.due_at ? relativeDay(s.next.due_at.slice(0, 10), data.today) : '');
	const late = (s: ProjectSummary) => s.status === 'short' || (!!s.next?.due_at && s.next.due_at.slice(0, 10) < data.today);

	// Edit: pick projects, then archive, move or delete them as one step.
	function toggleEdit() {
		editing = !editing;
		picked.clear();
	}
	const targets = $derived(
		[{ value: '', label: m.proj_move(), disabled: true }, { value: '~top', label: m.proj_parent_none() }, ...projectOptions(data.projects).filter((o) => [...picked].every((p) => p !== o.value && !data.ws.canNestProject(p, o.value)))]
	);
	function move(to: string) {
		const ids = [...picked];
		const parent = to === '~top' ? null : to;
		const was = new Map(ids.map((id) => [id, data.projectById.get(id)?.parent_id ?? null]));
		const go = (at: (id: string) => string | null) => Promise.all(ids.map((id) => data.updateProject(id, { parent_id: at(id) })));
		void go(() => parent);
		act(m.proj_moved({ name: ids.map((id) => data.projectById.get(id)?.code).join(', ') }), { undo: () => go((id) => was.get(id) ?? null), redo: () => go(() => parent) });
		picked.clear();
	}
	function bulk(run: (ids: string[]) => void) {
		run([...picked]);
		picked.clear();
	}
</script>

<svelte:head><title>{m.projects_title()} · {m.nav_organize()}</title></svelte:head>

{#snippet heat(p: Project, s: ProjectSummary)}
	{@const total = s.heat.reduce((a, b) => a + b, 0)}
	<span class="heat" role="img" aria-label={m.proj_heat_label({ time: fmtMinutes(total) })} style="--c: {projectColor(p.color)}">
		{#each s.heat as v, i (i)}<i class:on={v > 0} style:opacity={v ? 0.3 + Math.min(v / 240, 1) * 0.7 : null}></i>{/each}
	</span>
{/snippet}

{#snippet pick(p: Project)}
	{#if editing}<input type="checkbox" aria-label={m.proj_select({ code: p.code })} checked={picked.has(p.id)} onchange={(e) => (e.currentTarget.checked ? picked.add(p.id) : picked.delete(p.id))} />{/if}
{/snippet}

<div class="app-page">
	<header class="bar">
		<h1>{m.projects_title()}</h1>
		<label class="find"><Icon name="search" size={15} /><input type="search" placeholder={m.proj_find()} aria-label={m.proj_find()} bind:value={q} /></label>
		<div class="seg" role="group" aria-label={m.proj_view()}>
			<button aria-pressed={view === 'cards'} onclick={() => setView('cards')}>{m.proj_cards()}</button>
			<button aria-pressed={view === 'list'} onclick={() => setView('list')}>{m.proj_list()}</button>
		</div>
		<button class="btn" aria-pressed={editing} onclick={toggleEdit}>{editing ? m.proj_edit_done() : m.proj_edit_mode()}</button>
		<button class="btn btn-primary" onclick={() => (ui.project = {})}><Icon name="plus" size={15} />{m.proj_new()}</button>
	</header>

	{#if !data.liveProjects.length}
		<p class="help">{m.set_projects_help()}</p>
	{:else if !shown.length}
		<p class="help">{m.proj_none_found({ q: q.trim() })}</p>
	{:else if view === 'cards'}
		<ul class="cards" use:smoothHeight>
			{#each rows as { project: p } (p.id)}
				{@const s = sumOf(p.id)}
				<li class="pc" class:picked={picked.has(p.id)}>
					<div class="top">
						{@render pick(p)}
						<a class="who" href={data.projectHref(p.id)}><ProjectTag project={p} tip={false} /> <span class="n">{p.name}</span></a>
						{#if s.status}<span class="st {s.status}">{STATUS[s.status]()}</span>{/if}
					</div>
					<div class="next">
						{#if s.next}<span class="t">{s.next.title}</span><b class="num" class:late={late(s)}>{due(s)}</b>{:else}<span class="t faint">{m.proj_nothing_open()}</span>{/if}
					</div>
					{@render heat(p, s)}
					<div class="foot num"><span>{m.proj_done_count({ done: s.done, total: s.total })}</span><span>{m.proj_time_left({ time: fmtMinutes(left(p.id)) })}</span></div>
				</li>
			{/each}
		</ul>
	{:else}
		<div class="card table" role="table" aria-label={m.projects_title()} class:editing>
			<div class="tr head" role="row">
				<span role="columnheader"></span>
				{#each COLS as [key, label] (label)}
					<span role="columnheader" aria-sort={key && sort === key ? (key === 'left' ? 'descending' : 'ascending') : undefined}>
						{#if key}<button class="sort" class:on={sort === key} onclick={() => (sort = key)}>{label()}</button>{:else}{label()}{/if}
					</span>
				{/each}
			</div>
			{#each rows as { project: p, depth } (p.id)}
				{@const s = sumOf(p.id)}
				<div class="tr" role="row" class:picked={picked.has(p.id)}>
					<span role="cell" class="lead">
						{@render pick(p)}
						{#if hasKids.has(p.id) && !q.trim()}
							<button class="chev" class:open={!folded.has(p.id)} aria-label={folded.has(p.id) ? m.proj_expand({ code: p.code }) : m.proj_collapse({ code: p.code })} aria-expanded={!folded.has(p.id)} onclick={() => (folded.has(p.id) ? folded.delete(p.id) : folded.add(p.id))}><Icon name="right" size={13} /></button>
						{/if}
					</span>
					<span role="cell" class="cell" style:--depth={depth || null}><a class="who" href={data.projectHref(p.id)}><ProjectTag project={p} tip={false} /> <span class="n">{p.name}</span></a></span>
					<span role="cell">{#if s.status}<span class="st {s.status}">{STATUS[s.status]()}</span>{/if}</span>
					<span role="cell" class="next">{#if s.next}<span class="t">{s.next.title}</span><span class="num" class:late={late(s)}>{due(s)}</span>{/if}</span>
					<span role="cell">{@render heat(p, s)}</span>
					<span role="cell" class="num r">{fmtMinutes(left(p.id))}</span>
				</div>
			{/each}
		</div>
	{/if}

	{#if editing && picked.size}
		<div class="bulk" role="toolbar" aria-label={m.proj_selected({ count: picked.size })}>
			<span class="num">{m.proj_selected({ count: picked.size })}</span>
			<span class="sp"></span>
			<button class="btn" onclick={() => bulk((ids) => archive(ids))}><Icon name="archive" size={15} />{m.archive_action()}</button>
			<span class="move"><Select value="" ariaLabel={m.proj_move()} options={targets} onchange={(v) => v && move(v)} /></span>
			<button class="btn" onclick={() => bulk((ids) => askRemove({ projects: ids }))}><Icon name="trash" size={15} />{m.common_delete()}</button>
		</div>
	{/if}

	{#if shelved.length}
		<details class="card shelf" aria-labelledby="archived-h">
			<summary class="card-h"><h2 id="archived-h">{m.archive_section()}</h2><span class="meta">{shelved.length}</span></summary>
			<p class="help">{m.archive_help()}</p>
			<ul class="list">
				{#each shelved as s (s.id)}
					<li>
						<span class="code">{#if s.project}<ProjectTag project={s.project} />{/if}</span>
						<span class="v">{s.title}</span>
						<button class="btn btn-ghost" onclick={() => archive(s.id, false)}>{m.archive_restore()}</button>
						{#if s.project?.id === s.id}
							<Tooltip text={m.common_delete()}><button class="btn btn-ghost icon-btn" aria-label={m.set_delete_code({ code: s.project.code })} onclick={() => askRemove({ projects: [s.id] })}><Icon name="trash" size={16} /></button></Tooltip>
						{:else}
							<Tooltip text={m.common_delete()}><button class="btn btn-ghost icon-btn" aria-label={m.set_delete_code({ code: s.title })} onclick={() => askRemove({ items: [s.id] })}><Icon name="trash" size={16} /></button></Tooltip>
						{/if}
					</li>
				{/each}
			</ul>
		</details>
	{/if}
</div>

<style>
	.app-page {
		--page-w: 1040px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.bar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}
	.bar h1 {
		flex: 1;
		margin: 0;
	}
	.find {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--surface);
		color: var(--faint);
	}
	.find input {
		width: 160px;
		border: 0;
		background: none;
		font: inherit;
		color: var(--text);
		outline: none;
	}
	.find:focus-within {
		border-color: var(--line-strong);
	}
	.seg {
		display: inline-flex;
		gap: 2px;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}
	.seg button {
		height: 26px;
		padding: 0 11px;
		border: 0;
		border-radius: 7px;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.seg button:hover {
		color: var(--text);
	}
	.seg button[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.help {
		color: var(--muted);
		max-width: 62ch;
	}

	/* R3-C1: a card per project */
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 12px;
	}
	.pc {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 14px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		min-width: 0;
	}
	.picked {
		background: var(--accent-wash);
	}
	.top {
		display: flex;
		align-items: flex-start;
		gap: 8px;
	}
	.who {
		display: flex;
		flex-direction: column;
		gap: 3px;
		flex: 1;
		min-width: 0;
		color: inherit;
		text-decoration: none;
	}
	.who :global(.tag) {
		color: var(--text);
		font-weight: 600;
		flex: none; /* the code is always written out in full */
	}
	.who:hover :global(.tag) {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.n,
	.t {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.n {
		font-size: 12.5px;
		color: var(--muted);
	}
	.st {
		font-size: 12.5px;
		color: var(--muted);
		white-space: nowrap;
	}
	.st.tight {
		color: var(--warn);
	}
	.st.short {
		color: var(--danger);
	}
	.next {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}
	.next .t {
		flex: 1;
		min-width: 0;
	}
	.pc .next b {
		font-weight: 600;
	}
	.late {
		color: var(--danger);
	}
	.faint {
		color: var(--faint);
	}
	.heat {
		display: grid;
		grid-template-columns: repeat(14, 1fr);
		gap: 2px;
	}
	.heat i {
		height: 14px;
		border-radius: 3px;
		background: var(--raised);
	}
	.heat i.on {
		background: var(--c);
	}
	.heat i:first-child {
		box-shadow: inset 0 -2px var(--accent);
	}
	.foot {
		display: flex;
		justify-content: space-between;
		font-size: 12px;
		color: var(--faint);
	}

	/* R3-C2: one line each */
	.table {
		padding: 0;
		overflow: hidden;
	}
	.tr {
		display: grid;
		grid-template-columns: 28px minmax(0, 1.3fr) 76px minmax(0, 1fr) 170px 64px;
		gap: 12px;
		align-items: center;
		min-height: 44px;
		padding: 0 14px;
		border-top: 1px solid var(--line);
		font-size: 13px;
	}
	.editing .tr {
		grid-template-columns: 48px minmax(0, 1.3fr) 76px minmax(0, 1fr) 170px 64px;
	}
	.tr.head {
		min-height: 34px;
		border-top: 0;
		color: var(--faint);
		font-size: 12px;
	}
	.tr .cell {
		min-width: 0;
		padding-inline-start: calc(var(--depth, 0) * 20px);
	}
	.tr .who {
		flex-direction: row;
		align-items: center;
		gap: 8px;
	}
	.tr .heat i {
		height: 12px;
	}
	.tr .next .num {
		color: var(--muted);
	}
	.tr .next .late {
		color: var(--danger);
	}
	.r {
		text-align: right;
	}
	.lead {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.sort {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.sort:hover,
	.sort.on {
		color: var(--text);
	}
	.chev {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--faint);
		cursor: pointer;
	}
	.chev.open :global(svg) {
		transform: rotate(90deg);
	}
	.chev:hover {
		background: var(--raised);
		color: var(--text);
	}
	@media (max-width: 720px) {
		/* a phone keeps the project, its next thing and what is left */
		.tr,
		.editing .tr {
			grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto;
		}
		.tr > :nth-child(3),
		.tr > :nth-child(5),
		.tr .n {
			display: none;
		}
	}

	.bulk {
		position: sticky;
		bottom: 16px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 8px 8px 14px;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
	}
	.sp {
		flex: 1;
	}
	.bulk > .num {
		white-space: nowrap;
	}
	.move {
		width: 200px;
	}

	.shelf summary {
		cursor: pointer;
		list-style: none;
	}
	.shelf[open] summary {
		margin-bottom: 14px;
	}
	.list {
		list-style: none;
		margin: 14px 0 0;
		padding: 0;
	}
	.list li {
		display: grid;
		grid-template-columns: auto 1fr auto auto;
		gap: 12px;
		align-items: center;
		min-height: 46px;
		border-top: 1px solid var(--line);
	}
	.v {
		color: var(--muted);
	}
	.code :global(.tag) {
		color: var(--text);
		font-size: 13.5px;
		font-weight: 600;
	}
</style>
