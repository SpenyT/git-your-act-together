<script lang="ts">
	import { fmtPercent } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters, scopePlan } from '#lib/state/filters.svelte.js';
	import { workloadAhead } from '#lib/metrics.js';
	import { dayMonth, fmtMinutes } from '#lib/date.js';
	import Num from '../Num.svelte';

	const projectOf = (id: string) => data.itemById.get(id)?.project_id;
	const weeks = $derived(
		workloadAhead(
			scopePlan(data.plan, projectOf),
			data.items.filter((i) => filters.visible(i.project_id)),
			data.today,
			(d) => capacityOn(data, d),
			(id) => data.isExam(id)
		)
	);
	const planned = $derived(weeks.reduce((s, w) => s + w.planned + w.short, 0));
	const top = $derived(Math.max(60, ...weeks.map((w) => Math.max(w.capacity, w.planned + w.short))));
	const h = (m: number) => `${(m / top) * 100}%`;
	const load = (w: (typeof weeks)[number]) => (w.capacity ? Math.round(((w.planned + w.short) / w.capacity) * 100) : 0);
	const tone = (w: (typeof weeks)[number]) => (load(w) >= 90 ? 'tight' : 'ok') + (w.short ? ' short' : '');
</script>

<section class="card" aria-labelledby="load-h">
	<div class="card-h">
		<h2 id="load-h">{m.load_title()}</h2>
		<span class="meta"><Num value={planned} format={fmtMinutes} /> {m.load_ahead()}</span>
	</div>

	<div class="weeks" class:intro={ui.intro}>
		{#each weeks as w, i (w.start)}
			<div
				class="wk {tone(w)}"
				style="--i: {i}"
				role="img"
				aria-label={m.load_week_label({ when: i === 0 ? m.load_next7() : m.load_7_from({ date: dayMonth(w.start) }), planned: fmtMinutes(w.planned), available: fmtMinutes(w.capacity), short: w.short ? m.track_runway_short({ time: fmtMinutes(w.short) }) : '' })}
			>
				<div class="plot">
					<i class="cap" style="height: {h(w.capacity)}"></i>
					<div class="stack">
						<i class="plan" style="height: {h(w.planned)}"></i>
						{#if w.short}<i class="short" style="height: {h(w.short)}"></i>{/if}
					</div>
				</div>
				<p class="pct num">{fmtPercent(load(w))}{#if w.short}<span class="sh">{m.load_short({ time: fmtMinutes(w.short) })}</span>{/if}</p>
				<p class="lbl">{i === 0 ? m.load_next7() : m.load_from({ date: dayMonth(w.start) })}</p>
			</div>
		{/each}
	</div>
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
	}
	.weeks {
		flex: 1 1 0;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
	}
	.wk {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.plot {
		position: relative;
		flex: 1;
		min-height: 36px;
		border-bottom: 1px solid var(--line-strong);
	}
	.cap {
		position: absolute;
		inset: auto 0 0 0;
		background: var(--raised);
		border: 1px dashed var(--line-strong);
		border-bottom: 0;
		border-radius: 6px 6px 0 0;
		transition: height 0.6s var(--ease-out-expo);
	}
	.stack {
		position: absolute;
		inset: 0 8px 0;
		display: flex;
		flex-direction: column-reverse;
		gap: 2px;
		transform-origin: bottom;
	}
	.intro .stack {
		animation: grow 0.8s var(--ease-out-expo) both;
		animation-delay: calc(var(--i) * 70ms + 120ms);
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
	/* Load stays neutral; amber only past 90%. Red is reserved for the hatched work that won't fit. */
	.plan {
		background: color-mix(in srgb, var(--text) 30%, transparent);
	}
	.tight .plan {
		background: color-mix(in srgb, var(--warn) 75%, var(--surface));
	}
	.stack .short {
		background: var(--hatch-danger);
		box-shadow: inset 0 0 0 1px var(--danger);
	}
	.pct {
		margin: 8px 0 0;
		font-size: 15px;
		font-weight: 600;
	}
	.tight .pct {
		color: var(--warn);
	}
	.sh {
		display: block;
		font-size: 12px;
		font-weight: 500;
		color: var(--danger);
	}
	.lbl {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
</style>
