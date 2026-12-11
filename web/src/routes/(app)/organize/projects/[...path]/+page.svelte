<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { archive } from '#lib/state/archive.js';
	import { askRemove } from '#lib/state/remove.js';
	import { projectColor } from '#lib/color.js';
	import { fmtMinutes, relativeDay } from '#lib/date.js';
	import { forecast, weekStart } from '#lib/metrics.js';
	import { projectSummaries, resolvePath } from '#lib/projects.js';
	import { itemInput } from '#lib/components/ProjectForm.svelte';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import Notice from '#lib/components/Notice.svelte';

	// One project at its address (projects.ts projectPaths): a former code or a move still finds it, and the
	// address is put right in place (a replace, not a shallow one: that left the old path in the params, a loop).
	const found = $derived(resolvePath(data.projects, data.urls, page.params.path ?? ''));
	const project = $derived(found ? data.projectById.get(found.id) : undefined);
	const before = $derived(found?.before ? data.projectById.get(found.before) : undefined);
	$effect(() => {
		if (project && !found?.exact) void goto(data.projectHref(project.id), { replace: true, reset: false });
	});
	// deleted while open: back to the list (Undo still brings it back there)
	let seen = $state(false);
	$effect(() => {
		if (project) seen = true;
		else if (seen) void goto('/organize/projects');
	});

	/** Its parents, top first, for the crumbs. */
	const crumbs = $derived.by(() => {
		const out = [];
		for (let p = data.projectById.get(project?.parent_id); p && out.length < 32; p = data.projectById.get(p.parent_id)) out.unshift(p);
		return out;
	});
	const subs = $derived(project ? data.liveProjects.filter((p) => p.parent_id === project.id) : []);
	const summary = $derived.by(() => {
		if (!project) return undefined;
		const fc = forecast(data.plan, data.items, data.logs, data.today, (id) => data.isExam(id));
		return projectSummaries(data.liveProjects, data.live, fc, data.plan, data.today).get(project.id);
	});
	const left = $derived(project ? (data.facts.projects[project.id]?.remaining ?? 0) : 0);
	/** Time logged since Monday on anything inside it. */
	const week = $derived.by(() => {
		if (!project) return 0;
		const from = weekStart(data.today);
		const inside = (pid: string | null | undefined) => {
			for (let p = pid, d = 0; p && d < 32; p = data.projectById.get(p)?.parent_id, d++) if (p === project.id) return true;
			return false;
		};
		return data.logs.reduce((s, l) => (l.date >= from && inside(data.ticketById.get(l.item_id)?.project_id) ? s + l.minutes : s), 0);
	});
	/** Its own items: open ones by due date, then the done ones. */
	const items = $derived(
		[...(project ? (data.topByProject.get(project.id) ?? []) : [])].sort(
			(a, b) => +!!a.done_at - +!!b.done_at || (a.due_at ?? '~').localeCompare(b.due_at ?? '~') || a.title.localeCompare(b.title)
		)
	);

	const STATUS = { 'on-track': m.track_status_on_track, tight: m.track_status_tight, short: m.track_status_short };

	let add = $state({ title: '', due: '', hours: '' });
	function addItem(e: SubmitEvent) {
		e.preventDefault();
		if (!project || !add.title.trim()) return;
		void data.addItems([itemInput(project.id, add)]);
		add = { title: '', due: '', hours: '' };
	}
	const toggle = (id: string, done: boolean) => data.updateItem(id, { done_at: done ? new Date().toISOString() : null });
</script>

<svelte:head><title>{project?.code ?? m.projects_title()} · {m.nav_organize()}</title></svelte:head>

