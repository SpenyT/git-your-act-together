<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { splitAtCapacity } from '#lib/calendar.js';
	import { fmtMinutes, parseDay } from '#lib/date.js';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import type { Cal, Day } from './cal.js';

	// Simple: each day carries its load (a fill rising with the hours planned) and up to two deadlines.
	// Detailed: deadlines move to a lane above each week; each day draws its sessions as bars against its hours.
	let { cal, grid, month, detailed, dir }: { cal: Cal; grid: string[]; month: string; detailed: boolean; dir: number } = $props();

	const DUE_SHOWN = 2;
	const days = $derived(grid.map((d) => cal.day(d)));
	const weeks = $derived(Array.from({ length: days.length / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7)));
	// bars share one scale across the month: the longest day's hours reach 85% of the cell
	const scale = $derived(Math.max(60, ...days.map((d) => Math.max(d.cap, d.used))) / 0.85);
	const out = (d: string) => d.slice(0, 7) !== month.slice(0, 7);
	const over = (d: Day) => d.used > d.cap;
</script>

{#snippet flags(d: Day)}
	{#each d.dues.slice(0, DUE_SHOWN) as it (it.id)}
		<Tooltip text={`${cal.code(it.id)} · ${it.title}`}><p class="flag" class:exam={cal.exam(it.id)} style="--c: {cal.ink(it.id)}"><i></i><span class="t">{it.title}</span></p></Tooltip>
	{/each}
	{#if d.dues.length > DUE_SHOWN}<span class="more"><span class="long">{m.cal_more({ count: d.dues.length - DUE_SHOWN })}</span><span class="short">+{d.dues.length - DUE_SHOWN}</span></span>{/if}
{/snippet}

{#snippet head(d: Day)}
	<div class="ch">
		<span class="dn num">{parseDay(d.date).getDate()}</span>
		{#if !d.past && d.used}<span class="load num" class:over={over(d)}>{fmtMinutes(d.used)}</span>{/if}
	</div>
{/snippet}

<div class="wk" aria-hidden="true">
	{#each grid.slice(0, 7) as d (d)}<span>{parseDay(d).toLocaleDateString(getLocale(), { weekday: 'short' })}</span>{/each}
</div>
{#key `${month}${detailed}`}
	<div class="frame" class:detailed style="--dir: {dir}">
		{#if !detailed}
			<div class="grid">
				{#each days as d, i (d.date)}
					<div
						class="cell"
						class:out={out(d.date)}
						class:now={d.date === cal.today}
						class:past={d.past}
						class:sel={d.date === cal.selected}
						class:off={!d.cap && !d.past}
						class:can={cal.can(d.date)}
						class:over={cal.isOver(d.date)}
						style="--i: {i}"
						{...cal.cell(d.date)}
					>
						{#if !d.past && d.cap && d.used}<span class="fill" class:full={over(d)} class:top={d.used >= d.cap} style="--f: {Math.min(1, d.used / d.cap)}"></span>{/if}
						{@render head(d)}
						{@render flags(d)}
						{#if d.past && d.done}<span class="done num">{m.cal_cell_done({ time: fmtMinutes(d.done) })}</span>{/if}
					</div>
				{/each}
			</div>
		{:else}
			{#each weeks as week, w (week[0].date)}
				<div class="week" class:quiet={week.every((d) => !d.dues.length)}>
					{#each week as d (d.date)}
						<div class="lane" class:out={out(d.date)}>{@render flags(d)}</div>
					{/each}
					{#each week as d, i (d.date)}
						<div
							class="cell"
							class:out={out(d.date)}
							class:now={d.date === cal.today}
							class:past={d.past}
							class:sel={d.date === cal.selected}
							class:off={!d.cap && !d.past}
							class:can={cal.can(d.date)}
							class:over={cal.isOver(d.date)}
							style="--i: {w * 7 + i}"
							{...cal.cell(d.date)}
						>
							{@render head(d)}
							{#if d.past}
								{#if d.done}<span class="done num">{m.cal_cell_done({ time: fmtMinutes(d.done) })}</span>{/if}
							{:else if d.cap || d.chunks.length}
								<div class="bars">
									{#if d.cap}<span class="cap" style="bottom: {(d.cap / scale) * 100}%"></span>{/if}
									<div class="stack">
									{#each splitAtCapacity(d.chunks, d.cap) as p (p.chunk.item_id + p.chunk.pinned)}
										<Tooltip text={m.cal_pill_title({ title: cal.title(p.chunk.item_id), time: fmtMinutes(p.chunk.minutes), pinned: p.chunk.pinned ? m.cal_pill_pinned_dot() : '' })}>
											<span
												class="bar"
												class:pinned={p.chunk.pinned}
												style="--c: {cal.ink(p.chunk.item_id)}; --h: {(p.chunk.minutes / scale) * 100}%; --o: {p.over / p.chunk.minutes}"
												role="img"
												aria-label={`${cal.title(p.chunk.item_id)}, ${fmtMinutes(p.chunk.minutes)}${p.chunk.pinned ? m.cal_pill_pinned() : ''}`}
												{...cal.handle(d.date, p.chunk)}
											></span>
										</Tooltip>
									{/each}
									</div>
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{/each}
		{/if}
	</div>
{/key}

<style>
	.wk,
	.grid,
	.week {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}
	.wk span {
		padding: 0 8px 8px;
		font-size: 12px;
		color: var(--muted);
		text-transform: capitalize;
	}
	.frame {
		border-top: 1px solid var(--line);
		animation: month-in 0.36s var(--ease-out-expo);
	}
	@keyframes month-in {
		from {
			opacity: 0;
			transform: translateX(calc(var(--dir) * 24px)) translateY(calc((1 - var(--dir) * var(--dir)) * 6px));
		}
	}

	.cell {
		container-type: inline-size;
		position: relative;
		min-width: 0;
		min-height: 76px;
		padding: 6px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		border-right: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
		background: var(--surface);
		cursor: pointer;
		overflow: hidden;
		transition:
			background-color 0.15s ease-out,
			opacity 0.15s ease-out;
	}
	.cell:nth-child(7n),
	.week > .cell:last-child {
		border-right: 0;
	}
	.cell:hover {
		background: var(--hover);
	}
	.cell:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.cell.past {
		background: transparent;
	}
	.cell.off {
		background: var(--hatch-faint), var(--surface);
	}
	.cell.out .dn,
	.cell.past .dn {
		color: var(--faint);
		font-weight: 500;
	}
	.cell.out > :global(*:not(.ch)) {
		opacity: 0.55;
	}
	.cell.sel {
		box-shadow: inset 0 0 0 2px var(--text);
	}
	.cell.now .dn {
		background: var(--accent);
		color: var(--on-accent);
	}
	/* while dragging: days you can pin to light up, the rest step back */
	:global(.dragging) .cell:not(.can) {
		opacity: 0.35;
	}
	.cell.can {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent-text) 55%, transparent);
	}
	.cell.over {
		background: var(--accent-wash);
		box-shadow: inset 0 0 0 2px var(--accent-text);
	}

	.ch {
		position: relative;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 4px;
	}
	.dn {
		min-width: 22px;
		height: 22px;
		padding: 0 5px;
		box-sizing: border-box;
		display: grid;
		place-items: center;
		border-radius: 6px;
		font-size: 13px;
		font-weight: 600;
	}
	.load {
		display: none;
		font-size: 12px;
		color: var(--muted);
	}
	.load.over {
		color: var(--danger);
		font-weight: 600;
	}

	/* the day's load: a neutral fill rising with the hours planned, hatched red when it won't fit */
	.fill {
		position: absolute;
		inset: auto 0 0;
		height: calc(var(--f) * 100%);
		background: color-mix(in srgb, var(--text) 8%, transparent);
		border-top: 2px solid color-mix(in srgb, var(--text) 38%, transparent);
		pointer-events: none;
		transition: height 0.5s var(--ease-out-expo);
		animation: rise 0.7s var(--ease-out-expo) backwards;
		animation-delay: calc(var(--i, 0) * 9ms);
	}
	/* a full day: no level line to sit on the cell's own top edge */
	.fill.top {
		border-top-color: transparent;
	}
	.fill.full {
		background: var(--hatch-danger);
		opacity: 0.4;
		border-top-color: var(--danger);
	}
	@keyframes rise {
		from {
			height: 0;
		}
	}

	.flag {
		position: relative;
		margin: 0;
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		padding: 2px 6px 2px 5px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--c) 20%, var(--surface));
		font-size: 12px;
		font-weight: 600;
		line-height: 1.35;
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
	/* too narrow for words (a phone): a tinted chip with the project's dot; the tip and the rail say the rest */
	.flag .t,
	.more .long {
		display: none;
	}
	.flag {
		align-self: flex-start;
	}
	.more,
	.done {
		position: relative;
		font-size: 11.5px;
		color: var(--muted);
	}
	.done {
		margin-top: auto;
	}

	/* detailed: a lane of deadlines above each week, then the days with their bars */
	.week {
		border-bottom: 1px solid var(--line);
	}
	.week:last-child,
	.week > .cell {
		border-bottom: 0;
	}
	.lane {
		container-type: inline-size;
		min-width: 0;
		min-height: 30px;
		padding: 5px 5px 4px;
		display: flex;
		flex-direction: column;
		gap: 3px;
		background: color-mix(in srgb, var(--text) 2.5%, var(--surface));
		border-right: 1px solid var(--line);
		border-bottom: 1px dashed var(--line);
	}
	/* a week with no deadlines keeps only a sliver of its lane */
	.quiet .lane {
		min-height: 6px;
		padding: 0;
	}
	.lane:nth-child(7) {
		border-right: 0;
	}
	.lane.out > :global(*) {
		opacity: 0.55;
	}
	.detailed .cell {
		min-height: 92px;
	}
	.bars {
		position: relative;
		flex: 1;
		min-height: 48px;
	}
	/* the day's sessions stacked from the baseline: a full day meets the dashed line, what won't fit rises above it hatched */
	.stack {
		position: absolute;
		left: 0;
		bottom: 0;
		width: min(100%, 44px);
		height: 100%;
		display: flex;
		flex-direction: column-reverse;
		gap: 1px;
		transform-origin: bottom;
		animation: grow 0.6s var(--ease-out-expo) backwards;
		animation-delay: calc(var(--i, 0) * 9ms);
	}
	.cap {
		position: absolute;
		left: 0;
		right: 0;
		border-top: 1px dashed var(--line-strong);
	}
	.bar {
		flex: none;
		height: var(--h);
		min-height: 3px;
		border-radius: 2px;
		/* the part past the day's hours (won't fit) is hatched */
		background:
			linear-gradient(to bottom, transparent calc(var(--o) * 100%), var(--c) 0),
			var(--hatch-danger);
		cursor: grab;
		transition: filter 0.15s ease-out;
	}
	.bar:hover {
		filter: brightness(1.15);
	}
	.bar.pinned {
		box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--text) 70%, transparent);
	}
	@keyframes grow {
		from {
			transform: scaleY(0);
		}
	}

	@media (min-width: 900px) {
		.cell {
			min-height: 118px;
			padding: 8px;
			gap: 5px;
		}
		.detailed .cell {
			min-height: 104px;
		}
	}
	/* the page gives the month a fixed height (see the calendar page): the weeks share it, in both styles */
	@media (min-width: 900px) and (min-height: 700px) {
		.frame {
			flex: 1;
			min-height: 0;
			display: grid;
		}
		.grid {
			grid-auto-rows: minmax(0, 1fr);
		}
		/* each week is a lane as tall as its deadlines, then its days; every week's days get the same height,
		   so bars keep one scale across the month */
		.frame.detailed {
			grid-auto-rows: auto minmax(0, 1fr);
		}
		.week {
			grid-row: span 2;
			grid-template-rows: subgrid;
		}
		.cell,
		.detailed .cell {
			min-height: 0;
		}
	}
	/* what fits depends on the cell, not the screen */
	@container (min-width: 64px) {
		.load {
			display: inline;
		}
		.flag .t,
		.more .long {
			display: inline;
		}
		.flag .t {
			display: block;
		}
		.flag {
			align-self: stretch;
		}
		.more .short {
			display: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.frame,
		.fill,
		.stack {
			animation: none;
		}
	}
</style>
