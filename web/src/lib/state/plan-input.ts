import type { PlanInput, Snapshot } from '../engine/index.js';
import type { Row } from '../supabase.js';
import { localDate, parseDay } from '../date-core.js';

/** Daily study minutes for a weekday the user hasn't set yet. */
export const DEFAULT_DAILY_MINUTES = 120;

interface Rows {
	projects?: Pick<Row<'projects'>, 'id' | 'parent_id' | 'archived'>[];
	items: Row<'items'>[];
	logs: Row<'logs'>[];
	availability: Row<'availability'>[];
	overrides: Row<'day_overrides'>[];
	pins?: Row<'pins'>[];
	/** An item or project (item_id/project_id) waits on an item or project (on_item/on_project). */
	deps?: Pick<Row<'deps'>, 'item_id' | 'project_id' | 'on_item' | 'on_project'>[];
	skips?: Row<'skips'>[];
	labels?: Pick<Row<'labels'>, 'id' | 'key'>[];
	itemLabels?: Pick<Row<'item_labels'>, 'item_id' | 'label_id' | 'cascade'>[];
	projectLabels?: Pick<Row<'project_labels'>, 'project_id' | 'label_id' | 'cascade'>[];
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
 * The shape of the work for the engine (see engine/src/workspace.rs): every item with its place in
 * the tree and its logged minutes, every project, every wait. What follows from the shape (which
 * items are planned, what a parent adds up to, what may wait on what) is the engine's to decide.
 * `dayOf` maps a due timestamp to its calendar day: the browser's own zone by default, the user's
 * saved zone on the server (the `mcp` function).
 */
export function buildSnapshot(rows: Pick<Rows, 'projects' | 'items' | 'logs' | 'deps' | 'labels' | 'itemLabels' | 'projectLabels'>, dayOf: (iso: string) => string = localDate): Snapshot {
	const logged = new Map<string, number>();
	for (const l of rows.logs) logged.set(l.item_id, (logged.get(l.item_id) ?? 0) + l.minutes);
	return {
		projects: (rows.projects ?? []).map((c) => ({ id: c.id, parent_id: c.parent_id })),
		items: rows.items.map((i) => ({
			id: i.id,
			project_id: i.project_id,
			parent_id: i.parent_id,
			due: i.due_at ? dayOf(i.due_at) : null,
			est: i.est_minutes,
			logged: logged.get(i.id) ?? 0,
			done: !!i.done_at,
			difficulty: i.difficulty,
			unblocked: i.unblocked
		})),
		deps: (rows.deps ?? []).map((d) => [d.item_id ?? d.project_id ?? '', d.on_item ?? d.on_project ?? '']),
		labels: (rows.labels ?? []).map((l) => ({ id: l.id, key: l.key })),
		labelled: [
			...(rows.itemLabels ?? []).map((l) => ({ owner: l.item_id, label: l.label_id, cascade: l.cascade })),
			...(rows.projectLabels ?? []).map((l) => ({ owner: l.project_id, label: l.label_id, cascade: l.cascade }))
		],
		archived: [...(rows.projects ?? []), ...rows.items].filter((x) => x.archived).map((x) => x.id)
	};
}

/**
 * The planner's days: hours per weekday and per date, pins, skips. The engine adds the items and
 * keeps pins and skips to the ones it plans. The plan itself is never stored.
 */
export function buildPlanInput(rows: Rows, today: string): PlanInput {
	let doneToday = 0;
	// Items already worked on today: their session for today is done, so they aren't planned again
	// today (they'd show twice on Today: under Done and as an open row).
	const workedToday = new Set<string>();
	for (const l of rows.logs) {
		if (l.date === today) {
			doneToday += l.minutes;
			workedToday.add(l.item_id);
		}
	}

	const overrides: Record<string, number> = Object.fromEntries(rows.overrides.map((o) => [o.date, o.minutes]));
	// Days with calendar busy time get their reduced capacity (hand-set days keep theirs).
	for (const date of Object.keys(rows.busyByDate ?? {})) if (!(date in overrides)) overrides[date] = capacityOn(rows, date);
	// Time already worked today is spent, so the planner doesn't refill the day.
	overrides[today] = Math.max(0, capacityOn(rows, today) - doneToday);

	return {
		today,
		pins: (rows.pins ?? []).filter((p) => !(p.date === today && workedToday.has(p.item_id))).map((p) => ({ item_id: p.item_id, date: p.date, minutes: p.minutes })),
		weekly: Array.from({ length: 7 }, (_, d) => rows.availability.find((a) => a.weekday === d)?.minutes ?? DEFAULT_DAILY_MINUTES),
		overrides,
		skips: [...(rows.skips ?? []).map((s) => ({ item_id: s.item_id, date: s.date })), ...[...workedToday].map((item_id) => ({ item_id, date: today }))]
	};
}
