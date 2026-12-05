import { expect, test } from 'vitest';
import type { Item } from './supabase.js';
import { canPin, monthGrid, shiftMonth } from './calendar.js';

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
