import { m } from './paraglide/messages.js';
import { getLocale } from './paraglide/runtime.js';

/**
 * The furthest due date the app accepts: three years out. Anything beyond is nearly always a
 * mistyped year, and the planner plans such work at the edge of its window anyway. The commit
 * line applies the same limit (FAR_DAYS in engine/src/commit.rs): keep the two in step.
 */
export const MAX_DUE_DAYS = 1096;

// Calendar-day helpers. Days are local "YYYY-MM-DD" strings, the format the engine works in.

/** Local calendar date as "YYYY-MM-DD". */
export function localDate(d: Date | string = new Date()): string {
	const x = new Date(d);
	const mm = String(x.getMonth() + 1).padStart(2, '0');
	const dd = String(x.getDate()).padStart(2, '0');
	return `${x.getFullYear()}-${mm}-${dd}`;
}

/** "YYYY-MM-DD" → local midnight. */
export function parseDay(s: string): Date {
	const [y, m, d] = s.split('-').map(Number);
	return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
	const d = parseDay(s);
	d.setDate(d.getDate() + n);
	return localDate(d);
}

/** Whole days from a to b (negative when b is earlier). Rounds away DST's 23/25-hour days. */
export function daysBetween(a: string, b: string): number {
	return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 864e5);
}

const fmt = (s: string, o: Intl.DateTimeFormatOptions) => parseDay(s).toLocaleDateString(getLocale(), o);
export const shortWeekday = (s: string) => fmt(s, { weekday: 'short' });
export const longWeekday = (s: string) => fmt(s, { weekday: 'long' });
export const dayMonth = (s: string) => fmt(s, { day: 'numeric', month: 'short' });
export const monthName = (s: string) => fmt(s, { month: 'short' });

/** 90 → "1h 30", 120 → "2h", 45 → "45m". The space is non-breaking so a duration never splits across lines. */
export function fmtMinutes(minutes: number): string {
	const total = Math.round(minutes); // tweened values arrive fractional
	const h = Math.floor(total / 60);
	const r = total % 60;
	if (h && r) return m.duration_hm({ h, m: String(r).padStart(2, '0') });
	return h ? m.duration_h({ h }) : m.duration_m({ m: r });
}

/** "today", "tomorrow", "Thu" within a week, else "Thu 11 Dec". */
export function relativeDay(target: string, today: string): string {
	const n = daysBetween(today, target);
	if (n < 0) return n === -1 ? m.date_yesterday() : m.date_days_ago({ count: -n });
	if (n === 0) return m.date_today();
	if (n === 1) return m.date_tomorrow();
	if (n < 7) return shortWeekday(target);
	return `${shortWeekday(target)} ${dayMonth(target)}`;
}
