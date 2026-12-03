<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { forecast } from '#lib/metrics.js';
	import { fmtMinutes, localDate, relativeDay } from '#lib/date.js';
	import CourseTag from '../CourseTag.svelte';

	// The nearest open deadline, counting down, and whether the plan still gets it done in time.
	const f = $derived(forecast(data.plan, data.items, data.logs, data.today).find((x) => filters.visible(x.item.course_id)));
	let now = $state(Date.now());
	onMount(() => {
		const t = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(t);
	});
	const hours = $derived(f ? Math.floor((new Date(f.item.due_at).getTime() - now) / 3_600_000) : 0);
	const status = $derived(f ? { 'on-track': m.track_status_on_track, tight: m.track_status_tight, short: m.track_status_short }[f.status]() : '');
</script>

<section class="card" aria-labelledby="due-h">
	<div class="card-h">
		<h2 id="due-h">{m.due_title()}</h2>
		{#if f}<span class="status {f.status}">{status}</span>{/if}
	</div>
	{#if f}
		<p class="count num">
			{#if hours < 0}
				<b class="late">{m.due_overdue()}</b>
			{:else if hours < 48}
				<b>{hours}</b><span>{m.due_hours_left({ count: hours })}</span>
			{:else}
				<b>{Math.floor(hours / 24)}</b><span>{m.due_days_left({ count: Math.floor(hours / 24) })}</span>
			{/if}
		</p>
		<div class="what">
			<p class="t"><button class="edit-link" onclick={() => (ui.editing = f.item.id)}>{f.item.title}</button></p>
			<p class="m">
				<CourseTag course={data.courseById.get(f.item.course_id)} />
				<span>{(f.item.kind === 'exam' ? m.due_exam : m.due_due)({ when: relativeDay(localDate(f.item.due_at), data.today) })}</span>
				{#if f.short}<span class="short">{m.track_short_by({ time: fmtMinutes(f.short) })}</span>{/if}
			</p>
		</div>
	{:else}
		<p class="none">{m.track_none()}</p>
	{/if}
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
	}
	.what {
		margin-top: auto;
		padding-top: 6px;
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
		font-size: 44px;
		font-weight: 650;
		line-height: 1.1;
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
		margin: 6px 0 0;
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
