// Calendar-day helpers with no dependencies, so the `mcp` Edge Function can reuse them (see
// web/scripts/vendor-mcp.mjs). Days are local "YYYY-MM-DD" strings, the format the engine works in.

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
