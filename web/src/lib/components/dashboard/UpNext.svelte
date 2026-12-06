<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { fmtMinutes, localDate, relativeDay } from '#lib/date.js';
	import ProjectTag from '../ProjectTag.svelte';
	import Icon from '../Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	// The one thing to do now: today's most urgent planned work (the order Today's plan uses).
	const chunks = $derived(data.plan.days[0]?.date === data.today ? data.plan.days[0].chunks : []);
	const open = $derived(
		chunks
			.filter((c) => filters.visible(data.itemById.get(c.item_id)?.project_id))
			.slice()
			.sort((a, b) => (data.itemById.get(a.item_id)?.due_at ?? '').localeCompare(data.itemById.get(b.item_id)?.due_at ?? '') || b.minutes - a.minutes)
	);
	const next = $derived(open[0]);
	const item = $derived(next && data.itemById.get(next.item_id));
	const parent = $derived(item?.parent_id ? data.itemById.get(item.parent_id) : undefined);
</script>

<section class="card" aria-labelledby="next-h">
	<div class="card-h">
		<h2 id="next-h">{m.next_title()}</h2>
		{#if open.length > 1}<span class="meta">{m.next_more({ count: open.length - 1 })}</span>{/if}
	</div>
	{#if next && item}
		<div class="row">
			<div class="main">
				<p class="t"><button class="edit-link" onclick={() => (ui.editing = item.id)}>{parent ? `${parent.title} › ${item.title}` : item.title}</button></p>
				<p class="m">
					<ProjectTag project={data.projectById.get(item.project_id)} />
					<span>{(data.isExam(item.id) ? m.due_exam : m.due_due)({ when: relativeDay(localDate(item.due_at), data.today) })}</span>
				</p>
			</div>
			<div class="acts">
				<span class="min num">{fmtMinutes(next.minutes)}</span>
			<Tooltip text={m.next_done()}><button class="btn btn-ghost icon-btn" aria-label={m.today_mark_done({ title: item.title, time: fmtMinutes(next.minutes) })} onclick={() => data.logWork(item.id, next.minutes)}>
				<Icon name="check" size={15} />
			</button></Tooltip>
			<a class="btn btn-primary" href="/study?item={item.id}" aria-label={m.next_start_label({ title: item.title })}><Icon name="play" size={15} /><span class="lbl">{m.next_start()}</span></a>
			</div>
		</div>
	{:else}
		<p class="none">{m.next_none()}</p>
	{/if}
</section>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.main {
		flex: 1 1 140px;
		min-width: 0;
	}
	.acts {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-left: auto;
	}
	.t {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m {
		margin: 3px 0 0;
		display: flex;
		gap: 10px;
		align-items: center;
		font-size: 12.5px;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
	}
	.min {
		font-size: 13px;
		color: var(--muted);
	}
	.none {
		margin: 0;
		color: var(--muted);
	}
	/* a narrow tile keeps its row on one line: the time and the button's word go, the actions stay */
	@container (max-width: 340px) {
		.min,
		.lbl {
			display: none;
		}
	}
</style>
