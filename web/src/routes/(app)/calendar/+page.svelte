<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters, scopePlan } from '#lib/state/filters.svelte.js';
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

	const SHOWN = 3;
	const DUE_SHOWN = 2;
	const today = $derived(data.today);
	let month = $state(shiftMonth(data.today, 0));
	let selected = $state(data.today);
	const grid = $derived(monthGrid(month));
	const monthLabel = $derived(parseDay(month).toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' }));

	const itemOf = (id: string) => data.itemById.get(id);
	const projectOf = (id: string) => itemOf(id)?.project_id;
	const inkOf = (id: string) => {
		const c = data.projectById.get(projectOf(id) ?? '');
		return c ? projectColor(c.color) : 'var(--muted)';
	};
	const byDate = $derived(new Map(scopePlan(data.plan, projectOf).days.map((d) => [d.date, d])));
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

	// Drag a session onto another day to pin it there.
	let drag = $state<{ itemId: string; from: string; minutes: number; pinned: boolean } | null>(null);
	let over = $state<string | null>(null);
	function allowed(date: string) {
		const item = drag && itemOf(drag.itemId);
		return !!item && date !== drag!.from && canPin(item, date, today, data.isExam(item.id));
	}
	function drop(e: DragEvent, date: string) {
		e.preventDefault();
		if (drag && allowed(date)) {
			data.pinSession(drag.itemId, drag.from, date, drag.minutes, drag.pinned);
			selected = date;
		}
		drag = null;
		over = null;
	}

	const sel = $derived(byDate.get(selected));
	const selCap = $derived(capacityOn(data, selected));
	const selOverride = $derived(data.overrides.find((o) => o.date === selected));
	const go = (n: number) => (month = shiftMonth(month, n));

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

<div class="app-page">
	<header class="page-head">
		<div>
			<h1>{m.nav_calendar()}</h1>
			<p class="sub">{m.cal_sub()}</p>
		</div>
		<div class="tools">
			<FilterChips />
			<Tooltip text={m.cal_import_title()}><button class="btn" onclick={() => ((importOpened = true), importDialog.showModal())}>
				<Icon name="calendar" size={15} />{m.nav_import()}
			</button></Tooltip>
			<Tooltip text={m.cal_export_title()}><button class="btn" onclick={exportIcs}>
				<Icon name="import" size={15} />{m.cal_export()}
			</button></Tooltip>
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

	<div class="layout">
		<section class="card cal" class:dragging={!!drag} aria-labelledby="month-h">
			<div class="bar">
				<h2 id="month-h">{monthLabel}</h2>
				<div class="nav">
					<button class="btn btn-ghost icon-btn" aria-label={m.cal_prev_month()} onclick={() => go(-1)}><Icon name="left" size={16} /></button>
					<button class="btn" onclick={() => ((month = shiftMonth(today, 0)), (selected = today))}>{m.cal_today()}</button>
					<button class="btn btn-ghost icon-btn" aria-label={m.cal_next_month()} onclick={() => go(1)}><Icon name="right" size={16} /></button>
				</div>
			</div>

			<div class="wk" aria-hidden="true">
				{#each grid.slice(0, 7) as d (d)}<span>{parseDay(d).toLocaleDateString(getLocale(), { weekday: 'short' })}</span>{/each}
			</div>
			<div class="grid">
				{#each grid as d (d)}
					{@const day = byDate.get(d)}
					{@const cap = capacityOn(data, d)}
					{@const past = d < today}
					{@const dues = dueByDate.get(d) ?? []}
					{@const chunks = past ? [] : (day?.chunks ?? [])}
					<div
						class="cell"
						class:out={d.slice(0, 7) !== month.slice(0, 7)}
						class:now={d === today}
						class:past
						class:sel={d === selected}
						class:off={!cap && !past}
						class:can={!!drag && allowed(d)}
						class:over={over === d}
						role="button"
						tabindex="0"
						aria-pressed={d === selected}
						aria-label={m.cal_cell_label({ day: `${longWeekday(d)} ${dayMonth(d)}`, status: past ? m.cal_cell_done({ time: fmtMinutes(doneByDate.get(d) ?? 0) }) : cap ? m.cal_cell_planned({ used: fmtMinutes(day?.used ?? 0), cap: fmtMinutes(cap) }) : m.cal_cell_off(), due: dues.length ? m.cal_cell_due({ count: dues.length }) : '' })}
						onclick={() => (selected = d)}
						onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), (selected = d))}
						ondragover={(e) => {
							if (drag && allowed(d)) {
								e.preventDefault();
								over = d;
							}
						}}
						ondragleave={() => over === d && (over = null)}
						ondrop={(e) => drop(e, d)}
					>
						<div class="ch">
							<span class="dn num">{parseDay(d).getDate()}</span>
							{#if !past && cap}<span class="load num">{fmtMinutes(day?.used ?? 0)}</span>{/if}
						</div>
						{#if !past && cap}
							<div class="meter"><i class:full={(day?.used ?? 0) > cap} style="width: {Math.min(100, ((day?.used ?? 0) / cap) * 100)}%"></i></div>
						{/if}
						{#each dues.slice(0, DUE_SHOWN) as it (it.id)}
							<Tooltip text={it.title}><p class="due" style="--c: {inkOf(it.id)}"><i></i><span>{it.title}</span></p></Tooltip>
						{/each}
						{#if dues.length > DUE_SHOWN}<span class="more">{m.cal_more({ count: dues.length - DUE_SHOWN })}</span>{/if}
						{#each chunks.slice(0, SHOWN) as c (c.item_id + c.pinned)}
							<Tooltip text={m.cal_pill_title({ title: itemOf(c.item_id)?.title ?? '', time: fmtMinutes(c.minutes), pinned: c.pinned ? m.cal_pill_pinned_dot() : '' })}>
							<span
								class="pill"
								class:pinned={c.pinned}
								style="--c: {inkOf(c.item_id)}"
								draggable="true"
								role="img"
								aria-label={`${itemOf(c.item_id)?.title}, ${fmtMinutes(c.minutes)}${c.pinned ? m.cal_pill_pinned() : ''}`}
								ondragstart={(e) => {
									drag = { itemId: c.item_id, from: d, minutes: c.minutes, pinned: c.pinned };
									e.dataTransfer?.setData('text/plain', itemOf(c.item_id)?.title ?? '');
									if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
								}}
								ondragend={() => ((drag = null), (over = null))}
							>
								<i></i><span class="pt">{itemOf(c.item_id)?.title}</span><b class="num">{fmtMinutes(c.minutes)}</b>{#if c.pinned}<Icon name="pin" size={11} />{/if}
							</span>
							</Tooltip>
						{/each}
						{#if chunks.length > SHOWN}<span class="more">{m.cal_more({ count: chunks.length - SHOWN })}</span>{/if}
						{#if past && doneByDate.get(d)}<span class="done num">{m.cal_cell_done({ time: fmtMinutes(doneByDate.get(d)!) })}</span>{/if}
					</div>
				{/each}
			</div>
		</section>

		<aside class="card panel" aria-labelledby="day-h">
			<h2 id="day-h">{longWeekday(selected)}, {dayMonth(selected)}</h2>
			<p class="meta num">
				{#if selected < today}
					{m.cal_worked({ time: fmtMinutes(doneByDate.get(selected) ?? 0) })}
				{:else if selCap}
					{m.cal_cell_planned({ used: fmtMinutes(sel?.used ?? 0), cap: fmtMinutes(selCap) })}
				{:else}
					{m.cal_day_off()}
				{/if}
				{#if selected >= today && data.busyByDate[selected] && !selOverride}
					<span class="busy-note">{m.cal_busy({ time: data.busyByDate[selected] >= 1440 ? m.cal_all_day() : fmtMinutes(data.busyByDate[selected]) })}</span>
				{/if}
			</p>

			{#if (dueByDate.get(selected) ?? []).length}
				<p class="lbl">{m.cal_due()}</p>
				<ul class="list">
					{#each dueByDate.get(selected) ?? [] as it (it.id)}
						<li><ProjectTag project={data.projectById.get(it.project_id)} /><button class="edit-link t" onclick={() => (ui.editing = it.id)}>{it.title}</button><span class="kind">{kindLabel(data.kindOf(it.id))}</span></li>
					{/each}
				</ul>
			{/if}

			{#if selected >= today}
				<p class="lbl">{m.cal_sessions()}</p>
				{#if sel?.chunks.length}
					<ul class="sessions">
						{#each sel.chunks as c (c.item_id + c.pinned)}
							{@const item = itemOf(c.item_id)}
							<li>
								<div class="top">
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
													selected = to;
													if (to.slice(0, 7) !== month.slice(0, 7)) month = shiftMonth(to, 0);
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
					<p class="none">{selCap ? m.cal_free_time() : m.cal_no_work_time()}</p>
				{/if}

				{#if selOverride || selCap}
					<button class="btn dayoff" onclick={() => data.setOverride(selected, selOverride ? null : 0)}>
						{selOverride ? (selOverride.minutes ? m.cal_reset_hours() : m.cal_undo_day_off()) : m.cal_mark_day_off()}
					</button>
				{/if}
			{/if}
		</aside>
	</div>
</div>

<style>
	.app-page {
		--page-w: 1400px;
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
	.tools {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		max-width: 100%;
	}
	.tools :global(.filters) {
		min-width: 0;
	}
	.tools .btn {
		flex: none;
	}
	.layout {
		display: grid;
		gap: 16px;
		align-items: start;
	}

	.cal {
		padding: 14px 12px 12px;
	}
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 0 4px 10px;
	}
	.bar h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.nav {
		display: flex;
		gap: 4px;
	}
	.wk,
	.grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 4px;
	}
	.wk span {
		padding: 0 4px 6px;
		font-size: 11.5px;
		color: var(--muted);
		text-align: center;
	}

	.cell {
		container-type: inline-size;
		position: relative;
		min-height: 64px;
		padding: 6px 5px;
		display: flex;
		flex-direction: column;
		gap: 3px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		cursor: pointer;
		min-width: 0;
		transition:
			background-color 0.15s ease-out,
			border-color 0.15s ease-out,
			opacity 0.15s ease-out;
	}
	.cell:hover {
		background: var(--hover);
	}
	/* neighbouring months: only the date fades; their sessions stay fully usable */
	.cell.out .dn {
		color: var(--faint);
		font-weight: 500;
	}
	.cell.past {
		background: transparent;
	}
	.cell.off {
		background: var(--hatch-faint), var(--surface);
	}
	.cell.sel {
		border-color: var(--line-strong);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.cell.now .dn {
		background: var(--accent);
		color: var(--on-accent);
	}
	/* while dragging: days you can pin to light up, the rest step back */
	.dragging .cell:not(.can) {
		opacity: 0.35;
	}
	.cell.can {
		border-color: color-mix(in srgb, var(--accent-text) 55%, transparent);
	}
	.cell.over {
		background: var(--accent-wash);
		box-shadow: inset 0 0 0 2px var(--accent-text);
	}

	.ch {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 4px;
	}
	.dn {
		min-width: 20px;
		height: 20px;
		padding: 0 4px;
		box-sizing: border-box;
		display: grid;
		place-items: center;
		border-radius: 10px;
		font-size: 12px;
		font-weight: 600;
	}
	.load {
		font-size: 11px;
		color: var(--muted);
		display: none;
	}
	.meter {
		height: 3px;
		border-radius: 2px;
		background: var(--raised);
		overflow: hidden;
	}
	.meter i {
		display: block;
		height: 100%;
		background: color-mix(in srgb, var(--text) 45%, transparent);
		transition: width 0.5s var(--ease-out-expo);
	}
	.meter i.full {
		background: var(--warn);
	}
	.due {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 11px;
		font-weight: 600;
		min-width: 0;
	}
	.due i {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		border: 2px solid var(--c);
		box-sizing: border-box;
	}
	.due span {
		display: none;
		overflow: hidden;
		text-overflow: ellipsis;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow-wrap: anywhere;
	}
	.due {
		align-items: flex-start;
	}
	.due i {
		margin-top: 3px;
	}
	.pill {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		padding: 2px 5px;
		border-radius: 5px;
		background: var(--raised);
		font-size: 11px;
		cursor: pointer;
	}
	.pill i {
		flex: none;
		width: 6px;
		height: 6px;
		border-radius: 2px;
		background: var(--c);
	}
	.pill.pinned {
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.pill :global(svg) {
		flex: none;
		color: var(--muted);
	}
	.pt,
	.pill b {
		display: none;
	}
	.pill b {
		margin-left: auto;
		font-weight: 500;
		color: var(--muted);
	}
	.pt {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.more,
	.done {
		font-size: 10.5px;
		color: var(--muted);
	}

	.panel h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.panel .meta {
		margin: 2px 0 0;
		color: var(--muted);
		font-size: 13px;
	}
	.busy-note {
		color: var(--warn);
	}
	.lbl {
		margin: 16px 0 6px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	.list,
	.sessions {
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

	@media (min-width: 900px) {
		.layout {
			grid-template-columns: minmax(0, 1fr) 320px;
		}
		.panel {
			position: sticky;
			top: 24px;
		}
		.cell {
			min-height: 112px;
			padding: 7px;
		}
	}
	/* what fits depends on the cell, not the screen: titles and hours from 56px of room, minutes from 92px */
	@container (min-width: 56px) {
		.load,
		.pt {
			display: inline;
		}
		.due span {
			display: -webkit-box;
		}
	}
	@container (min-width: 92px) {
		.pill b {
			display: inline;
		}
	}
</style>
