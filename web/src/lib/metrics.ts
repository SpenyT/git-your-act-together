// Dashboard metrics, derived from the plan and stored rows. Pure functions: no state, no I/O.
import type { Load, Plan } from './engine/index.js';
import type { Row } from './supabase.js';
import { addDays, localDate, parseDay } from './date.js';

type Item = import('./supabase.js').Item;
type Log = Row<'logs'>;
/** Minutes available on a date (override, else weekday hours). */
type Capacity = (date: string) => number;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
	return addDays(day, -((parseDay(day).getDay() + 6) % 7));
}

/** Is this exam study (an exam, or part of one)? The engine knows: `data.isExam`. */
type IsExam = (id: string) => boolean;

/** Last day work on an item can happen: the day before exam study's exam, else the due date; never before today. */
export function lastWorkDay(item: Pick<Item, 'due_at'>, today: string, exam: boolean): string {
	const due = localDate(item.due_at);
	const end = exam ? addDays(due, -1) : due;
	return end < today ? today : end;
}

function loggedByItem(logs: Log[]) {
	const m = new Map<string, number>();
	for (const l of logs) m.set(l.item_id, (m.get(l.item_id) ?? 0) + l.minutes);
	return m;
}

export interface DayHours {
	date: string;
	done: number;
	/** Still to do (today onward); 0 for past days. */
	planned: number;
	capacity: number;
}

/** Monday–Sunday of the current week: what was done, and what the plan still holds. */
export function weekHours(plan: Plan, logs: Log[], today: string, capacity: Capacity): DayHours[] {
	const start = weekStart(today);
	return Array.from({ length: 7 }, (_, i) => {
		const date = addDays(start, i);
		const day = date >= today ? plan.days.find((d) => d.date === date) : undefined;
		return {
			date,
			done: sum(logs.filter((l) => l.date === date).map((l) => l.minutes)),
			planned: day?.used ?? 0,
			capacity: capacity(date)
		};
	});
}

export type TrackStatus = 'on-track' | 'tight' | 'short';

export interface ForecastDay {
	date: string;
	capacity: number;
	/** This item's minutes on the day. */
	own: number;
	/** Everything else planned that day. */
	others: number;
}

export interface Forecast {
	item: Item;
	lastDay: string;
	/** Today through the last work day, one entry per day. */
	days: ForecastDay[];
	/** Last day this item has work planned (null when nothing could be placed). */
	finish: string | null;
	/** This item's remaining minutes the plan has placed before its deadline. */
	placed: number;
	/** Other items' work already committed in the same window. */
	others: number;
	/** Unclaimed study time left before the deadline. */
	free: number;
	/** Minutes that cannot fit before the deadline. */
	short: number;
	remaining: number;
	/** Logged / estimated, 0–100. */
	pct: number;
	status: TrackStatus;
}

/** Less than this much spare time before a deadline counts as tight. */
export const TIGHT_MINUTES = 60;

/**
 * Per open deadline: how the time before it is split between this item, everything else, and
 * what's still free, plus any shortfall. Sorted by due date.
 */
export function forecast(plan: Plan, items: Item[], logs: Log[], today: string, isExam: IsExam): Forecast[] {
	const logged = loggedByItem(logs);
	const short = new Map(plan.overloaded.map((o) => [o.item_id, o.minutes]));
	const planDays = plan.days;

	// One pass over the plan: each item's minutes on each day, and running totals of capacity and
	// use. Each deadline below is then a lookup, not a scan of every day and chunk per item.
	const ownByItem = new Map<string, number[]>();
	const capacityTo = [0];
	const usedTo = [0];
	planDays.forEach((d, i) => {
		capacityTo.push(capacityTo[i] + d.capacity);
		usedTo.push(usedTo[i] + d.used);
		for (const c of d.chunks) {
			let row = ownByItem.get(c.item_id);
			if (!row) ownByItem.set(c.item_id, (row = new Array<number>(planDays.length).fill(0)));
			row[i] += c.minutes;
		}
	});
	// Plan days are in date order, so "the days up to a date" is a binary search.
	const daysThrough = (date: string) => {
		let [lo, hi] = [0, planDays.length];
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (planDays[mid].date <= date) lo = mid + 1;
			else hi = mid;
		}
		return lo;
	};

	return items
		.filter((i) => !i.done_at && (logged.get(i.id) ?? 0) < i.est_minutes)
		.map((item) => {
			const lastDay = lastWorkDay(item, today, isExam(item.id));
			const end = daysThrough(lastDay);
			const mine = ownByItem.get(item.id);
			const capacity = capacityTo[end];
			const used = usedTo[end];
			const days = planDays.slice(0, end).map((d, i) => {
				const own = mine?.[i] ?? 0;
				return { date: d.date, capacity: d.capacity, own, others: d.used - own };
			});
			const placed = sum(days.map((d) => d.own));
			const s = short.get(item.id) ?? 0;
			const free = Math.max(0, capacity - used);
			return {
				item,
				lastDay,
				days,
				finish: days.findLast((d) => d.own > 0)?.date ?? null,
				placed,
				others: Math.max(0, used - placed),
				free,
				short: s,
				remaining: item.est_minutes - (logged.get(item.id) ?? 0),
				pct: Math.min(100, Math.round(((logged.get(item.id) ?? 0) / item.est_minutes) * 100)),
				status: (s > 0 ? 'short' : free < TIGHT_MINUTES ? 'tight' : 'on-track') as TrackStatus
			};
		})
		.sort((a, b) => a.item.due_at.localeCompare(b.item.due_at));
}

