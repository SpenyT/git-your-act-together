// Turning what an assistant writes ("2026-12-10", "2026-12-10T14:30") into the moment it means in
// the user's own time zone. No imports, so Vitest can test it from web/ (see mcp-time.test.ts).

/** The input shape both tools accept: a day, optionally with a time. */
export const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?$/;

/** Furthest due date accepted: the app's own limit (MAX_DUE_DAYS in web/src/lib/date.ts). */
export const MAX_DUE_DAYS = 1096;

/** How far `tz` is ahead of UTC at that instant, in milliseconds. */
function offsetAt(ms: number, tz: string): number {
	const p = Object.fromEntries(
		new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
			.formatToParts(new Date(ms))
			.map((x) => [x.type, +x.value])
	);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * "2026-12-10T14:30" on a wall clock in `tz` → the UTC instant. A bare date means 23:59, as in the
 * app. Returns null for an impossible date (month 13, Feb 30).
 */
export function zonedToUtc(local: string, tz: string): Date | null {
	if (!LOCAL_TIME.test(local)) return null;
	const [day, time = '23:59'] = local.split(/[T ]/);
	const [y, mo, d] = day.split('-').map(Number);
	const [h, mi] = time.split(':').map(Number);
	const wall = new Date(Date.UTC(y, mo - 1, d, h, mi));
	if (wall.getUTCFullYear() !== y || wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== d || h > 23 || mi > 59) return null;
	// the offset depends on the instant, which depends on the offset: two passes settle it (DST edges included)
	const first = wall.getTime() - offsetAt(wall.getTime(), tz);
	return new Date(wall.getTime() - offsetAt(first, tz));
}

/** Whole days from one "YYYY-MM-DD" to another. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
