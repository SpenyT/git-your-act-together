import { expect, test } from 'vitest';
import type { Item } from './supabase.js';
import { agendaDays, canPin, monthGrid, shiftMonth, splitAtCapacity } from './calendar.js';

test('month grid: 6 Monday-first weeks around the month', () => {
	const g = monthGrid('2026-12-15'); // December 2026 starts on a Tuesday
	expect(g).toHaveLength(42);
	expect(g[0]).toBe('2026-11-30');
	expect(g[1]).toBe('2026-12-01');
	expect(g[41]).toBe('2027-01-10');
});

test('shiftMonth crosses years both ways', () => {
	expect(shiftMonth('2026-12-15', 1)).toBe('2027-01-01');
	expect(shiftMonth('2026-01-31', -1)).toBe('2025-12-01');
	expect(shiftMonth('2026-11-29', 0)).toBe('2026-11-01');
});

test('pins allowed from today to the last work day only', () => {
	const due = new Date(2026, 11, 4, 18, 0).toISOString(); // Fri Dec 4
	const it = { due_at: due } as Item;
	const today = '2026-12-01';
	// exam study (an exam, or part of one: the engine decides) stops the day before
	expect(canPin(it, '2026-11-30', today, true)).toBe(false); // past
	expect(canPin(it, '2026-12-03', today, true)).toBe(true);
	expect(canPin(it, '2026-12-04', today, true)).toBe(false); // exam day itself
	expect(canPin(it, '2026-12-04', today, false)).toBe(true); // other work can be done on the due day
	expect(canPin(it, '2026-12-05', today, false)).toBe(false);
});

test("a day's sessions split at its capacity: what fits, then what runs over", () => {
	const parts = splitAtCapacity([{ minutes: 90 }, { minutes: 60 }, { minutes: 60 }], 180);
	expect(parts.map((p) => [p.fit, p.over])).toEqual([[90, 0], [60, 0], [30, 30]]);
	expect(splitAtCapacity([{ minutes: 30 }], 0).map((p) => [p.fit, p.over])).toEqual([[0, 30]]);
});

test('the agenda runs from today to the end of this month, or over the whole of another month', () => {
	expect(agendaDays('2026-12-01', '2026-12-29')).toEqual(['2026-12-29', '2026-12-30', '2026-12-31']);
	const jan = agendaDays('2027-01-01', '2026-12-29');
	expect([jan[0], jan.length, jan.at(-1)]).toEqual(['2027-01-01', 31, '2027-01-31']);
});
