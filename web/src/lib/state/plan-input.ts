import type { PlanInput } from '../engine/index.js';
import type { Row } from '../supabase.js';
import { localDate, parseDay } from '../date-core.js';

/** Daily study minutes for a weekday the user hasn't set yet. */
export const DEFAULT_DAILY_MINUTES = 120;

interface Rows {
	items: Row<'items'>[];
	logs: Row<'logs'>[];
	availability: Row<'availability'>[];
	overrides: Row<'day_overrides'>[];
	pins?: Row<'pins'>[];
	/** item_id waits on depends_on. */
	deps?: Row<'item_deps'>[];
	skips?: Row<'skips'>[];
	/** Busy minutes per day from the student's enabled calendars. */
	busyByDate?: Record<string, number>;
}

/**
 * Minutes available on a date. A day set by hand (override) is taken as is; otherwise it's the
 * weekday's hours minus busy time from imported calendars, never below zero.
 */
export function capacityOn(rows: Pick<Rows, 'availability' | 'overrides' | 'busyByDate'>, date: string): number {
	const override = rows.overrides.find((o) => o.date === date);
	if (override) return override.minutes;
	const weekday = parseDay(date).getDay();
	const base = rows.availability.find((a) => a.weekday === weekday)?.minutes ?? DEFAULT_DAILY_MINUTES;
	return Math.max(0, base - (rows.busyByDate?.[date] ?? 0));
}

/**
 * Turns stored rows into the engine's input. The plan itself is never stored.
 * `dayOf` maps a due timestamp to its calendar day: the browser's own zone by default, the
 * user's saved zone on the server (the `mcp` function).
 */
export function buildPlanInput(rows: Rows, today: string, dayOf: (iso: string) => string = localDate): PlanInput {
	const logged = new Map<string, number>();
	let doneToday = 0;
	// Items already worked on today: their session for today is done, so they aren't planned again
	// today (they'd show twice on Today: under Done and as an open row).
	const workedToday = new Set<string>();
	for (const l of rows.logs) {
		logged.set(l.item_id, (logged.get(l.item_id) ?? 0) + l.minutes);
		if (l.date === today) {
			doneToday += l.minutes;
			workedToday.add(l.item_id);
		}
	}

	const overrides: Record<string, number> = Object.fromEntries(
		rows.overrides.map((o) => [o.date, o.minutes])
	);
	// Days with calendar busy time get their reduced capacity (hand-set days keep theirs).
	for (const date of Object.keys(rows.busyByDate ?? {})) if (!(date in overrides)) overrides[date] = capacityOn(rows, date);
	// Time already worked today is spent, so the planner doesn't refill the day.
	overrides[today] = Math.max(0, capacityOn(rows, today) - doneToday);

	// Subtasks: a parent with subtasks isn't planned itself, its subtasks are. They inherit its
	// kind (an exam's study still ends the day before) and what it waits on.
	// Tickets with no due date are board-only: the planner never sees them.
	const all = rows.items.filter((i): i is Row<'items'> & { due_at: string } => !!i.due_at);
	const byId = new Map(all.map((i) => [i.id, i]));
	const kids = new Map<string, string[]>();
	for (const i of all) if (i.parent_id) kids.set(i.parent_id, [...(kids.get(i.parent_id) ?? []), i.id]);
	const leaves = (id: string): string[] => kids.get(id)?.flatMap(leaves) ?? [id];
	const ancestors = (id: string): string[] => {
		const parent = byId.get(id)?.parent_id;
		return parent ? [id, ...ancestors(parent)] : [id];
	};
	const root = (id: string) => byId.get(ancestors(id).at(-1) ?? id) ?? byId.get(id)!;

	const planned = all
		.filter((i) => !i.done_at && !kids.has(i.id))
		.map((i) => ({ i, remaining: Math.max(0, i.est_minutes - (logged.get(i.id) ?? 0)) }))
		.filter((x) => x.remaining > 0);
	const open = new Set(planned.map((x) => x.i.id));
	const items = planned.map(({ i, remaining }) => {
		const chain = new Set(ancestors(i.id));
		const waitsOn = new Set<string>();
		for (const d of rows.deps ?? []) if (chain.has(d.item_id)) for (const l of leaves(d.depends_on)) if (open.has(l) && l !== i.id) waitsOn.add(l);
		return {
			id: i.id,
			due: dayOf(i.due_at),
			remaining,
			difficulty: i.difficulty,
			kind: root(i.id).kind === 'exam' ? ('exam' as const) : i.kind,
			deps: [...waitsOn],
			unblocked: [...chain].some((id) => byId.get(id)?.unblocked)
		};
	});

	return {
		today,
		// Pins of finished items would hold time for nothing, so they're dropped.
		pins: (rows.pins ?? [])
			.filter((p) => open.has(p.item_id) && !(p.date === today && workedToday.has(p.item_id)))
			.map((p) => ({ item_id: p.item_id, date: p.date, minutes: p.minutes })),
		weekly: Array.from(
			{ length: 7 },
			(_, d) => rows.availability.find((a) => a.weekday === d)?.minutes ?? DEFAULT_DAILY_MINUTES
		),
		overrides,
		items,
		skips: [
			...(rows.skips ?? []).filter((s) => open.has(s.item_id)).map((s) => ({ item_id: s.item_id, date: s.date })),
			...[...workedToday].filter((id) => open.has(id)).map((item_id) => ({ item_id, date: today }))
		]
	};
}
