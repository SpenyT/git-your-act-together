<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { courseColor } from '#lib/color.js';
	import { addDays, dayMonth, daysBetween, fmtMinutes, localDate, monthName, parseDay, relativeDay, shortWeekday } from '#lib/date.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import CourseTag from '#lib/components/CourseTag.svelte';

	const MIN_DAYS = 21;
	const today = $derived(data.today);

	/** Planned minutes per item per day offset, read straight from the plan. */
	const stations = $derived.by(() => {
		const m = new Map<string, { i: number; minutes: number }[]>();
		data.plan.days.forEach((d, i) =>
			d.chunks.forEach((c) => {
				const list = m.get(c.item_id) ?? [];
				const same = list.find((s) => s.i === i);
				if (same) same.minutes += c.minutes;
				else list.push({ i, minutes: c.minutes });
				m.set(c.item_id, list);
			})
		);
		return m;
	});
	const short = $derived(new Map(data.plan.overloaded.map((o) => [o.item_id, o.minutes])));

	const rows = $derived(
		data.courses
			.filter((c) => filters.visible(c.id))
			.map((course) => ({
				course,
				color: courseColor(course.color),
				items: data.items
					.filter((i) => i.course_id === course.id && !i.done_at && (data.loggedByItem.get(i.id) ?? 0) < i.est_minutes)
					.sort((a, b) => a.due_at.localeCompare(b.due_at))
					.map((item) => {
						const due = localDate(item.due_at);
						const dueIdx = daysBetween(today, due);
						const st = stations.get(item.id) ?? [];
						const end = Math.max(0, dueIdx);
						const start = Math.min(end, st.length ? Math.min(...st.map((s) => s.i)) : 0);
						return { item, due, dueIdx, start, end, st, short: short.get(item.id) ?? 0 };
					})
			}))
			.filter((r) => r.items.length)
	);

	const span = $derived(Math.max(MIN_DAYS, ...rows.flatMap((r) => r.items.map((i) => i.end + 4))));
	const dates = $derived(Array.from({ length: span }, (_, i) => addDays(today, i)));
	const isWeekend = (d: string) => [0, 6].includes(parseDay(d).getDay());
	/** Days with no study time: routes skip them, so say why. */
	const offDays = $derived(new Set(dates.filter((d) => capacityOn(data, d) === 0)));
</script>

<svelte:head><title>{m.tl_title()}</title></svelte:head>