export interface ProjectProgress {
	project: Row<'projects'>;
	estimated: number;
	done: number;
	pct: number;
	open: number;
}

/** Progress per project from the engine's totals (`data.facts.projects`): done is what no longer remains, so items marked done count fully and each minute counts once. */
export function projectProgress(projects: Row<'projects'>[], totals: Record<string, Load>): ProjectProgress[] {
	return projects.map((project) => {
		const t = totals[project.id] ?? { est: 0, logged: 0, remaining: 0, open: 0 };
		const done = t.est - t.remaining;
		return { project, estimated: t.est, done, pct: t.est ? Math.round((done / t.est) * 100) : 0, open: t.open };
	});
}

export interface WeekLoad {
	start: string;
	capacity: number;
	planned: number;
	/** Work due in this window that can't fit anywhere. */
	short: number;
}

/** Planned vs available time in rolling 7-day windows starting today (so day one of the week is never "already over"). */
export function workloadAhead(plan: Plan, items: Item[], today: string, capacity: Capacity, isExam: IsExam, weeks = 4): WeekLoad[] {
	const byId = new Map(items.map((i) => [i.id, i]));
	return Array.from({ length: weeks }, (_, w) => {
		const start = addDays(today, w * 7);
		const end = addDays(start, 6);
		const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
		return {
			start,
			capacity: sum(dates.map(capacity)),
			planned: sum(plan.days.filter((d) => d.date >= start && d.date <= end).map((d) => d.used)),
			short: sum(
				plan.overloaded
					.filter((o) => {
						const item = byId.get(o.item_id);
						const last = item && lastWorkDay(item, today, isExam(item.id));
						return !!last && last >= start && last <= end;
					})
					.map((o) => o.minutes)
			)
		};
	});
}

export interface YearCell {
	date: string;
	minutes: number;
	/** 0 = nothing logged, 1 to 4 = how much. */
	level: 0 | 1 | 2 | 3 | 4;
}
export interface YearActivity {
	/** Columns of seven days, Monday first; days outside `year` are null. */
	weeks: (YearCell | null)[][];
	total: number;
	days: number;
	/** Days in a row with study time, ending today (or yesterday if today has none yet). */
	streak: number;
}

// ponytail: fixed steps (30 / 60 / 120 minutes) rather than relative to the user's best day.
const levelOf = (min: number): YearCell['level'] => (min <= 0 ? 0 : min < 30 ? 1 : min < 60 ? 2 : min < 120 ? 3 : 4);

/** Study minutes per day across a calendar year, laid out like a contribution graph. */
export function yearActivity(logs: Log[], year: number, today: string): YearActivity {
	const perDay = new Map<string, number>();
	for (const l of logs) perDay.set(l.date, (perDay.get(l.date) ?? 0) + l.minutes);

	const first = `${year}-01-01`;
	const weeks: YearActivity['weeks'] = [];
	let total = 0;
	let days = 0;
	for (let start = weekStart(first); start <= `${year}-12-31`; start = addDays(start, 7)) {
		weeks.push(
			Array.from({ length: 7 }, (_, i) => {
				const date = addDays(start, i);
				if (!date.startsWith(`${year}-`)) return null;
				const minutes = perDay.get(date) ?? 0;
				total += minutes;
				if (minutes > 0) days++;
				return { date, minutes, level: levelOf(minutes) };
			})
		);
	}

	let streak = 0;
	let d = (perDay.get(today) ?? 0) > 0 ? today : addDays(today, -1);
	while ((perDay.get(d) ?? 0) > 0) {
		streak++;
		d = addDays(d, -1);
	}
	return { weeks, total, days, streak };
}
