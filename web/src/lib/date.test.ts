import { expect, test } from 'vitest';
import { addDays, daysBetween, fmtMinutes, monthName, relativeDay } from './date.js';
import { getLocale, overwriteGetLocale } from './paraglide/runtime.js';

test('day arithmetic crosses months, years and DST', () => {
	expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
	expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
	expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	// spans the March and November DST switches in most timezones
	expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30);
	expect(daysBetween('2026-11-10', '2026-10-20')).toBe(-21);
});

test('minutes and relative days read like people talk', () => {
	expect([fmtMinutes(90), fmtMinutes(120), fmtMinutes(45), fmtMinutes(65), fmtMinutes(89.6)]).toEqual([
		'1h\u00a030',
		'2h',
		'45m',
		'1h\u00a005',
		'1h\u00a030'
	]);
	expect(relativeDay('2026-11-29', '2026-11-29')).toBe('today');
	expect(relativeDay('2026-11-30', '2026-11-29')).toBe('tomorrow');
	expect(relativeDay('2026-11-27', '2026-11-29')).toBe('2 days ago');
	expect(relativeDay('2026-12-20', '2026-11-29')).toContain(' '); // weekday + date
});

test('a cached date format follows a change of language', () => {
	const was = getLocale;
	try {
		overwriteGetLocale(() => 'en');
		expect(monthName('2026-02-10')).toBe('Feb');
		overwriteGetLocale(() => 'fr');
		expect(monthName('2026-02-10')).toBe('févr.');
	} finally {
		overwriteGetLocale(was);
	}
});
