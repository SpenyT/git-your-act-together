<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { fmtMinutes } from '#lib/date.js';
	import CourseTag from './CourseTag.svelte';

	/** The item the timer is on, whether it can be changed, and how to change it. */
	let { itemId, locked, pick }: { itemId: string; locked: boolean; pick: (id: string) => void } = $props();

	// Today's plan as it already is in the store (the plan is computed once, here it is only read).
	const chunks = $derived(data.plan.days[0]?.date === data.today ? data.plan.days[0].chunks : []);
	const logs = $derived(data.logs.filter((l) => l.date === data.today));
	const title = (id: string) => data.itemById.get(id)?.title ?? '';
	const tag = (id: string) => data.courseById.get(data.itemById.get(id)?.course_id ?? '');
</script>

<section class="card" aria-labelledby="todo-h">
	<div class="card-h"><h2 id="todo-h">{m.today_title()}</h2></div>
	{#if chunks.length || logs.length}
		<ul class="list">
			{#each chunks as c (c.item_id + (c.pinned ? ':pin' : ''))}
				<li class="row" aria-current={c.item_id === itemId ? 'true' : undefined}>
					<input type="checkbox" aria-label={m.today_mark_done({ title: title(c.item_id), time: fmtMinutes(c.minutes) })} onchange={() => data.logWork(c.item_id, c.minutes)} />
					<span class="t">{title(c.item_id)}</span>
					<CourseTag course={tag(c.item_id)} />
					<span class="min num">{fmtMinutes(c.minutes)}</span>
					<button class="btn btn-ghost" disabled={locked || c.item_id === itemId} onclick={() => pick(c.item_id)}>{m.timer_todo_time({ title: title(c.item_id) })}</button>
				</li>
			{/each}
			{#each logs as l (l.id)}
				<li class="row done">
					<input type="checkbox" checked aria-label={m.today_undo({ title: title(l.item_id), time: fmtMinutes(l.minutes) })} onchange={() => data.unlog(l.id)} />
					<span class="t">{title(l.item_id)}</span>
					<CourseTag course={tag(l.item_id)} />
					<span class="min num">{fmtMinutes(l.minutes)}</span>
					<span></span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="quiet">{m.today_nothing()}</p>
	{/if}
</section>

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.row {
		display: grid;
		grid-template-columns: 20px 1fr auto auto auto;
		gap: 10px;
		align-items: center;
		padding: 8px 6px;
		border-radius: 8px;
	}
	.row + .row {
		border-top: 1px solid var(--line);
	}
	.row[aria-current='true'] {
		background: color-mix(in srgb, var(--accent) 12%, transparent);
	}
	.t {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 500;
	}
	.done .t {
		color: var(--muted);
		text-decoration: line-through;
	}
	.min {
		color: var(--muted);
		font-size: 13px;
	}
	.quiet {
		margin: 0;
		color: var(--muted);
	}
	@media (max-width: 520px) {
		.row {
			grid-template-columns: 20px 1fr auto;
		}
		.row > :nth-child(3) {
			display: none;
		}
		.row .btn {
			grid-column: 2 / -1;
			justify-self: start;
		}
	}
</style>
