<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { flip } from 'svelte/animate';
	import { crossfade, fade } from 'svelte/transition';
	import { expoOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import { data } from '#lib/state/data.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { act, ui } from '#lib/state/ui.svelte.js';
	import { lastWorkDay } from '#lib/metrics.js';
	import { daysBetween, fmtMinutes, localDate, relativeDay, shortWeekday } from '#lib/date.js';
	import type { Item } from '#lib/supabase.js';
	import ProjectTag from '../ProjectTag.svelte';
	import Num from '../Num.svelte';
	import Icon from '../Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import Fold from './Fold.svelte';

	const ms = () => (prefersReducedMotion.current ? 0 : 420);
	// A ticked task travels to the Done group (and back when unticked); the rest slide into place.
	const [send, receive] = crossfade({ duration: ms, easing: expoOut, fallback: (n) => fade(n, { duration: ms() / 2 }) });
	// Like `send`, but the row leaves the layout where it stands, so the card does not keep its height
	// (and then snap) while the row is still flying to the other group.
	function leave(node: HTMLElement, params: { key: string }) {
		const go = send(node, params);
		return () => {
			const s = getComputedStyle(node);
			const { offsetTop: top, offsetLeft: left, offsetWidth: width } = node;
			Object.assign(node.style, { position: 'absolute', top: `${top - parseFloat(s.marginTop)}px`, left: `${left - parseFloat(s.marginLeft)}px`, width: `${width}px` });
			return go();
		};
	}

	const today = $derived(data.today);
	const capacity = $derived(capacityOn(data, today));
	const chunks = $derived(data.plan.days[0]?.date === today ? data.plan.days[0].chunks : []);
	const logs = $derived(data.logs.filter((l) => l.date === today));
	const plannedMin = $derived(chunks.reduce((s, c) => s + c.minutes, 0));
	const doneMin = $derived(logs.reduce((s, l) => s + l.minutes, 0));
	const free = $derived(Math.max(0, capacity - plannedMin - doneMin));

	const itemOf = (id: string) => data.itemById.get(id);
	const visible = (itemId: string) => filters.visible(itemOf(itemId)?.project_id);
	/** "Midterm 2 › Lecture 7" for a subtask. */
	const label = (item: Item | undefined) => {
		const parent = item?.parent_id ? itemOf(item.parent_id) : undefined;
		return parent ? `${parent.title} › ${item?.title}` : (item?.title ?? '');
	};
	const isOpen = (item: Item | undefined): item is Item => !!item && !item.done_at;

	// Work that isn't planned yet because it waits on something unfinished (until "Start anyway").
	// what holds it back, its own waits and those of what it sits in (its parent items, its project)
	const waitsFor = (item: Item) => data.ws.blockers(item.id).map((id) => ({ id, title: data.nameOf(id) }));
	// One pass for "has subtasks" and "planned today": asking every item about every other item was 800 × 800
	// reads on a busy account, most of a 270 ms frame when Today opened.
	const parents = $derived(new Set(data.items.map((i) => i.parent_id)));
	const planned = $derived(new Set(chunks.map((c) => c.item_id)));
	const waiting = $derived(
		data.items.filter((i) => isOpen(i) && !i.unblocked && !parents.has(i.id) && !planned.has(i.id) && visible(i.id) && waitsFor(i).length).slice(0, 5)
	);
	const skippedToday = $derived(data.skips.filter((s) => s.date === today && isOpen(itemOf(s.item_id)) && visible(s.item_id)));

	function skipToday(itemId: string) {
		void data.skip(itemId, today);
		act(m.today_skipped_toast({ title: label(itemOf(itemId)) }), { undo: () => data.unskip(itemId, today), redo: () => data.skip(itemId, today) });
	}
	// Most urgent first, then the bigger block.
	const open = $derived(
		chunks
			.filter((c) => visible(c.item_id))
			.slice()
			.sort((a, b) => (itemOf(a.item_id)?.due_at ?? '').localeCompare(itemOf(b.item_id)?.due_at ?? '') || b.minutes - a.minutes)
	);
	const done = $derived(logs.filter((l) => visible(l.item_id)));
	const next = $derived(data.plan.days.find((d) => d.date > today && d.chunks.length));

	function due(item: Item | undefined) {
		if (!item) return { text: '', urgent: false };
		const when = relativeDay(localDate(item.due_at), today);
		return {
			text: (data.isExam(item.id) ? m.due_exam : m.due_due)({ when }),
			urgent: daysBetween(today, lastWorkDay(item, today, data.isExam(item.id))) <= 1
		};
	}
	const pct = (m: number) => (capacity ? Math.min(100, (m / capacity) * 100) : 0);
</script>

<section class="card today" aria-labelledby="today-h">
	<div class="card-h">
		<h2 id="today-h">{m.today_title()}</h2>
		<span class="meta"><Num value={doneMin} format={fmtMinutes} /> {m.today_done_of({ total: fmtMinutes(plannedMin + doneMin) })}</span>
	</div>

	<div
		class="meter"
		role="meter"
		aria-label={m.today_meter()}
		aria-valuemin={0}
		aria-valuemax={capacity}
		aria-valuenow={doneMin}
	>
		<i class="m-done" style="width: {pct(doneMin)}%"></i>
		<i class="m-plan" style="left: {pct(doneMin)}%; width: {pct(plannedMin)}%"></i>
	</div>
	<p class="cap num">
		{#if capacity}
			{m.today_available({ time: fmtMinutes(capacity) })} · {free ? m.today_free({ time: fmtMinutes(free) }) : m.today_fully_planned()}
		{:else}
			{m.today_day_off()}
		{/if}
	</p>

	<Fold>
		{#if !data.items.length}
			<div class="empty">
				<p>{m.today_empty()}</p>
				<p class="sub">{m.today_empty_sub()}</p>
				<button class="btn btn-primary" onclick={() => (ui.adding = true)}><Icon name="plus" size={16} />{m.today_add_first()}</button>
			</div>
		{:else}
			<ul class="list" aria-label={m.today_list()}>
				{#each open as c (c.item_id + (c.pinned ? ':pin' : ''))}
					{@const item = itemOf(c.item_id)}
					{@const d = due(item)}
					<li class="row" animate:flip={{ duration: ms(), easing: expoOut }} in:receive={{ key: c.item_id }} out:leave={{ key: c.item_id }}>
						<label class="check">
							<input type="checkbox" aria-label={m.today_mark_done({ title: item?.title ?? '', time: fmtMinutes(c.minutes) })} onchange={() => data.logWork(c.item_id, c.minutes)} />
							<span class="box"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
						</label>
						<div class="main">
							<p class="t"><button class="edit-link" onclick={() => (ui.editing = c.item_id)}>{label(item)}</button></p>
							<p class="m"><ProjectTag project={data.projectById.get(item?.project_id ?? '')} /><span class:urgent={d.urgent}>{d.text}</span></p>
						</div>
						<span class="min num">{fmtMinutes(c.minutes)}</span>
						<Tooltip text={m.today_work_on_title()}><a class="btn btn-ghost icon-btn study" href="/study?item={c.item_id}" aria-label={m.today_work_on({ title: item?.title ?? '' })}><Icon name="play" size={15} /></a></Tooltip>
						{#if c.pinned}
							<span></span>
						{:else}
							<Tooltip text={m.today_skip_title()}><button class="btn btn-ghost icon-btn study" aria-label={m.today_skip({ title: label(item) })} onclick={() => skipToday(c.item_id)}><Icon name="right" size={15} /></button></Tooltip>
						{/if}
					</li>
				{/each}
			</ul>

			{#if !open.length}
				<p class="quiet">
					{#if done.length}{m.today_all_done()}{:else if filters.ids.length}{m.today_nothing_filtered()}{:else}{m.today_nothing()}{/if}
					{#if next}<span class="sub">{m.today_next({ day: shortWeekday(next.date), time: fmtMinutes(next.used) })}</span>{/if}
				</p>
			{/if}

			{#if waiting.length}
				<p class="group">{m.today_waiting()}</p>
				<ul class="list" aria-label={m.today_waiting()}>
					{#each waiting as w (w.id)}
						<li class="row aside">
							<div class="main">
								<p class="t"><button class="edit-link" onclick={() => (ui.editing = w.id)}>{label(w)}</button></p>
								<p class="m"><ProjectTag project={data.projectById.get(w.project_id)} /><span>{m.today_waiting_for({ titles: waitsFor(w).map((x) => x.title).join(', ') })}</span></p>
							</div>
							<button class="btn" onclick={() => data.bringAlong(w.id)}>{m.today_start_anyway()}</button>
						</li>
					{/each}
				</ul>
			{/if}

			{#if skippedToday.length}
				<p class="group">{m.today_skipped_group()}</p>
				<ul class="list" aria-label={m.today_skipped_group()}>
					{#each skippedToday as s (s.item_id)}
						<li class="row aside">
							<div class="main">
								<p class="t"><button class="edit-link" onclick={() => (ui.editing = s.item_id)}>{label(itemOf(s.item_id))}</button></p>
							</div>
							<button class="btn btn-ghost" onclick={() => data.unskip(s.item_id, today)}>{m.today_put_back()}</button>
						</li>
					{/each}
				</ul>
			{/if}

			{#if done.length}
				<p class="group">{m.today_done_group()}</p>
				<ul class="list" aria-label={m.today_done_list()}>
					{#each done as l (l.id)}
						{@const item = itemOf(l.item_id)}
						<li class="row done" animate:flip={{ duration: ms(), easing: expoOut }} in:receive={{ key: l.item_id }} out:leave={{ key: l.item_id }}>
							<label class="check">
								<input type="checkbox" checked aria-label={m.today_undo({ title: item?.title ?? '', time: fmtMinutes(l.minutes) })} onchange={() => data.unlog(l.id)} />
								<span class="box"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
							</label>
							<div class="main">
								<p class="t"><button class="edit-link" onclick={() => (ui.editing = l.item_id)}>{item?.title}</button></p>
								<p class="m"><ProjectTag project={data.projectById.get(item?.project_id ?? '')} /></p>
							</div>
							<span class="min num">{fmtMinutes(l.minutes)}</span>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</Fold>
</section>

<style>
	.today {
		display: flex;
		flex-direction: column;
	}
	.meter {
		flex: none;
		position: relative;
		height: 6px;
		border-radius: 3px;
		background: var(--raised);
		overflow: hidden;
	}
	.meter i {
		position: absolute;
		top: 0;
		bottom: 0;
		transition:
			width 0.7s var(--ease-out-expo),
			left 0.7s var(--ease-out-expo);
	}
	.m-done {
		left: 0;
		background: var(--accent-fill);
		border-radius: 3px;
	}
	.m-plan {
		background: color-mix(in srgb, var(--text) 22%, transparent);
	}
	.cap {
		margin: 8px 0 6px;
		font-size: 12.5px;
		color: var(--muted);
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 28px 1fr auto 32px 32px;
		gap: 10px;
		align-items: center;
		margin: 0 -8px;
		padding: 9px 8px;
		border-radius: 8px;
		transition: background-color 0.15s ease-out;
	}
	.row:hover {
		background: var(--hover);
	}
	/* waiting / skipped: a title and one action, no checkbox */
	.row.aside {
		grid-template-columns: 1fr auto;
	}
	.row.aside::before {
		left: 8px;
	}
	/* hairline between rows, inset to the text and hidden next to a hovered row */
	.row + .row::before {
		content: '';
		position: absolute;
		top: 0;
		left: 46px;
		right: 8px;
		border-top: 1px solid var(--line);
	}
	.row:hover::before,
	.row:hover + .row::before {
		border-color: transparent;
	}

	.check {
		position: relative;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		cursor: pointer;
	}
	.check input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.box {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 1.5px solid var(--line-strong);
		display: grid;
		place-items: center;
		transition:
			background-color 0.2s var(--ease-out-expo),
			border-color 0.2s var(--ease-out-expo),
			transform 0.25s var(--ease-out-expo);
	}
	.check:hover .box {
		border-color: var(--accent-text);
	}
	.check input:focus-visible + .box {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.box svg {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: var(--on-accent);
		stroke-width: 2.2;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 16;
		stroke-dashoffset: 16;
		transition: stroke-dashoffset 0.35s var(--ease-out-expo) 0.05s;
	}
	.check input:checked + .box {
		background: var(--accent);
		border-color: var(--accent);
		transform: scale(1.06);
	}
	.check input:checked + .box svg {
		stroke-dashoffset: 0;
	}

	.main {
		min-width: 0;
	}
	.t {
		margin: 0;
		font-size: 14.5px;
		font-weight: 500;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m {
		margin: 2px 0 0;
		display: flex;
		gap: 10px;
		align-items: center;
		font-size: 12.5px;
		color: var(--muted);
	}
	.urgent {
		color: var(--warn);
	}
	.min {
		font-size: 13px;
		color: var(--muted);
	}
	.study {
		width: 32px;
		height: 32px;
		color: var(--faint);
	}
	.study:hover {
		color: var(--accent-text);
	}
	.done .t {
		color: var(--muted);
		text-decoration: line-through;
		text-decoration-color: var(--faint);
	}

	.group {
		margin: 14px 0 4px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	.quiet {
		margin: 12px 0 0;
		font-weight: 500;
	}
	.sub {
		display: block;
		margin-top: 2px;
		color: var(--muted);
		font-size: 13px;
		font-weight: 400;
	}
	.empty {
		padding: 18px 0 4px;
	}
	.empty p {
		margin: 0;
		font-weight: 500;
	}
	.empty .btn {
		margin-top: 14px;
	}
</style>
