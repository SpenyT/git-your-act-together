import type { PlanInput } from '../engine/index.js';
import type { Row } from '../supabase.js';
import { localDate, parseDay } from '../date.js';

/** Daily study minutes for a weekday the user hasn't set yet. */
export const DEFAULT_DAILY_MINUTES = 120;

interface Rows {
	items: Row<'items'>[];
	logs: Row<'logs'>[];
	availability: Row<'availability'>[];
	overrides: Row<'day_overrides'>[];
	pins?: Row<'pins'>[];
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

/** Turns stored rows into the engine's input. The plan itself is never stored. */
export function buildPlanInput(rows: Rows, today: string): PlanInput {
	const logged = new Map<string, number>();
	let doneToday = 0;
	for (const l of rows.logs) {
		logged.set(l.item_id, (logged.get(l.item_id) ?? 0) + l.minutes);
		if (l.date === today) doneToday += l.minutes;
	}

	const overrides: Record<string, number> = Object.fromEntries(
		rows.overrides.map((o) => [o.date, o.minutes])
	);
	// Days with calendar busy time get their reduced capacity (hand-set days keep theirs).
	for (const date of Object.keys(rows.busyByDate ?? {})) if (!(date in overrides)) overrides[date] = capacityOn(rows, date);
	// Time already worked today is spent, so the planner doesn't refill the day.
	overrides[today] = Math.max(0, capacityOn(rows, today) - doneToday);

	const items = rows.items
		.filter((i) => !i.done_at)
		.map((i) => ({
			id: i.id,
			due: localDate(i.due_at),
			remaining: Math.max(0, i.est_minutes - (logged.get(i.id) ?? 0)),
			difficulty: i.difficulty,
			kind: i.kind
		}))
		.filter((i) => i.remaining > 0);
	const open = new Set(items.map((i) => i.id));

	return {
		today,
		// Pins of finished items would hold time for nothing, so they're dropped.
		pins: (rows.pins ?? [])
			.filter((p) => open.has(p.item_id))
			.map((p) => ({ item_id: p.item_id, date: p.date, minutes: p.minutes })),
		weekly: Array.from(
			{ length: 7 },
			(_, d) => rows.availability.find((a) => a.weekday === d)?.minutes ?? DEFAULT_DAILY_MINUTES
		),
		overrides,
		items
	};
}
