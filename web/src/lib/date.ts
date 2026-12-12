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
// Kept on each helper's own options object: a key string built per call (JSON.stringify) cost more than the format.
// Each day's text is kept too: a board's cards share their due dates, and formatting was a tenth of building a card.
const formatters = new WeakMap<Intl.DateTimeFormatOptions, { locale: string; f: Intl.DateTimeFormat; done: Map<string, string> }>();
function fmt(s: string, o: Intl.DateTimeFormatOptions) {
	const locale = getLocale();
	let c = formatters.get(o);
	if (c?.locale !== locale) formatters.set(o, (c = { locale, f: new Intl.DateTimeFormat(locale, o), done: new Map() }));
	let text = c.done.get(s);
	if (text === undefined) c.done.set(s, (text = c.f.format(parseDay(s))));
	return text;
}
const helper = (o: Intl.DateTimeFormatOptions) => (s: string) => fmt(s, o);
export const shortWeekday = helper({ weekday: 'short' });
export const longWeekday = helper({ weekday: 'long' });
export const narrowWeekday = helper({ weekday: 'narrow' });
export const dayMonth = helper({ day: 'numeric', month: 'short' });
export const monthName = helper({ month: 'short' });
export const mediumDay = helper({ dateStyle: 'medium' });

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
