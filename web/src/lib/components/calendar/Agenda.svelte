<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { agendaDays, splitAtCapacity } from '#lib/calendar.js';
	import { fmtMinutes, localDate, parseDay } from '#lib/date.js';
	import Icon from '#lib/components/Icon.svelte';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import type { Cal } from './cal.js';

	// The agenda: a readable row per day (deadlines, the day's load split by project, its sessions),
	// with the month beside it as a heat map to jump around in.
	let {
		cal,
		grid,
		month,
		monthLabel,
		dir,
		go,
		home
	}: { cal: Cal; grid: string[]; month: string; monthLabel: string; dir: number; go: (n: number) => void; home: () => void } = $props();

	const rows = $derived(agendaDays(month, cal.today).map((d) => cal.day(d)));
	const mini = $derived(grid.map((d) => cal.day(d)));
	const next = $derived(
		data.items
			.filter((i) => !i.done_at && localDate(i.due_at) >= cal.today)
			.map((i) => ({ i, day: cal.day(localDate(i.due_at)) }))
			.filter(({ i, day }) => day.dues.includes(i))
			.sort((a, b) => (a.i.due_at < b.i.due_at ? -1 : 1))
			.slice(0, 5)
	);
	const weekday = (d: string, style: 'short' | 'long') => parseDay(d).toLocaleDateString(getLocale(), { weekday: style });
	// on a phone the month folds to the week of the day picked (or today), so the days come first
	let whole = $state(false);
	const focus = $derived(Math.max(0, mini.findIndex((d) => d.date === (mini.some((x) => x.date === cal.selected) ? cal.selected : cal.today))));
	const shownWeek = $derived(focus - (focus % 7));

	// a day picked in the month scrolls its row into view
	function jump(d: string) {
		const row = document.getElementById(`ag-${d}`);
		if (!row) return;
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		row.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
	}
</script>

