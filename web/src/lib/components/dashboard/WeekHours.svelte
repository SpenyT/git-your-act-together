<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters, scopePlan } from '#lib/state/filters.svelte.js';
	import { weekHours } from '#lib/metrics.js';
	import { dayMonth, fmtMinutes, parseDay, shortWeekday } from '#lib/date.js';
	import Num from '../Num.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	const today = $derived(data.today);
	const projectOf = (id: string) => data.itemById.get(id)?.project_id;
	const days = $derived(
		weekHours(
			scopePlan(data.plan, projectOf),
			data.logs.filter((l) => filters.visible(projectOf(l.item_id))),
			today,
			(d) => capacityOn(data, d)
		)
	);
	const done = $derived(days.reduce((s, d) => s + d.done, 0));
	const left = $derived(days.reduce((s, d) => s + d.planned, 0));
	// Scale to whole hours so the gridlines land on round numbers.
	const top = $derived(Math.max(120, Math.ceil(Math.max(...days.map((d) => Math.max(d.capacity, d.done + d.planned))) / 60) * 60));
	const h = (m: number) => `${(m / top) * 100}%`;
</script>

<section class="card" aria-labelledby="week-h">
	<div class="card-h">
		<h2 id="week-h">{m.week_title()}</h2>
		<span class="meta"><Num value={done} format={fmtMinutes} /> {m.week_done_suffix({ time: fmtMinutes(left) })}</span>
	</div>

	<div class="chart" class:intro={ui.intro} role="group" aria-label={m.week_chart({ done: fmtMinutes(done), left: fmtMinutes(left) })}>
		<div class="grid" aria-hidden="true">
			<span style="bottom: 100%">{fmtMinutes(top)}</span>
			<span style="bottom: 50%">{fmtMinutes(top / 2)}</span>
		</div>
		<Tooltip cells="[data-tip]">
		{#each days as d, i (d.date)}
			<div
				class="col"
				class:today={d.date === today}
				class:past={d.date < today}
				style="--i: {i}"
				data-tip={m.week_day_title({ day: `${shortWeekday(d.date)} ${dayMonth(d.date)}`, done: fmtMinutes(d.done), planned: fmtMinutes(d.planned), available: fmtMinutes(d.capacity) })}
			>
				<div class="plot">
					{#if d.capacity}<i class="cap" style="height: {h(d.capacity)}"></i>{/if}
					<div class="stack">
						<i class="done" style="height: {h(d.done)}"></i>
						<i class="plan" style="height: {h(d.planned)}"></i>
					</div>
				</div>
				<span class="lbl">{parseDay(d.date).toLocaleDateString(getLocale(), { weekday: 'narrow' })}<b class="num">{parseDay(d.date).getDate()}</b></span>
			</div>
		{/each}
		</Tooltip>
	</div>

	<p class="legend" aria-hidden="true">
		<span><i class="k done"></i>{m.week_legend_done()}</span>
		<span><i class="k plan"></i>{m.week_legend_planned()}</span>
		<span><i class="k cap"></i>{m.week_legend_available()}</span>
	</p>
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
	}
	.chart {
		flex: 1 1 0;
		min-height: 0;
		position: relative;
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 8px;
		padding-left: 34px;
	}
	.grid {
		position: absolute;
		inset: 0 0 26px 0;
		pointer-events: none;
	}
	.grid span {
		position: absolute;
		left: 0;
		right: 0;
		transform: translateY(50%);
		font-size: 11px;
		color: var(--faint);
		font-variant-numeric: tabular-nums;
	}
	.grid span::after {
		content: '';
		position: absolute;
		left: 34px;
		right: 0;
		top: 50%;
		border-top: 1px dashed var(--line);
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
	.plot {
		position: relative;
		flex: 1;
		min-height: 36px;
		border-bottom: 1px solid var(--line-strong);
	}
	.plot .cap {
		position: absolute;
		inset: auto 0 0 0;
		border: 1px dashed var(--line-strong);
		border-bottom: 0;
		border-radius: 5px 5px 0 0;
		transition: height 0.6s var(--ease-out-expo);
	}
	.stack {
		position: absolute;
		inset: 0 5px 0;
		display: flex;
		flex-direction: column-reverse;
		gap: 2px;
		transform-origin: bottom;
	}
	.intro .stack {
		animation: grow 0.8s var(--ease-out-expo) both;
		animation-delay: calc(var(--i) * 45ms);
	}
	@keyframes grow {
		from {
			transform: scaleY(0);
		}
	}
	.stack i {
		display: block;
		border-radius: 4px;
		transition: height 0.6s var(--ease-out-expo);
	}
	.stack .done {
		background: var(--accent-fill);
	}
	.stack .plan {
		background: color-mix(in srgb, var(--text) 24%, transparent);
	}
	.past .stack .done {
		background: color-mix(in srgb, var(--accent-fill) 70%, var(--surface));
	}
	.lbl {
		display: flex;
		flex-direction: column;
		align-items: center;
		font-size: 11px;
		line-height: 1.2;
		color: var(--faint);
	}
	.lbl b {
		font-size: 13px;
		font-weight: 500;
		color: var(--muted);
	}
	.today .lbl,
	.today .lbl b {
		color: var(--accent-text);
		font-weight: 600;
	}

	.legend {
		flex: none;
		display: flex;
		gap: 16px;
		margin: 14px 0 0;
		font-size: 12px;
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.k {
		width: 10px;
		height: 10px;
		border-radius: 3px;
	}
	.k.done {
		background: var(--accent-fill);
	}
	.k.plan {
		background: color-mix(in srgb, var(--text) 24%, transparent);
	}
	.k.cap {
		border: 1px dashed var(--muted);
		box-sizing: border-box;
	}
</style>
