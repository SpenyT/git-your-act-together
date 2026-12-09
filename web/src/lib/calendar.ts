// Month calendar helpers. Pure functions.
import type { Item } from './supabase.js';
import { addDays, daysBetween } from './date.js';
import { lastWorkDay, weekStart } from './metrics.js';

/** 42 dates (6 Monday-first weeks) covering the month that contains `day`. */
export function monthGrid(day: string): string[] {
	const first = `${day.slice(0, 7)}-01`;
	const start = weekStart(first);
	return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** Same day of month in the month `n` away ("YYYY-MM-01"-based, so it never overflows). */
export function shiftMonth(day: string, n: number): string {
	const [y, m] = day.split('-').map(Number);
	const t = y * 12 + (m - 1) + n;
	return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`;
}

/** Study time for an item can be pinned from today up to its last work day (the day before an exam, for exam study). */
export function canPin(item: Pick<Item, 'due_at'>, date: string, today: string, exam: boolean): boolean {
	return daysBetween(today, date) >= 0 && date <= lastWorkDay(item, today, exam);
}

/** A day's sessions split at its capacity, in plan order: the minutes that fit, then those that run over (won't fit). */
export function splitAtCapacity<T extends { minutes: number }>(chunks: T[], cap: number): { chunk: T; fit: number; over: number }[] {
	let used = 0;
	return chunks.map((chunk) => {
		const fit = Math.max(0, Math.min(chunk.minutes, cap - used));
		used += chunk.minutes;
		return { chunk, fit, over: chunk.minutes - fit };
	});
}

/** The agenda's days: from today to the end of this month, or the whole of any other month. */
export function agendaDays(month: string, today: string): string[] {
	const ym = month.slice(0, 7);
	const out: string[] = [];
	for (let d = today.slice(0, 7) === ym ? today : `${ym}-01`; d.slice(0, 7) === ym; d = addDays(d, 1)) out.push(d);
	return out;
}
