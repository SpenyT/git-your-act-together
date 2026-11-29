import { expect, test } from 'vitest';
import type { Row } from './supabase.js';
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
	const exam = { kind: 'exam', due_at: due } as Row<'items'>;
	const lab = { kind: 'assignment', due_at: due } as Row<'items'>;
	const today = '2026-12-01';
	expect(canPin(exam, '2026-11-30', today)).toBe(false); // past
	expect(canPin(exam, '2026-12-03', today)).toBe(true);
	expect(canPin(exam, '2026-12-04', today)).toBe(false); // exam day itself
	expect(canPin(lab, '2026-12-04', today)).toBe(true); // assignments can be worked on the due day
	expect(canPin(lab, '2026-12-05', today)).toBe(false);
});
