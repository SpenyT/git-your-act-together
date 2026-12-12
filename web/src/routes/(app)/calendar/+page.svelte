<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters, visiblePlan } from '#lib/state/filters.svelte.js';
	import { canPin, monthGrid, shiftMonth } from '#lib/calendar.js';
	import { toIcs } from '#lib/ics.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { lastWorkDay } from '#lib/metrics.js';
	import { projectColor } from '#lib/color.js';
	import { dayMonth, fmtMinutes, localDate, longWeekday, parseDay } from '#lib/date.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import CalendarSources from '#lib/components/CalendarSources.svelte';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import MonthGrid from '#lib/components/calendar/MonthGrid.svelte';
	import Agenda from '#lib/components/calendar/Agenda.svelte';
	import type { Cal, Chunk, Day, Drag } from '#lib/components/calendar/cal.js';

	// The view, kept per device: the month, the month as load bars, or the agenda.
	type View = 'month' | 'load' | 'agenda';
	type Prefs = { view: View };
	const VIEWS = [
		{ id: 'month', icon: 'calendar', label: m.cal_view_month, tip: m.cal_view_month_tip },
		{ id: 'load', icon: 'load', label: m.cal_view_load, tip: m.cal_view_load_tip },
		{ id: 'agenda', icon: 'agenda', label: m.cal_view_agenda, tip: m.cal_view_agenda_tip }
	] as const;
	function savedPrefs(): Prefs {
		try {
			const p = JSON.parse(localStorage.getItem('calendar') ?? '{}');
			// `detailed: true` is what the load view was saved as before it was a view of its own
			return { view: p.view === 'agenda' || p.view === 'load' ? p.view : p.detailed === true ? 'load' : 'month' };
		} catch {
			return { view: 'month' };
		}
	}
	let prefs = $state<Prefs>(savedPrefs());
	function setPrefs(p: Partial<Prefs>) {
		prefs = { ...prefs, ...p };
		try {
			localStorage.setItem('calendar', JSON.stringify(prefs));
		} catch {
			/* private mode: the choice just will not persist */
		}
	}

	// the rail lists these in a scroll of their own
	const COMING = 8;
	const today = $derived(data.today);
	let month = $state(shiftMonth(data.today, 0));
	let selected = $state(data.today);
	// which way the last month change went: the new month slides in from that side
	let dir = $state(0);
	// only the weeks that touch the month (a later month's day sorts after "-31")
	const grid = $derived(monthGrid(month).filter((_, i, g) => g[i - (i % 7)] <= `${month.slice(0, 7)}-31`));
	const monthLabel = $derived(parseDay(month).toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' }));

	const itemOf = (id: string) => data.itemById.get(id);
	const projectOf = (id: string) => itemOf(id)?.project_id;
	const inkOf = (id: string) => {
		const c = data.projectById.get(projectOf(id) ?? '');
		return c ? projectColor(c.color) : 'var(--muted)';
	};
	const byDate = $derived(new Map(visiblePlan().days.map((d) => [d.date, d])));
	const dueByDate = $derived.by(() => {
		const m = new Map<string, typeof data.items>();
		for (const i of data.items) {
			if (i.done_at || !filters.visible(i.project_id)) continue;
			const d = localDate(i.due_at);
			m.set(d, [...(m.get(d) ?? []), i]);
		}
		return m;
	});
	const doneByDate = $derived.by(() => {
		const m = new Map<string, number>();
		for (const l of data.logs) if (filters.visible(projectOf(l.item_id))) m.set(l.date, (m.get(l.date) ?? 0) + l.minutes);
		return m;
	});
	const NONE: Chunk[] = [];
	function dayOf(date: string): Day {
		const past = date < today;
		const plan = past ? undefined : byDate.get(date);
		return {
			date,
			cap: past ? 0 : capacityOn(data, date),
			used: plan?.used ?? 0,
			chunks: plan?.chunks ?? NONE,
			dues: dueByDate.get(date) ?? [],
			done: doneByDate.get(date) ?? 0,
			past
		};
	}

	function select(date: string) {
		selected = date;
		if (date.slice(0, 7) !== month.slice(0, 7)) {
			dir = date > month ? 1 : -1;
			month = shiftMonth(date, 0);
		}
	}
	function go(n: number) {
		dir = Math.sign(n);
		month = shiftMonth(month, n);
	}
	function home() {
		const to = shiftMonth(today, 0);
		dir = Math.sign(to.localeCompare(month));
		month = to;
		selected = today;
	}

	// Drag a session onto another day to pin it there.
	let drag = $state<Drag | null>(null);
	let over = $state<string | null>(null);
	function allowed(date: string) {
		const item = drag && itemOf(drag.itemId);
		return !!item && date !== drag!.from && canPin(item, date, today, data.isExam(item.id));
	}
	function drop(e: DragEvent, date: string) {
		e.preventDefault();
		if (drag && allowed(date)) {
			data.pinSession(drag.itemId, drag.from, date, drag.minutes, drag.pinned);
			select(date);
		}
		drag = null;
		over = null;
	}
	const target = (date: string) => ({
		ondragover: (e: DragEvent) => {
			if (drag && allowed(date)) {
				e.preventDefault();
				over = date;
			}
		},
		ondragleave: () => over === date && (over = null),
		ondrop: (e: DragEvent) => drop(e, date)
	});
	function cellLabel(d: Day) {
		const status = d.past
			? m.cal_cell_done({ time: fmtMinutes(d.done) })
			: d.cap
				? m.cal_cell_planned({ used: fmtMinutes(d.used), cap: fmtMinutes(d.cap) })
				: m.cal_cell_off();
		return m.cal_cell_label({ day: `${longWeekday(d.date)} ${dayMonth(d.date)}`, status, due: d.dues.length ? m.cal_cell_due({ count: d.dues.length }) : '' });
	}

	const cal: Cal = {
		get today() {
			return today;
		},
		get selected() {
			return selected;
		},
		get drag() {
			return drag;
		},
		day: dayOf,
		ink: inkOf,
		title: (id) => itemOf(id)?.title ?? '',
		code: (id) => data.projectById.get(projectOf(id) ?? '')?.code ?? '',
		exam: (id) => data.isExam(id),
		edit: (id) => (ui.editing = id),
		can: (date) => !!drag && allowed(date),
		isOver: (date) => over === date,
		target,
		cell: (date) => ({
			role: 'button',
			tabindex: 0,
			'aria-pressed': date === selected,
			'aria-label': cellLabel(dayOf(date)),
			onclick: () => select(date),
			onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), select(date)),
			...target(date)
		}),
		handle: (date, c) => ({
			draggable: 'true',
			ondragstart: (e: DragEvent) => {
				drag = { itemId: c.item_id, from: date, minutes: c.minutes, pinned: c.pinned };
				e.dataTransfer?.setData('text/plain', itemOf(c.item_id)?.title ?? '');
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			},
			ondragend: () => ((drag = null), (over = null))
		})
	};

	// the rail is built one task after the month, so opening the page is two shorter tasks (it fades in anyway)
	let railed = $state(false);
	$effect(() => {
		const t = setTimeout(() => (railed = true));
		return () => clearTimeout(t);
	});
	const sel = $derived(dayOf(selected));
	const selOverride = $derived(data.overrides.find((o) => o.date === selected));
	// the next days with deadlines after the one selected
	const coming = $derived(
		[...dueByDate.keys()]
			.filter((d) => d > selected && d >= today)
			.sort()
			.slice(0, COMING)
			.map(dayOf)
	);

	// Import dialog: the same "Your calendars" section as in Settings.
	let importDialog: HTMLDialogElement;
	// its contents mount on first open, so Google's script (~100 KB) loads only for someone who imports
	let importOpened = $state(false);

	/** Download upcoming study sessions and deadlines (for the projects shown) as an .ics file. */
	function exportIcs() {
		const code = (itemId: string) => data.projectById.get(projectOf(itemId) ?? '')?.code ?? '';
		const sessions = [...byDate.values()]
			.filter((d) => d.date >= today)
			.flatMap((d) =>
				d.chunks.map((c) => ({ itemId: c.item_id, date: d.date, title: itemOf(c.item_id)?.title ?? '', minutes: c.minutes, project: code(c.item_id) }))
			);
		const deadlines = data.items
			.filter((i) => !i.done_at && filters.visible(i.project_id) && localDate(i.due_at) >= today)
			.map((i) => ({ itemId: i.id, at: i.due_at, title: i.title, kind: data.isExam(i.id) ? 'exam' : '', project: code(i.id) }));
		const url = URL.createObjectURL(new Blob([toIcs(sessions, deadlines)], { type: 'text/calendar;charset=utf-8' }));
		const a = Object.assign(document.createElement('a'), { href: url, download: `${m.cal_export_file()}-${today}.ics` });
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
</script>

<svelte:head><title>{m.cal_title()}</title></svelte:head>

<div class="app-page cal-page">
	<header class="page-head">
		<h1>{m.nav_calendar()}</h1>
		<div class="tools">
			<div class="seg" role="group" aria-label={m.cal_view_label()}>
				{#each VIEWS as v (v.id)}
					<Tooltip text={v.tip()}><button aria-pressed={prefs.view === v.id} onclick={() => setPrefs({ view: v.id })}><Icon name={v.icon} size={15} />{v.label()}</button></Tooltip>
				{/each}
			</div>
			<FilterChips />
			<div class="end">
				<Tooltip text={m.cal_import_title()}><button class="btn" onclick={() => ((importOpened = true), importDialog.showModal())}>
					<Icon name="calendar" size={15} />{m.nav_import()}
				</button></Tooltip>
				<Tooltip text={m.cal_export_title()}><button class="btn" onclick={exportIcs}>
					<Icon name="import" size={15} />{m.cal_export()}
				</button></Tooltip>
			</div>
		</div>
	</header>

	<dialog
		bind:this={importDialog}
		class="modal"
		aria-labelledby="import-cal-h"
		onclick={(e) => e.target === importDialog && importDialog.close()}
	>
		<div class="modal-body">
			<header class="mh">
				<h2 id="import-cal-h">{m.cal_your_calendars()}</h2>
				<span class="meta">{data.calendars.length}</span>
				<button class="btn btn-ghost icon-btn" aria-label={m.common_close()} onclick={() => importDialog.close()}><Icon name="x" size={16} /></button>
			</header>
			{#if importOpened}<CalendarSources />{/if}
		</div>
	</dialog>

	<!-- month and load share the layout, so the rail stays put between them -->
	{#key prefs.view === 'agenda'}
		<div class="view" class:dragging={!!drag}>
			{#if prefs.view === 'agenda'}
				<Agenda {cal} {grid} {month} {monthLabel} {dir} {go} {home} />
			{:else}
				<div class="layout">
					<section class="card cal" aria-labelledby="month-h">
						<div class="bar">
							<h2 id="month-h">{monthLabel}</h2>
							<div class="nav">
								<button class="btn btn-ghost icon-btn" aria-label={m.cal_prev_month()} onclick={() => go(-1)}><Icon name="left" size={16} /></button>
								<button class="btn" onclick={home}>{m.cal_today()}</button>
								<button class="btn btn-ghost icon-btn" aria-label={m.cal_next_month()} onclick={() => go(1)}><Icon name="right" size={16} /></button>
							</div>
						</div>
						<MonthGrid {cal} {grid} {month} detailed={prefs.view === 'load'} {dir} />
					</section>

					<aside class="card panel" aria-labelledby="day-h">
						{#if railed}{#key selected}
							<div class="rail">
								<h2 id="day-h">{longWeekday(selected)}, {dayMonth(selected)}</h2>
								<p class="meta num">
									{#if selected < today}
										{m.cal_worked({ time: fmtMinutes(sel.done) })}
									{:else if sel.cap}
										{m.cal_cell_planned({ used: fmtMinutes(sel.used), cap: fmtMinutes(sel.cap) })}
									{:else}
										{m.cal_day_off()}
									{/if}
									{#if selected >= today && data.busyByDate[selected] && !selOverride}
										<span class="busy-note">{m.cal_busy({ time: data.busyByDate[selected] >= 1440 ? m.cal_all_day() : fmtMinutes(data.busyByDate[selected]) })}</span>
									{/if}
								</p>
								{#if selected >= today && sel.cap}
									<div class="meter"><i class:full={sel.used > sel.cap} style="width: {Math.min(100, (sel.used / sel.cap) * 100)}%"></i></div>
								{/if}

								{#if sel.dues.length}
									<p class="lbl">{m.cal_due()}</p>
									<ul class="list">
										{#each sel.dues as it (it.id)}
											<li><ProjectTag project={data.projectById.get(it.project_id)} /><button class="edit-link t" onclick={() => (ui.editing = it.id)}>{it.title}</button><span class="kind">{kindLabel(data.kindOf(it.id))}</span></li>
										{/each}
									</ul>
								{/if}

								{#if selected >= today}
									<p class="lbl">{m.cal_sessions()}</p>
									{#if sel.chunks.length}
										<ul class="sessions" aria-label={m.cal_sessions()}>
											{#each sel.chunks as c (c.item_id + c.pinned)}
												{@const item = itemOf(c.item_id)}
												<li>
													<div class="top" {...cal.handle(selected, c)}>
														<i style="background: {inkOf(c.item_id)}"></i>
														<button class="edit-link t" onclick={() => (ui.editing = c.item_id)}>{item?.title}</button>
														<b class="num">{fmtMinutes(c.minutes)}</b>
													</div>
													<div class="acts">
														{#if c.pinned}<span class="tag"><Icon name="pin" size={12} />{m.cal_pinned()}</span>{/if}
														<label class="move">
															<span>{m.cal_move_to()}</span>
															<input
																class="input"
																type="date"
																value={selected}
																min={today}
																max={item ? lastWorkDay(item, today, data.isExam(item.id)) : undefined}
																onchange={(e) => {
																	const to = e.currentTarget.value;
																	if (item && to && canPin(item, to, today, data.isExam(item.id))) {
																		data.pinSession(c.item_id, selected, to, c.minutes, c.pinned);
																		select(to);
																	}
																}}
															/>
														</label>
														{#if c.pinned}
															<button class="btn btn-ghost" onclick={() => data.unpin(c.item_id, selected)}>{m.cal_unpin()}</button>
														{:else}
															<button class="btn btn-ghost" onclick={() => data.pinSession(c.item_id, selected, selected, c.minutes, false)}>{m.cal_pin_here()}</button>
														{/if}
													</div>
												</li>
											{/each}
										</ul>
									{:else}
										<p class="none">{sel.cap ? m.cal_free_time() : m.cal_no_work_time()}</p>
									{/if}

									{#if selOverride || sel.cap}
										<button class="btn dayoff" onclick={() => data.setOverride(selected, selOverride ? null : 0)}>
											{selOverride ? (selOverride.minutes ? m.cal_reset_hours() : m.cal_undo_day_off()) : m.cal_mark_day_off()}
										</button>
									{/if}
								{/if}

								{#if coming.length}
									<p class="lbl">{m.cal_coming_up()}</p>
									<ul class="coming">
										{#each coming as d (d.date)}
											<li>
												<button class="up" onclick={() => select(d.date)} aria-label={cellLabel(d)}>
													<span class="w"><small>{parseDay(d.date).toLocaleDateString(getLocale(), { weekday: 'short' })}</small><b class="num">{parseDay(d.date).getDate()}</b></span>
													<span class="l">
														{#each d.dues as it (it.id)}
															<span class="flag" class:exam={data.isExam(it.id)} style="--c: {inkOf(it.id)}"><i></i><span>{it.title}</span><em>{cal.code(it.id)}</em></span>
														{/each}
														{#if d.cap}
															<span class="meter"><i class:full={d.used > d.cap} style="width: {Math.min(100, (d.used / d.cap) * 100)}%"></i></span>
															<small class="num">{m.cal_of({ used: fmtMinutes(d.used), cap: fmtMinutes(d.cap) })}</small>
														{/if}
													</span>
												</button>
											</li>
										{/each}
									</ul>
								{/if}
							</div>
						{/key}{/if}
					</aside>
				</div>
			{/if}
		</div>
	{/key}
</div>

<style>
	.app-page {
		--page-w: 1640px;
	}
	/* centered on every screen size */
	.modal {
		width: min(560px, calc(100vw - 32px));
		max-height: min(86dvh, 760px);
		margin: auto;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.modal[open] {
		animation: modal-in 0.35s var(--ease-out-expo);
	}
	.modal::backdrop {
		background: var(--overlay);
		animation: fade-in 0.3s ease-out;
	}
	@keyframes modal-in {
		from {
			transform: translateY(8px) scale(0.98);
			opacity: 0;
		}
	}
	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}
	.modal-body {
		padding: 16px 18px 20px;
	}
	.mh {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: -2px -6px 14px 0;
	}
	.mh h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.mh .meta {
		margin-right: auto;
		color: var(--muted);
		font-size: 13px;
	}

	/* the title alone on its line; under it the switches on the left, Import and Export on the right */
	.page-head {
		flex-direction: column;
		align-items: stretch;
		gap: 12px;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.tools .btn {
		flex: none;
	}
	/* Import and Export stay together on the right, even when the row wraps */
	.end {
		display: flex;
		gap: 8px;
		margin-left: auto;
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
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 26px;
		padding: 0 11px 0 9px;
		border: 0;
		border-radius: 7px;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
		transition:
			background-color 0.2s var(--ease-out-expo),
			color 0.2s var(--ease-out-expo);
	}
	.seg button:hover {
		color: var(--text);
	}
	.seg button[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}

	/* switching views: the new one settles in from just below */
	.view {
		animation: view-in 0.32s var(--ease-out-expo);
	}
	@keyframes view-in {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	.layout {
		display: grid;
		gap: 16px;
		align-items: start;
	}
	.cal {
		padding: 0;
		overflow: hidden;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		padding: 12px 12px 10px 16px;
	}
	.bar h2 {
		flex: 1;
		margin: 0;
		font-size: 17px;
		font-weight: 600;
		text-transform: capitalize;
	}
	.nav {
		display: flex;
		gap: 4px;
	}

	.rail {
		animation: rail-in 0.28s var(--ease-out-expo);
	}
	@keyframes rail-in {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	.panel h2 {
		margin: 0;
		font-size: 17px;
		font-weight: 600;
	}
	.panel .meta {
		margin: 3px 0 0;
		color: var(--muted);
		font-size: 13px;
	}
	.meter {
		display: block;
		height: 6px;
		margin-top: 10px;
		border-radius: 3px;
		background: var(--raised);
		overflow: hidden;
	}
	.meter i {
		display: block;
		height: 100%;
		background: color-mix(in srgb, var(--text) 50%, transparent);
		transition: width 0.5s var(--ease-out-expo);
	}
	.meter i.full {
		background: var(--hatch-danger), var(--danger-wash);
	}
	.busy-note {
		color: var(--warn);
	}
	.lbl {
		margin: 18px 0 6px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	.list,
	.sessions,
	.coming {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.list li {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 6px 0;
	}
	/* the project tag keeps its width (it used to shrink and print over a long title) */
	.list li > :global(.tag) {
		flex: none;
	}
	.list .t {
		flex: 1 1 0;
		min-width: 0;
		font-weight: 500;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.kind {
		flex: none;
		color: var(--muted);
		font-size: 12.5px;
		text-transform: capitalize;
	}
	.sessions li {
		padding: 10px 0;
		border-top: 1px solid var(--line);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 8px;
		cursor: grab;
	}
	.top i {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2.5px;
	}
	.top .t {
		flex: 1;
		min-width: 0;
		font-weight: 500;
	}
	.top b {
		font-weight: 500;
		color: var(--muted);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin: 8px 0 0 16px;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		color: var(--muted);
	}
	.move {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12.5px;
		color: var(--muted);
	}
	.move .input {
		min-height: 32px;
		width: auto;
		padding: 4px 8px;
		font-size: 13px;
	}
	.acts .btn {
		height: 30px;
		font-size: 12.5px;
	}
	.none {
		margin: 0;
		color: var(--muted);
	}
	.dayoff {
		margin-top: 16px;
		width: 100%;
	}

	.coming li + li {
		border-top: 1px solid var(--line);
	}
	.up {
		width: 100%;
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr);
		gap: 10px;
		padding: 9px 6px;
		margin: 0 -6px;
		box-sizing: content-box;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.15s ease-out;
	}
	.up:hover {
		background: var(--hover);
	}
	.w {
		display: flex;
		flex-direction: column;
	}
	.w small {
		font-size: 12px;
		color: var(--muted);
		text-transform: capitalize;
	}
	.w b {
		font-size: 17px;
		font-weight: 600;
		line-height: 1.2;
	}
	.l {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.l .meter {
		margin-top: 2px;
		height: 4px;
	}
	.l small {
		font-size: 12px;
		color: var(--muted);
	}
	.flag {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		padding: 2px 7px 2px 6px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--c) 20%, var(--surface));
		font-size: 12.5px;
		font-weight: 600;
	}
	.flag.exam {
		box-shadow: inset 0 0 0 1.5px var(--warn);
	}
	.flag i {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 2px;
		background: var(--c);
	}
	.flag span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.flag em {
		margin-left: auto;
		flex: none;
		font-style: normal;
		font-weight: 500;
		font-size: 11.5px;
		color: var(--muted);
	}

	@media (min-width: 900px) {
		.layout {
			grid-template-columns: minmax(0, 1fr) 360px;
		}
		.panel {
			position: sticky;
			top: 24px;
		}
	}
	/* A laptop or bigger: the page is one screen tall and the cards take what the head leaves. On a very tall
	   screen they stop growing and the page sits in the middle. The month card keeps its size in every view;
	   the rail scrolls inside itself. */
	@media (min-width: 900px) and (min-height: 700px) {
		/* the shell's room under a page would push this one past the screen */
		:global(main:has(> .app-page.cal-page)) {
			padding-bottom: 0;
		}
		.app-page {
			box-sizing: border-box;
			height: 100dvh;
			justify-content: center;
		}
		.view {
			flex: 1 1 auto;
			min-height: 0;
			max-height: 1000px;
		}
		.layout {
			height: 100%;
			grid-template-rows: minmax(0, 1fr);
			align-items: stretch;
		}
		.cal {
			display: flex;
			flex-direction: column;
		}
		.panel {
			position: static;
			display: flex;
			flex-direction: column;
			padding: 0;
			overflow: hidden;
		}
		.rail {
			flex: 1;
			min-height: 0;
			display: flex;
			flex-direction: column;
			padding: 16px 18px 0;
			overflow-y: auto;
		}
		.rail > * {
			flex: none;
		}
		/* what's coming takes the rest of the rail and scrolls on its own */
		.rail > .coming {
			flex: 1 1 0;
			min-height: 120px;
			overflow-y: auto;
			margin: 0 -18px;
			padding: 0 18px 12px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.view,
		.rail {
			animation: none;
		}
	}
</style>