<div class="agenda-view">
	<aside class="card nav" class:whole aria-labelledby="ag-month">
		<div class="mh">
			<h2 id="ag-month">{monthLabel}</h2>
			<button class="btn btn-ghost icon-btn" aria-label={m.cal_prev_month()} onclick={() => go(-1)}><Icon name="left" size={16} /></button>
			<button class="btn" onclick={home}>{m.cal_today()}</button>
			<button class="btn btn-ghost icon-btn" aria-label={m.cal_next_month()} onclick={() => go(1)}><Icon name="right" size={16} /></button>
		</div>
		<div class="wk" aria-hidden="true">
			{#each grid.slice(0, 7) as d (d)}<span>{parseDay(d).toLocaleDateString(getLocale(), { weekday: 'narrow' })}</span>{/each}
		</div>
		{#key month}
			<div class="heat" style="--dir: {dir}">
				{#each mini as d, i (d.date)}
					{@const heavy = !d.past && d.cap ? Math.min(1, d.used / d.cap) : 0}
					<div
						class="d num"
						class:out={d.date.slice(0, 7) !== month.slice(0, 7)}
						class:past={d.past}
						class:off={!d.past && !d.cap}
						class:full={!d.past && d.used > d.cap}
						class:now={d.date === cal.today}
						class:sel={d.date === cal.selected}
						class:fold={i < shownWeek || i >= shownWeek + 7}
						class:can={cal.can(d.date)}
						class:over={cal.isOver(d.date)}
						style="--h: {heavy}; --i: {i}"
						{...cal.cell(d.date)}
						onclickcapture={() => jump(d.date)}
					>
						{parseDay(d.date).getDate()}
						{#if d.dues.length}<span class="ticks">{#each d.dues.slice(0, 3) as it (it.id)}<i style="--c: {cal.ink(it.id)}"></i>{/each}</span>{/if}
					</div>
				{/each}
			</div>
		{/key}
		<button class="btn btn-ghost fold-btn" aria-expanded={whole} onclick={() => (whole = !whole)}>
			{whole ? m.cal_show_week() : m.cal_show_month()}<span class="chev" aria-hidden="true"><Icon name="right" size={14} /></span>
		</button>
		<div class="legend">
			<span><i class="l1"></i>{m.cal_legend_light()}</span>
			<span><i class="l2"></i>{m.cal_legend_full()}</span>
			<span><i class="l3"></i>{m.cal_legend_wont_fit()}</span>
			<span><i class="l4"></i>{m.cal_day_off()}</span>
		</div>
		<div class="next">
			<h3>{m.cal_next_deadlines()}</h3>
			{#each next as { i } (i.id)}
				<p>
					<span class="when num">{weekday(localDate(i.due_at), 'short')} {parseDay(localDate(i.due_at)).getDate()}</span>
					<button class="edit-link t" onclick={() => cal.edit(i.id)}>{i.title}</button>
					<ProjectTag project={data.projectById.get(i.project_id)} />
				</p>
			{:else}
				<p class="none">{m.cal_nothing_coming()}</p>
			{/each}
		</div>
	</aside>

	{#key month}
		<section class="card agenda" style="--dir: {dir}" aria-label={monthLabel}>
			{#each rows as d, r (d.date)}
				{@const parts = splitAtCapacity(d.chunks, d.cap)}
				{@const width = Math.max(d.cap, d.used)}
				<article id="ag-{d.date}" class="day" class:now={d.date === cal.today} class:sel={d.date === cal.selected} class:can={cal.can(d.date)} class:over={cal.isOver(d.date)} style="--r: {Math.min(r, 12)}" {...cal.target(d.date)}>
					<div class="date">
						<small>{#if d.date === cal.today}{m.cal_today()}{:else}<span class="long">{weekday(d.date, 'long')}</span><span class="short">{weekday(d.date, 'short')}</span>{/if}</small>
						<b class="num">{parseDay(d.date).getDate()}</b>
					</div>
					<div class="main">
						{#each d.dues as it (it.id)}
							<div class="due-row" class:exam={cal.exam(it.id)} style="--c: {cal.ink(it.id)}">
								<span class="flag">{m.cal_due_flag()}</span>
								<button class="edit-link t" onclick={(e) => (e.stopPropagation(), cal.edit(it.id))}>{it.title}</button>
								<span class="r"><ProjectTag project={data.projectById.get(it.project_id)} /><span class="kind">{kindLabel(data.kindOf(it.id))}</span></span>
							</div>
						{/each}
						{#if d.past}
							<p class="quiet num">{d.done ? m.cal_cell_done({ time: fmtMinutes(d.done) }) : m.cal_free_time()}</p>
						{:else if d.cap || d.chunks.length}
							<div class="load">
								<div class="track">
									{#each parts as p (p.chunk.item_id + p.chunk.pinned)}
										{#if p.fit}<b style="--c: {cal.ink(p.chunk.item_id)}; width: {(p.fit / width) * 100}%"></b>{/if}
										{#if p.over}<b class="full" style="width: {(p.over / width) * 100}%"></b>{/if}
									{/each}
								</div>
								<span class="n num" class:full={d.used > d.cap}>{m.cal_of({ used: fmtMinutes(d.used), cap: fmtMinutes(d.cap) })}</span>
							</div>
							{#if d.chunks.length}
								<div class="sess">
									{#each d.chunks as c (c.item_id + c.pinned)}
										<span class="s" style="--c: {cal.ink(c.item_id)}" {...cal.handle(d.date, c)}>
											<i></i><button class="edit-link" onclick={(e) => (e.stopPropagation(), cal.edit(c.item_id))}>{cal.title(c.item_id)}</button>
											<b class="num">{fmtMinutes(c.minutes)}</b>
											{#if c.pinned}<Icon name="pin" size={12} />{/if}
										</span>
									{/each}
								</div>
							{:else}
								<p class="quiet">{m.cal_free_time()}</p>
							{/if}
						{:else}
							<p class="quiet off"><i></i>{m.cal_no_work_time()}</p>
						{/if}
					</div>
				</article>
			{:else}
				<p class="quiet empty">{m.cal_agenda_empty()}</p>
			{/each}
		</section>
	{/key}
</div>

<style>
	.agenda-view {
		display: grid;
		gap: 16px;
		align-items: start;
	}
	.nav {
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.mh {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.mh h2 {
		flex: 1;
		margin: 0;
		font-size: 15px;
		font-weight: 600;
		text-transform: capitalize;
	}
	.wk,
	.heat {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 4px;
	}
	.wk span {
		font-size: 11px;
		color: var(--faint);
		text-align: center;
		text-transform: uppercase;
	}
	.heat {
		animation: slide 0.36s var(--ease-out-expo);
	}
	/* each day tinted by how full it is; red hatch when it won't fit, faint hatch on days off */
	.d {
		position: relative;
		aspect-ratio: 1;
		display: grid;
		place-items: center;
		border-radius: 7px;
		font-size: 13px;
		font-weight: 500;
		background: color-mix(in srgb, var(--text) calc(var(--h) * 26%), transparent);
		cursor: pointer;
		transition:
			background-color 0.3s var(--ease-out-expo),
			box-shadow 0.15s ease-out;
		animation: fade 0.5s var(--ease-out-expo) backwards;
		animation-delay: calc(var(--i) * 6ms);
	}
	.d:hover {
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.d:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.d.past {
		color: var(--faint);
	}
	.d.out {
		opacity: 0.4;
	}
	.d.off {
		background: var(--hatch-faint);
		color: var(--muted);
	}
	.d.full {
		background: var(--hatch-danger), var(--danger-wash);
	}
	.d.now {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.d.sel {
		box-shadow: inset 0 0 0 2px var(--text);
	}
	:global(.dragging) .d:not(.can) {
		opacity: 0.35;
	}
	.d.over {
		background: var(--accent-wash);
		box-shadow: inset 0 0 0 2px var(--accent-text);
	}
	.ticks {
		position: absolute;
		bottom: 3px;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		gap: 2px;
	}
	.ticks i {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--c);
		box-shadow: 0 0 0 1.5px var(--surface);
	}
	/* phone: one week until asked for the month */
	.nav:not(.whole) .d.fold,
	.nav:not(.whole) .legend {
		display: none;
	}
	.fold-btn {
		align-self: center;
		height: 30px;
		font-size: 12.5px;
	}
	.chev {
		display: inline-flex;
		transform: rotate(90deg);
		transition: transform 0.25s var(--ease-out-expo);
	}
	.whole .chev {
		transform: rotate(-90deg);
	}
	.date .long {
		display: none;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
		font-size: 12px;
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.legend i {
		width: 12px;
		height: 12px;
		border-radius: 3px;
	}
	.l1 {
		background: color-mix(in srgb, var(--text) 12%, transparent);
	}
	.l2 {
		background: color-mix(in srgb, var(--text) 26%, transparent);
	}
	.l3 {
		background: var(--hatch-danger), var(--danger-wash);
	}
	.l4 {
		background: var(--hatch-faint);
	}
	/* on a phone the agenda right below already lists every deadline */
	.next {
		display: none;
		flex-direction: column;
		gap: 6px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.next h3 {
		margin: 0 0 2px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	.next p {
		margin: 0;
		display: grid;
		grid-template-columns: 52px minmax(0, 1fr) auto;
		gap: 8px;
		align-items: center;
		font-size: 13px;
	}
	.when {
		color: var(--muted);
		text-transform: capitalize;
	}
	.next .t {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: left;
	}

	.agenda {
		padding: 0;
		overflow: hidden;
		animation: slide 0.36s var(--ease-out-expo);
	}
	@keyframes slide {
		from {
			opacity: 0;
			transform: translateX(calc(var(--dir) * 24px)) translateY(calc((1 - var(--dir) * var(--dir)) * 6px));
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	.day {
		scroll-margin-top: 16px;
		display: grid;
		grid-template-columns: 76px minmax(0, 1fr);
		border-bottom: 1px solid var(--line);
		transition: background-color 0.15s ease-out;
	}
	.day:last-child {
		border-bottom: 0;
	}
	.day:hover {
		background: color-mix(in srgb, var(--text) 2%, transparent);
	}
	.day.sel {
		background: color-mix(in srgb, var(--text) 3.5%, transparent);
	}
	.day.over {
		background: var(--accent-wash);
	}
	:global(.dragging) .day:not(.can) {
		opacity: 0.4;
	}
	.date {
		padding: 14px 0 14px 16px;
		display: flex;
		flex-direction: column;
	}
	.date small {
		font-size: 12px;
		color: var(--muted);
		text-transform: capitalize;
	}
	.date b {
		font-size: 22px;
		font-weight: 600;
		line-height: 1.15;
	}
	.day.now .date small,
	.day.now .date b {
		color: var(--accent-text);
	}
	.main {
		min-width: 0;
		padding: 14px 16px 14px 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.due-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		padding: 9px 12px;
		border-radius: 10px;
		border: 1px solid color-mix(in srgb, var(--c) 40%, var(--line));
		background: color-mix(in srgb, var(--c) 9%, var(--raised));
	}
	.due-row.exam {
		border-color: var(--warn);
		box-shadow: inset 0 0 0 1px var(--warn);
	}
	.due-row .flag {
		padding: 2px 7px;
		border-radius: 5px;
		background: var(--c);
		color: var(--on-accent);
		font-size: 11px;
		font-weight: 700;
	}
	.due-row .t {
		min-width: 0;
		font-size: 15px;
		font-weight: 600;
		text-align: left;
		overflow-wrap: anywhere;
	}
	.due-row .r {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.kind {
		font-size: 12px;
		color: var(--muted);
		text-transform: capitalize;
	}
	.load {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.track {
		flex: 1;
		height: 10px;
		display: flex;
		gap: 2px;
		border-radius: 5px;
		background: var(--raised);
		overflow: hidden;
		transform-origin: left;
		animation: grow-x 0.7s var(--ease-out-expo) backwards;
		animation-delay: calc(var(--r) * 30ms + 60ms);
	}
	.track b {
		display: block;
		height: 100%;
		background: var(--c);
		transition: width 0.5s var(--ease-out-expo);
	}
	.track b.full {
		background: var(--hatch-danger), var(--danger-wash);
	}
	@keyframes grow-x {
		from {
			transform: scaleX(0);
		}
	}
	.n {
		flex: none;
		font-size: 13px;
		color: var(--muted);
	}
	.n.full {
		color: var(--danger);
		font-weight: 600;
	}
	.sess {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.s {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		padding: 0 10px;
		max-width: 100%;
		box-sizing: border-box;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		font-size: 13px;
		cursor: grab;
		transition: border-color 0.15s ease-out;
	}
	.s:hover {
		border-color: var(--line-strong);
	}
	.s i {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2px;
		background: var(--c);
	}
	.s .edit-link {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.s b {
		font-weight: 600;
		color: var(--muted);
	}
	.s :global(svg) {
		color: var(--muted);
	}
	.quiet {
		margin: 0;
		font-size: 13px;
		color: var(--muted);
	}
	.quiet.off {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.quiet.off i {
		width: 28px;
		height: 10px;
		border-radius: 3px;
		background: var(--hatch-faint);
	}
	.empty {
		padding: 24px;
	}

	@media (min-width: 900px) {
		.next {
			display: flex;
		}
		.nav:not(.whole) .d.fold {
			display: grid;
		}
		.nav:not(.whole) .legend {
			display: flex;
		}
		.fold-btn,
		.date .short {
			display: none;
		}
		.date .long {
			display: inline;
		}
		.agenda-view {
			grid-template-columns: 300px minmax(0, 1fr);
		}
		.nav {
			position: sticky;
			top: 24px;
		}
		.day {
			grid-template-columns: 96px minmax(0, 1fr);
		}
		.date {
			padding-left: 20px;
		}
	}
	/* the calendar page gives the view a fixed height: both cards fill it and scroll inside */
	@media (min-width: 900px) and (min-height: 700px) {
		.agenda-view {
			height: 100%;
			grid-template-rows: minmax(0, 1fr);
			align-items: stretch;
		}
		.nav {
			position: static;
			overflow-y: auto;
		}
		.agenda {
			overflow-y: auto;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.heat,
		.d,
		.agenda,
		.track {
			animation: none;
		}
	}
</style>