{#if project}
	<div class="app-page">
		<header class="head" style="--c: {projectColor(project.color)}">
			<nav class="crumbs" aria-label={m.projects_title()}>
				<a href="/organize/projects">{m.projects_title()}</a>
				{#each crumbs as c (c.id)}<Icon name="right" size={13} /><a href={data.projectHref(c.id)}>{c.code}</a>{/each}
				<span class="sp"></span>
				<button class="btn" onclick={() => (ui.project = { id: project.id })}>{m.proj_edit()}</button>
				{#if project.archived}
					<button class="btn" onclick={() => archive(project.id, false)}>{m.archive_restore()}</button>
				{:else}
					<Tooltip text={m.archive_action()}><button class="btn btn-ghost icon-btn" aria-label={m.archive_code({ code: project.code })} onclick={() => archive(project.id)}><Icon name="archive" size={16} /></button></Tooltip>
				{/if}
				<Tooltip text={m.common_delete()}><button class="btn btn-ghost icon-btn" aria-label={m.set_delete_code({ code: project.code })} onclick={() => askRemove({ projects: [project.id] })}><Icon name="trash" size={16} /></button></Tooltip>
			</nav>
			<div class="title">
				<h1><ProjectTag {project} tip={false} /></h1>
				{#if project.name && project.name !== project.code}<span class="name">{project.name}</span>{/if}
				<span class="sp"></span>
				{#if project.archived}<span class="status">{m.archive_section()}</span>{:else if summary?.status}<span class="status {summary.status}">{STATUS[summary.status]()}</span>{/if}
			</div>
			<dl class="big">
				<div><dt>{m.proj_left()}</dt><dd class="num">{fmtMinutes(left)}</dd></div>
				<div><dt>{m.proj_next_due()}</dt><dd class="num">{summary?.next?.due_at ? relativeDay(summary.next.due_at.slice(0, 10), data.today) : m.proj_no_deadline()}</dd></div>
				<div><dt>{m.proj_done()}</dt><dd class="num">{summary?.done ?? 0} / {summary?.total ?? 0}</dd></div>
				<div><dt>{m.proj_logged_week()}</dt><dd class="num">{fmtMinutes(week)}</dd></div>
			</dl>
		</header>

		{#if before}<Notice>{m.proj_was_here({ code: before.code })} <a href={data.projectHref(before.id)}>{before.code}</a></Notice>{/if}

		<section class="card" aria-label={m.proj_items()}>
			{#if items.length}
				<ul class="items">
					{#each items as it (it.id)}
						<li class:done={!!it.done_at}>
							<input
								type="checkbox"
								checked={!!it.done_at}
								aria-label={it.done_at ? m.proj_reopen({ title: it.title }) : m.proj_mark_done({ title: it.title })}
								onchange={(e) => toggle(it.id, e.currentTarget.checked)}
							/>
							<button class="t" onclick={() => (ui.editing = it.id)}>{it.title}</button>
							<span class="w num">{fmtMinutes(it.est_minutes)}</span>
							<span class="w num due">{it.due_at ? relativeDay(it.due_at.slice(0, 10), data.today) : ''}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="help">{m.proj_empty()}</p>
			{/if}
			<form class="add" onsubmit={addItem}>
				<input class="input" autocomplete="off" aria-label={m.proj_item_new()} placeholder={m.proj_item_new()} bind:value={add.title} maxlength="200" />
				<input class="input" type="date" aria-label={m.proj_item_due()} bind:value={add.due} />
				<input class="input num" type="number" aria-label={m.proj_item_hours()} placeholder="2" min="0.25" max="200" step="0.25" bind:value={add.hours} />
				<button class="btn" disabled={!add.title.trim()}>{m.proj_add()}</button>
			</form>
		</section>

		<section class="card" aria-labelledby="subs-h">
			<div class="card-h">
				<h2 id="subs-h">{m.proj_subs()}</h2>
				<button class="btn btn-ghost" onclick={() => (ui.project = { parent: project.id })}><Icon name="plus" size={14} />{m.proj_new_sub()}</button>
			</div>
			{#if subs.length}
				<ul class="subs">
					{#each subs as s (s.id)}<li><a href={data.projectHref(s.id)}><ProjectTag project={s} tip={false} /> <span class="n">{s.name}</span></a></li>{/each}
				</ul>
			{/if}
		</section>

		{#if project.note}<section class="card note">{project.note}</section>{/if}
	</div>
{:else if data.loaded}
	<div class="app-page">
		<p class="help">{m.proj_missing()}</p>
		<a class="btn" href="/organize/projects">{m.proj_back()}</a>
	</div>
{/if}

<style>
	.app-page {
		--page-w: 820px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	/* the project's own colour washes the header, fading out (R3-B1) */
	.head {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 18px 20px;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: linear-gradient(180deg, color-mix(in oklab, var(--c) 16%, transparent), color-mix(in oklab, var(--c) 3%, transparent));
	}
	.crumbs {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12.5px;
		color: var(--faint);
	}
	.crumbs a {
		color: var(--muted);
		text-decoration: none;
	}
	.crumbs a:hover {
		color: var(--text);
	}
	.sp {
		flex: 1;
	}
	.title {
		display: flex;
		align-items: baseline;
		gap: 14px;
		min-width: 0;
	}
	h1 {
		margin: 0;
		font-size: 26px;
		letter-spacing: -0.025em;
	}
	h1 :global(.tag) {
		font-size: inherit;
		font-weight: 650;
		color: var(--text);
	}
	.name {
		color: var(--muted);
		font-size: 15px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.status {
		font-size: 13px;
		color: var(--muted);
	}
	.status.tight {
		color: var(--warn);
	}
	.status.short {
		color: var(--danger);
	}
	.big {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 40px;
		margin: 0;
	}
	.big div {
		display: flex;
		flex-direction: column-reverse;
		gap: 2px;
	}
	.big dt {
		font-size: 12.5px;
		color: var(--muted);
	}
	.big dd {
		margin: 0;
		font-size: 28px;
		font-weight: 600;
		letter-spacing: -0.03em;
	}
	.items,
	.subs {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.items li {
		display: grid;
		grid-template-columns: 16px minmax(0, 1fr) auto 7.5rem;
		gap: 12px;
		align-items: center;
		min-height: 42px;
	}
	.items li + li {
		border-top: 1px solid var(--line);
	}
	.t {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.done .t {
		color: var(--faint);
		text-decoration: line-through;
		text-decoration-color: var(--line-strong);
	}
	.w {
		color: var(--muted);
		font-size: 12.5px;
	}
	.due {
		text-align: right;
	}
	.add {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 9.5rem 5rem auto;
		gap: 8px;
		margin-top: 12px;
	}
	.add input {
		min-width: 0;
	}
	@media (max-width: 560px) {
		.add {
			grid-template-columns: 1fr 1fr;
		}
		.add input:first-child {
			grid-column: 1 / -1;
		}
	}
	.subs {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 12px;
	}
	.subs a {
		display: inline-flex;
		align-items: baseline;
		gap: 8px;
		padding: 6px 10px;
		border: 1px solid var(--line);
		border-radius: 9px;
		text-decoration: none;
		color: inherit;
	}
	.subs .n {
		color: var(--muted);
		font-size: 12.5px;
	}
	.subs a:hover {
		background: var(--raised);
	}
	.help {
		color: var(--muted);
		margin: 0;
	}
	.note {
		white-space: pre-wrap;
		color: var(--muted);
	}
</style>
