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

const fmt = (s: string, o: Intl.DateTimeFormatOptions) => parseDay(s).toLocaleDateString(undefined, o);
export const shortWeekday = (s: string) => fmt(s, { weekday: 'short' });
export const longWeekday = (s: string) => fmt(s, { weekday: 'long' });
export const dayMonth = (s: string) => fmt(s, { day: 'numeric', month: 'short' });
export const monthName = (s: string) => fmt(s, { month: 'short' });

/** 90 → "1h 30", 120 → "2h", 45 → "45m". The space is non-breaking so a duration never splits across lines. */
export function fmtMinutes(m: number): string {
	m = Math.round(m); // tweened values arrive fractional
	const h = Math.floor(m / 60);
	const r = m % 60;
	if (h && r) return `${h}h ${String(r).padStart(2, '0')}`;
	return h ? `${h}h` : `${r}m`;
}

/** "today", "tomorrow", "Thu" within a week, else "Thu 11 Dec". */
export function relativeDay(target: string, today: string): string {
	const n = daysBetween(today, target);
	if (n < 0) return n === -1 ? 'yesterday' : `${-n} days ago`;
	if (n === 0) return 'today';
	if (n === 1) return 'tomorrow';
	if (n < 7) return shortWeekday(target);
	return `${shortWeekday(target)} ${dayMonth(target)}`;
}
