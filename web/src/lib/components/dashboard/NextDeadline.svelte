<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { act, ui } from '#lib/state/ui.svelte.js';
	import { forecast } from '#lib/metrics.js';
	import { fmtMinutes, localDate, relativeDay } from '#lib/date.js';
	import CourseTag from '../CourseTag.svelte';

	// The nearest open deadline, counting down, and whether the plan still gets it done in time.
	// A missed deadline doesn't hold the card: the next one coming shows, with a count of what's overdue.
	// Only when nothing is coming does the card show an overdue item, with the actions for it.
	let now = $state(Date.now());
	onMount(() => {
		const t = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(t);
	});
	const late = (x: { item: { due_at: string } }) => new Date(x.item.due_at).getTime() < now;
	const all = $derived(forecast(data.plan, data.items, data.logs, data.today).filter((x) => filters.visible(x.item.course_id)));
	const overdue = $derived(all.filter(late));
	const f = $derived(all.find((x) => !late(x)) ?? overdue[0]);
	const isLate = $derived(!!f && late(f));
	const hours = $derived(f ? Math.floor((new Date(f.item.due_at).getTime() - now) / 3_600_000) : 0);
	// time logged toward the estimate: empty at the start, full when it is all done
	const bar = $derived(f ? f.pct / 100 : 0);

	function markDone() {
		if (!f) return;
		const { id, title } = f.item;
		const at = new Date().toISOString();
		void data.updateItem(id, { done_at: at });
		act(m.item_marked_done_toast({ title }), { undo: () => data.updateItem(id, { done_at: null }), redo: () => data.updateItem(id, { done_at: at }) });
	}
	const status = $derived(f ? { 'on-track': m.track_status_on_track, tight: m.track_status_tight, short: m.track_status_short }[f.status]() : '');
</script>

<section class="card" aria-labelledby="due-h">
	<div class="card-h">
		<h2 id="due-h">{m.due_title()}</h2>
		{#if f && !isLate}<span class="status {f.status}">{status}</span>{/if}
	</div>
	{#if f}
		<p class="count num">
			{#if isLate}
				<b class="late">{m.due_overdue()}</b>
			{:else if hours < 48}
				<b>{hours}</b><span>{m.due_hours_left({ count: hours })}</span>
			{:else}
				<b>{Math.floor(hours / 24)}</b><span>{m.due_days_left({ count: Math.floor(hours / 24) })}</span>
			{/if}
		</p>
		{#if isLate}
			<div class="acts">
				<button class="btn btn-primary" onclick={markDone}>{m.item_mark_done()}</button>
				<button class="btn" onclick={() => (ui.editing = f.item.id)}>{m.due_reschedule()}</button>
			</div>
		{:else if f.remaining > 0}
			<div class="prog {f.status}">
				<div class="bar" role="presentation"><i style="width: {bar * 100}%"></i></div>
				<p>{m.due_planned({ planned: fmtMinutes(f.placed), left: fmtMinutes(f.remaining) })}</p>
			</div>
		{/if}
		<div class="what">
			<p class="t"><button class="edit-link" onclick={() => (ui.editing = f.item.id)}>{f.item.title}</button></p>
			<p class="m">
				<CourseTag course={data.courseById.get(f.item.course_id)} />
				<span>{(f.item.kind === 'exam' ? m.due_exam : m.due_due)({ when: relativeDay(localDate(f.item.due_at), data.today) })}</span>
				{#if f.short}<span class="short">{m.track_short_by({ time: fmtMinutes(f.short) })}</span>{/if}
			</p>
			{#if overdue.length && !isLate}
				<p class="m"><button class="edit-link short" onclick={() => (ui.editing = overdue[0].item.id)}>{m.due_more_overdue({ count: overdue.length })}</button></p>
			{/if}
		</div>
	{:else}
		<p class="none">{m.track_none()}</p>
	{/if}
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
		aspect-ratio: 1; /* a square where its height is free (a phone); its tile decides elsewhere */
		container-type: inline-size;
	}
	/* half a phone: the number, the bar and the title. The wording that goes with them is dropped, not wrapped. */
	@container (max-width: 200px) {
		.status,
		.prog p,
		.m span {
			display: none;
		}
		.count {
			flex-direction: column;
			align-items: flex-start;
			gap: 0;
		}
		.count b {
			font-size: 32px;
		}
	}
	/* one desktop column: too narrow for the heading, which stays for screen readers */
	@container (max-width: 90px) {
		.card-h h2 {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.count span {
			display: none;
		}
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 10px;
	}
	.prog {
		margin-top: 8px;
	}
	.prog p {
		margin: 4px 0 0;
		font-size: 12.5px;
		color: var(--muted);
	}
	.bar {
		height: 4px;
		border-radius: 2px;
		background: var(--raised);
		overflow: hidden;
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--accent-fill);
		transition: width 0.5s var(--ease-out-expo);
	}
	.what {
		margin-top: auto;
	}
	.status {
		font-size: 12.5px;
		font-weight: 500;
	}
	.on-track {
		color: var(--ok);
	}
	.tight {
		color: var(--warn);
	}
	.short {
		color: var(--danger);
	}
	.count {
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.count b {
		font-size: 40px;
		font-weight: 650;
		line-height: 1;
		letter-spacing: -0.02em;
	}
	.count b.late {
		font-size: 22px;
		color: var(--danger);
	}
	.count span {
		color: var(--muted);
		font-size: 13px;
	}
	.t {
		margin: 4px 0 0;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m {
		margin: 2px 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: center;
		font-size: 12.5px;
		color: var(--muted);
	}
	.none {
		margin: 0;
		color: var(--muted);
	}
</style>
