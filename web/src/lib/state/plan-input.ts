import type { PlanInput } from '../engine/index.js';
import type { Row } from '../supabase.js';
import { localDate } from '../date.js';

/** Daily study minutes for a weekday the user hasn't set yet. */
export const DEFAULT_DAILY_MINUTES = 120;

interface Rows {
	items: Row<'items'>[];
	logs: Row<'logs'>[];
	availability: Row<'availability'>[];
	overrides: Row<'day_overrides'>[];
}

/** Turns stored rows into the engine's input. The plan itself is never stored. */
export function buildPlanInput(rows: Rows, today: string): PlanInput {
	const logged = new Map<string, number>();
	for (const l of rows.logs) logged.set(l.item_id, (logged.get(l.item_id) ?? 0) + l.minutes);

	return {
		today,
		weekly: Array.from(
			{ length: 7 },
			(_, d) => rows.availability.find((a) => a.weekday === d)?.minutes ?? DEFAULT_DAILY_MINUTES
		),
		overrides: Object.fromEntries(rows.overrides.map((o) => [o.date, o.minutes])),
		items: rows.items
			.filter((i) => !i.done_at)
			.map((i) => ({
				id: i.id,
				due: localDate(i.due_at),
				remaining: Math.max(0, i.est_minutes - (logged.get(i.id) ?? 0)),
				difficulty: i.difficulty,
				kind: i.kind
			}))
			.filter((i) => i.remaining > 0)
	};
}
