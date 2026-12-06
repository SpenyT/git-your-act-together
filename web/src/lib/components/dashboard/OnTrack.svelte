<script lang="ts">
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { filters, scopePlan } from '#lib/state/filters.svelte.js';
	import { forecast, type Forecast } from '#lib/metrics.js';
	import { projectColor } from '#lib/color.js';
	import { dayMonth, daysBetween, fmtMinutes, localDate, parseDay, shortWeekday } from '#lib/date.js';
	import ProjectTag from '../ProjectTag.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import Fold from './Fold.svelte';

	// What is drawn: every row has a runway of tooltip cells, so a busy account (hundreds of tickets) draws the
	// nearest deadlines and counts the rest. The counts above and the shared day scale still use every row.
	const LIMIT = 12;
	const today = $derived(data.today);
	const projectOf = (id: string) => data.itemById.get(id)?.project_id;
	const rows = $derived(
		forecast(scopePlan(data.plan, projectOf), data.items.filter((i) => filters.visible(i.project_id)), data.logs, today, (id) => data.isExam(id))
	);
	const shown = $derived(rows.slice(0, LIMIT));
	const count = (s: Forecast['status']) => rows.filter((r) => r.status === s).length;
	// Every runway shares one day scale, so a deadline 2 days out is visibly shorter than one 2 weeks out.
	const cells = (f: Forecast) => f.days.length + (f.short ? 1 : 0);
	const span = $derived(Math.max(1, ...shown.map(cells)));

	const STATUS = {
		'on-track': { label: m.track_status_on_track, text: (f: Forecast) => m.track_spare({ time: fmtMinutes(f.free) }) },
		tight: { label: m.track_status_tight, text: (f: Forecast) => (f.free ? m.track_spare({ time: fmtMinutes(f.free) }) : m.track_no_spare()) },
		short: { label: m.track_status_short, text: (f: Forecast) => m.track_short_by({ time: fmtMinutes(f.short) }) }
	};
	const pct = (m: number, cap: number) => (cap ? Math.min(100, (m / cap) * 100) : 0);
</script>

