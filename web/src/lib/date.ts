import { m } from './paraglide/messages.js';
import { getLocale } from './paraglide/runtime.js';

/**
 * The furthest due date the app accepts: three years out. Anything beyond is nearly always a
 * mistyped year, and the planner plans such work at the edge of its window anyway. The commit
 * line applies the same limit (FAR_DAYS in engine/src/commit.rs): keep the two in step.
 */
export const MAX_DUE_DAYS = 1096;

// Calendar-day helpers live in date-core.ts (no i18n, so the server can use them too).
import { daysBetween, parseDay } from './date-core.js';
export { addDays, daysBetween, localDate, parseDay } from './date-core.js';

// One formatter per locale and options: building one per call was most of a busy board's render.
const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(s: string, o: Intl.DateTimeFormatOptions) {
	const key = getLocale() + JSON.stringify(o);
	let f = formatters.get(key);
	if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(getLocale(), o)));
	return f.format(parseDay(s));
}
export const shortWeekday = (s: string) => fmt(s, { weekday: 'short' });
export const longWeekday = (s: string) => fmt(s, { weekday: 'long' });
export const narrowWeekday = (s: string) => fmt(s, { weekday: 'narrow' });
export const dayMonth = (s: string) => fmt(s, { day: 'numeric', month: 'short' });
export const monthName = (s: string) => fmt(s, { month: 'short' });
export const mediumDay = (s: string) => fmt(s, { dateStyle: 'medium' });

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