<div class="page">
	<header class="ph">
		<div>
			<h1>{m.nav_timeline()}</h1>
			<p class="sub">{m.tl_sub()}</p>
		</div>
		<FilterChips />
	</header>

	{#if !rows.length}
		<div class="card empty">
			<p>{data.items.length ? m.tl_nothing_left() : m.tl_no_deadlines()}</p>
			<button class="btn btn-primary" onclick={() => (ui.adding = true)}>{m.tl_add_item()}</button>
		</div>
	{:else}
		<div class="scroller card" tabindex="-1">
			<div class="tl" class:intro={ui.intro} style="--days: {span}">
				<div class="corner"></div>
				<div class="scale" aria-hidden="true">
					{#each dates as d, i (d)}
						<span class="day" class:we={isWeekend(d)} class:now={i === 0} class:off={offDays.has(d)}>
							{#if i === 0 || d.endsWith('-01')}<b class="mon">{monthName(d)}</b>{/if}
							<span class="wd">{parseDay(d).toLocaleDateString(getLocale(), { weekday: 'narrow' })}</span>
							<span class="dn num">{parseDay(d).getDate()}</span>
						</span>
					{/each}
				</div>

				{#each rows as r, ri (r.course.id)}
					<div class="course-label"><CourseTag course={r.course} name /></div>
					<div class="course-gap"></div>
					{#each r.items as it, ii (it.item.id)}
						<div class="label">
							<p class="t"><button class="edit-link" onclick={() => (ui.editing = it.item.id)}>{it.item.title}</button></p>
							<p class="m">
								<span class="kind">{kindLabel(it.item.kind)}</span>
								<span class:late={it.dueIdx < 0}>{it.dueIdx < 0 ? m.tl_overdue() : relativeDay(it.due, today)}</span>
								{#if it.short}<span class="short num">{m.tl_wont_fit({ time: fmtMinutes(it.short) })}</span>{/if}
							</p>
						</div>
						<div
							class="track"
							style="--c: {r.color}; --s: {it.start}; --e: {it.end}; --row: {ri * 3 + ii}"
							role="img"
							aria-label={m.tl_route_label({ title: it.item.title, count: it.st.length, due: (it.item.kind === 'exam' ? m.tl_route_exam : m.tl_route_due)({ date: dayMonth(it.due) }), short: it.short ? m.track_runway_short({ time: fmtMinutes(it.short) }) : '' })}
						>
							<i class="line"></i>
							{#if it.short}<i class="over"></i>{/if}
							{#each it.st as s (s.i)}
								<i class="st" style="--i: {s.i}; --m: {Math.min(s.minutes, 120)}" title="{dayMonth(dates[s.i] ?? today)} · {fmtMinutes(s.minutes)}"></i>
							{/each}
							<i class="term" class:exam={it.item.kind === 'exam'}></i>
							<span class="tlabel num">{shortWeekday(it.due)} {parseDay(it.due).getDate()}</span>
						</div>
					{/each}
				{/each}

				{#each dates as d, i (d)}
					{#if offDays.has(d)}<i class="offcol" style="--i: {i}" aria-hidden="true"></i>{/if}
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 1280px;
		margin: 0 auto;
		padding: 20px 16px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.ph {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 24px;
	}
	h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	.sub {
		margin: 2px 0 0;
		color: var(--muted);
		max-width: 62ch;
	}

	.scroller {
		padding: 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		margin: 0 -16px;
		border-radius: 0;
		border-left: 0;
		border-right: 0;
	}

	/* Phones: one column; each label is a full-width line above its route, sticky to the left
	   edge while the chart scrolls, so routes get the whole width. */
	.tl {
		--day: 34px;
		--label: 0px;
		position: relative;
		display: grid;
		grid-template-columns: calc(var(--day) * var(--days));
		width: max-content;
		background:
			linear-gradient(to right, var(--accent-wash) 0 var(--day), transparent var(--day)),
			repeating-linear-gradient(to right, transparent 0 calc(var(--day) - 1px), var(--line) calc(var(--day) - 1px) var(--day));
	}
	.tl .corner,
	.tl .course-gap {
		display: none;
	}
	.tl .label,
	.tl .course-label {
		position: sticky;
		left: 0;
		z-index: 2;
		width: 100vw;
		max-width: 100%;
		box-sizing: border-box;
		min-width: 0;
	}
	.tl .label {
		padding: 8px 16px 0;
	}
	.tl .course-label {
		padding: 18px 16px 2px;
	}
	.scale {
		position: sticky;
		top: 0;
		z-index: 3;
		display: grid;
		grid-template-columns: repeat(var(--days), var(--day));
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}
	.day {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 22px 0 8px;
		font-size: 11px;
		line-height: 1.2;
		color: var(--faint);
	}
	.day.we {
		background: color-mix(in srgb, var(--raised) 60%, transparent);
	}
	.day.now {
		background: var(--accent-wash);
		color: var(--accent-text);
	}
	.mon {
		position: absolute;
		top: 5px;
		left: 6px;
		font-size: 11px;
		font-weight: 600;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.dn {
		font-size: 13px;
		font-weight: 500;
		color: var(--muted);
	}
	.now .dn {
		color: var(--accent-text);
		font-weight: 600;
	}
	.day.off .dn {
		color: var(--faint);
		text-decoration: line-through;
	}

	.course-label :global(.tag) {
		color: var(--text);
		font-size: 12.5px;
		font-weight: 600;
	}
	.t {
		margin: 0;
		font-size: 13.5px;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m {
		margin: 1px 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0 8px;
		font-size: 12px;
		color: var(--muted);
	}
	.kind {
		text-transform: capitalize;
	}
	.late,
	.short {
		color: var(--danger);
		font-weight: 500;
	}

	.tl .track {
		position: relative;
		min-height: 34px;
	}
	.line,
	.st,
	.term,
	.over,
	.tlabel {
		z-index: 1;
	}
	/* the route: drawn left to right once, then re-planned in place */
	.line {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--s) + 0.5));
		width: calc(var(--day) * (var(--e) - var(--s)));
		height: 4px;
		margin-top: -2px;
		border-radius: 2px;
		background: var(--c);
		transform-origin: left;
		transition:
			left 0.5s var(--ease-out-expo),
			width 0.5s var(--ease-out-expo);
	}
	/* routes draw in on the session's first screen only */
	.intro .line {
		animation: draw 0.9s var(--ease-out-expo) both;
		animation-delay: calc(var(--row) * 50ms);
	}
	.intro .st {
		animation: pop 0.5s var(--ease-out-expo) both;
		animation-delay: calc(var(--row) * 50ms + 0.3s);
	}
	@keyframes draw {
		from {
			transform: scaleX(0);
		}
	}
	.st,
	.term {
		position: absolute;
		top: 50%;
		border-radius: 50%;
		background: var(--surface);
		transform: translate(-50%, -50%);
		box-sizing: border-box;
		transition: left 0.5s var(--ease-out-expo);
	}
	.st {
		left: calc(var(--day) * (var(--i) + 0.5));
		width: calc(8px + var(--m) / 120 * 8px);
		height: calc(8px + var(--m) / 120 * 8px);
		border: 2px solid var(--c);
	}
	.term {
		left: calc(var(--day) * (var(--e) + 0.5));
		width: 18px;
		height: 18px;
		border: 4px solid var(--c);
	}
	.term.exam::after {
		content: '';
		position: absolute;
		inset: 2px;
		border-radius: 50%;
		background: var(--c);
	}
	@keyframes pop {
		from {
			transform: translate(-50%, -50%) scale(0);
		}
	}
	.tlabel {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--e) + 0.5) + 14px);
		transform: translateY(-50%);
		font-size: 11.5px;
		font-weight: 500;
		color: var(--muted);
		white-space: nowrap;
	}
	/* work that can't fit before the deadline: hatched, so it reads without colour */
	.over {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--e) - 0.6));
		width: calc(var(--day) * 1.1);
		height: 12px;
		margin-top: -6px;
		border-radius: 6px;
		background: var(--hatch-danger), var(--surface);
		box-shadow: inset 0 0 0 1px var(--danger);
	}
	/* days off: hatched columns */
	.offcol {
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(var(--label) + var(--day) * var(--i));
		width: var(--day);
		background: var(--hatch-faint);
		opacity: 0.6;
		pointer-events: none;
	}

	.empty {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.empty p {
		margin: 0;
		font-weight: 500;
	}

	@media (min-width: 900px) {
		.page {
			padding: 28px 32px;
			gap: 20px;
		}
		.scroller {
			margin: 0;
			border-radius: 12px;
			border: 1px solid var(--line);
		}
		.tl {
			--day: 42px;
			--label: 240px;
			grid-template-columns: var(--label) calc(var(--day) * var(--days));
			background: none;
		}
		.tl .corner,
		.tl .course-gap {
			display: block;
		}
		.corner {
			position: sticky;
			left: 0;
			top: 0;
			z-index: 4;
			background: var(--surface);
			border-right: 1px solid var(--line);
			border-bottom: 1px solid var(--line);
		}
		.tl .label,
		.tl .course-label {
			width: auto;
			max-width: none;
			background: var(--surface);
			border-right: 1px solid var(--line);
		}
		.tl .label {
			padding: 8px 12px 8px 16px;
		}
		.tl .course-label {
			padding: 16px 12px 4px 16px;
		}
		.tl .track,
		.tl .course-gap {
			background:
				linear-gradient(to right, var(--accent-wash) 0 var(--day), transparent var(--day)),
				repeating-linear-gradient(to right, transparent 0 calc(var(--day) - 1px), var(--line) calc(var(--day) - 1px) var(--day));
		}
		.tl .track {
			min-height: 50px;
		}
	}
</style>