<section class="card" aria-labelledby="track-h">
	<div class="card-h">
		<h2 id="track-h">{m.track_title()}</h2>
		<span class="meta counts">
			<span><i class="dot on-track"></i>{m.track_count_on_track({ count: count('on-track') })}</span>
			{#if count('tight')}<span><i class="dot tight"></i>{m.track_count_tight({ count: count('tight') })}</span>{/if}
			{#if count('short')}<span><i class="dot short"></i>{m.track_count_short({ count: count('short') })}</span>{/if}
		</span>
	</div>

	{#if rows.length}
		<p class="legend" aria-hidden="true">
			<span class="from">{m.track_legend_from()}</span>
			<span><i class="k own"></i>{m.track_legend_own()}</span>
			<span><i class="k others"></i>{m.track_legend_others()}</span>
			<span><i class="k free"></i>{m.track_legend_free()}</span>
			<span><i class="k short"></i>{m.track_legend_short()}</span>
			<span><i class="k fin"></i>{m.track_legend_finish()}</span>
		</p>
		<Fold>
		<ul class="rows">
			{#each shown as f, i (f.item.id)}
				{@const due = localDate(f.item.due_at)}
				{@const project = data.projectById.get(f.item.project_id)}
				{@const ink = project ? projectColor(project.color) : 'var(--text)'}
				{@const n = cells(f)}
				{@const fin = f.finish ? f.days.findIndex((d) => d.date === f.finish) : -1}
				<li class="row {f.status}" style="--i: {i}">
					<span class="when" class:late={daysBetween(today, due) < 0}>
						<span>{shortWeekday(due)}</span><b class="num">{parseDay(due).getDate()}</b>
					</span>
					<div class="main">
						<p class="t"><button class="edit-link" onclick={() => (ui.editing = f.item.id)}>{f.item.title}</button></p>
						<p class="m"><ProjectTag {project} /><span class="kind">{kindLabel(data.kindOf(f.item.id))}</span></p>
						<p class="p num">{m.track_progress({ pct: f.pct, time: fmtMinutes(f.remaining) })}</p>
					</div>
					<span class="status num">
						<b>{STATUS[f.status].label()}</b>
						<span>{STATUS[f.status].text(f)}</span>
					</span>

					<div class="lane">
						<Tooltip cells="[data-tip]">
						<div
							class="runway"
							class:intro={ui.intro}
							style="width: {(n / span) * 100}%; --n: {n}"
							role="group"
							aria-label={m.track_runway_label({ days: f.days.length, date: dayMonth(f.lastDay), planned: fmtMinutes(f.placed), finish: f.finish ? m.track_runway_finish({ day: shortWeekday(f.finish) }) : '', others: fmtMinutes(f.others), free: fmtMinutes(f.free), short: f.short ? m.track_runway_short({ time: fmtMinutes(f.short) }) : '' })}
						>
							{#each f.days as d (d.date)}
								<span
									class="day"
									class:off={!d.capacity}
									data-tip={m.track_day_title({ day: `${shortWeekday(d.date)} ${dayMonth(d.date)}`, own: fmtMinutes(d.own), others: fmtMinutes(d.others), free: fmtMinutes(Math.max(0, d.capacity - d.own - d.others)) })}
								>
									<i class="own" style="height: {pct(d.own, d.capacity)}%; background: {ink}"></i>
									<i class="others" style="height: {pct(d.others, d.capacity)}%"></i>
								</span>
							{/each}
							{#if f.short}<span class="day over" data-tip={m.track_short_title({ time: fmtMinutes(f.short) })}></span>{/if}
							{#if fin >= 0}<i class="finish" style="--at: {fin + 1}" data-tip={m.track_finish_title({ day: `${shortWeekday(f.finish!)} ${dayMonth(f.finish!)}` })}></i>{/if}
						</div>
						</Tooltip>
						<!-- every runway starts today (stated in the legend); only its end is labelled -->
						<div class="axis num" style="width: {(n / span) * 100}%" aria-hidden="true">
							{(data.isExam(f.item.id) ? m.track_axis_exam : m.track_axis_due)({ day: `${shortWeekday(due)} ${parseDay(due).getDate()}` })}
						</div>
					</div>
				</li>
			{/each}
		</ul>
		{#if rows.length > LIMIT}<p class="rest">{m.fold_rest({ count: rows.length - LIMIT })}</p>{/if}
		</Fold>
	{:else}
		<p class="none">{filters.ids.length ? m.track_none_filtered() : m.track_none()}</p>
	{/if}
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
	}
	.counts {
		display: flex;
		gap: 12px;
	}
	.counts span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}
	.dot.on-track {
		background: var(--ok);
	}
	.dot.tight {
		background: var(--warn);
	}
	.dot.short {
		background: var(--danger);
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin: -4px 0 6px;
		font-size: 12px;
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.legend .from {
		flex-basis: 100%;
		color: var(--faint);
	}
	.k {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}
	/* "this task" is drawn in each project's own ink, so the key shows several */
	.k.own {
		background: conic-gradient(#6e8bff 0 33%, #f07ab0 0 66%, #3cc8c8 0);
	}
	.k.others,
	.others {
		background: color-mix(in srgb, var(--text) 26%, transparent);
	}
	.k.free {
		background: var(--raised);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.k.short,
	.day.over {
		background: var(--hatch-danger);
		box-shadow: inset 0 0 0 1px var(--danger);
	}
	.k.fin {
		width: 2px;
		height: 12px;
		border-radius: 1px;
		background: var(--text);
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.row {
		display: grid;
		grid-template-columns: 38px minmax(0, 1fr) auto;
		grid-template-areas: 'when main status' 'when lane lane';
		gap: 8px 12px;
		padding: 12px 0 14px;
		border-top: 1px solid var(--line);
	}
	.when {
		grid-area: when;
		display: flex;
		flex-direction: column;
		align-items: center;
		font-size: 11px;
		line-height: 1.15;
		color: var(--muted);
	}
	.when b {
		font-size: 17px;
		font-weight: 600;
		color: var(--text);
	}
	.when.late b {
		color: var(--danger);
	}
	.main {
		grid-area: main;
		min-width: 0;
	}
	.t {
		margin: 0;
		font-weight: 500;
		line-height: 1.3;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.m,
	.p {
		margin: 2px 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: center;
		font-size: 12.5px;
		color: var(--muted);
	}
	.kind {
		text-transform: capitalize;
	}

	.status {
		grid-area: status;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-size: 12.5px;
		line-height: 1.35;
		color: var(--muted);
		white-space: nowrap;
	}
	.status b {
		font-weight: 600;
	}
	.on-track .status b {
		color: var(--ok);
	}
	.tight .status b {
		color: var(--warn);
	}
	.short .status b,
	.short .status span {
		color: var(--danger);
	}

	/* The runway: one cell per day from today to the deadline, filled with this task (project ink)
	   and other work; empty space is free time. The tick marks where this task finishes. */
	.lane {
		grid-area: lane;
		min-width: 0;
	}
	/* no minimum width: a short deadline must look short. The label overhangs instead (see .axis). */
	.runway {
		position: relative;
		height: 26px;
		display: grid;
		grid-template-columns: repeat(var(--n), 1fr);
		gap: 2px;
		transition: width 0.6s var(--ease-out-expo);
	}
	.runway.intro {
		transform-origin: left;
		animation: run 0.9s var(--ease-out-expo) both;
		animation-delay: calc(var(--i) * 50ms);
	}
	@keyframes run {
		from {
			clip-path: inset(0 100% 0 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	.day {
		display: flex;
		flex-direction: column-reverse;
		border-radius: 3px;
		background: var(--raised);
		overflow: hidden;
	}
	.day.off {
		background: var(--hatch-faint), var(--raised);
	}
	.day i {
		display: block;
		transition: height 0.6s var(--ease-out-expo);
	}
	.finish {
		position: absolute;
		top: -3px;
		bottom: -3px;
		left: calc(var(--at) / var(--n) * 100% - 2px);
		width: 2px;
		border-radius: 1px;
		background: var(--text);
		transition: left 0.6s var(--ease-out-expo);
	}
	/* same width as its runway; the label is pinned to the runway's end and overflows leftward when the runway is short */
	.axis {
		display: flex;
		justify-content: flex-end;
		margin-top: 4px;
		font-size: 11px;
		color: var(--muted);
		white-space: nowrap;
		transition: width 0.6s var(--ease-out-expo);
	}

	/* wide screens: the runway sits beside the title, so a row stays about three lines tall */
	@media (min-width: 1100px) {
		.row {
			/* fixed outer tracks so every lane starts at the same x with the same width: one shared day scale */
			grid-template-columns: 38px minmax(0, 0.85fr) minmax(0, 1.35fr) 104px;
			grid-template-areas: 'when main lane status';
			align-items: start;
			gap: 0 16px;
			padding: 12px 0;
		}
		.lane {
			padding-top: 4px;
		}
	}

	.rest {
		margin: 8px 0 0;
		font-size: 12.5px;
		color: var(--faint);
		text-align: center;
	}
	.none {
		margin: 0;
		color: var(--muted);
	}
</style>
