import { expect, test } from 'vitest';
import { busyByDay, parseBusy } from './busy.js';

// Floating times (no Z, no TZID) are local, so these tests hold in any timezone.
const cal = (...events: string[]) =>
	['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//EN', 'X-WR-CALNAME:Fall term', ...events, 'END:VCALENDAR'].join('\r\n');
const ev = (uid: string, ...props: string[]) => ['BEGIN:VEVENT', `UID:${uid}`, 'DTSTAMP:20261101T000000Z', ...props, 'END:VEVENT'].join('\r\n');

const FROM = '2026-11-30'; // a Monday

test('busy intervals (Google free/busy) become minutes per local day, split at midnight, overlaps once', () => {
	const at = (d: number, h: number) => new Date(2026, 10, 30 + d, h); // local time, d days from FROM
	const r = busyByDay(
		[
			[at(0, 9), at(0, 11)], // Mon 2h
			[at(0, 10), at(0, 12)], // overlaps: Mon is 3h in all
			[at(1, 23), at(2, 1)], // Tue 23:00 → Wed 01:00
			[at(3, 0), at(4, 1)], // 25h from Thu: Thu full, Fri 1h
			[at(-2, 9), at(-2, 10)], // before the window
			[at(5, 9), at(5, 9)] // empty
		],
		FROM,
		7
	);
	expect(r).toEqual({ '2026-11-30': 180, '2026-12-01': 60, '2026-12-02': 60, '2026-12-03': 1440, '2026-12-04': 60 });
});

test('a weekly class expands by its rule, skipping exception dates and stopping at UNTIL', () => {
	const r = parseBusy(
		cal(
			ev(
				'lecture',
				'DTSTART:20261102T100000',
				'DTEND:20261102T113000',
				'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261216T235959',
				'EXDATE:20261209T100000'
			)
		),
		FROM,
		30
	);
	expect(r.name).toBe('Fall term');
	expect(r.byDate).toEqual({
		'2026-11-30': 90, // Mon
		'2026-12-02': 90, // Wed
		'2026-12-07': 90,
		// 2026-12-09 excluded
		'2026-12-14': 90,
		'2026-12-16': 90
	});
});

test('overlaps count once, midnight-crossing events split, all-day events take the whole day', () => {
	const r = parseBusy(
		cal(
			ev('a', 'DTSTART:20261201T090000', 'DTEND:20261201T110000'),
			ev('b', 'DTSTART:20261201T100000', 'DTEND:20261201T120000'), // overlaps a by 1h
			ev('shift', 'DTSTART:20261202T220000', 'DTEND:20261203T020000'),
			ev('trip', 'DTSTART;VALUE=DATE:20261205', 'DTEND;VALUE=DATE:20261207')
		),
		FROM,
		30
	);
	expect(r.byDate['2026-12-01']).toBe(180); // 9-12
	expect(r.byDate['2026-12-02']).toBe(120); // 22-24
	expect(r.byDate['2026-12-03']).toBe(120); // 0-2
	expect(r.byDate['2026-12-05']).toBe(1440);
	expect(r.byDate['2026-12-06']).toBe(1440);
	expect(r.byDate['2026-12-07']).toBeUndefined(); // all-day end is exclusive
});

test('cancelled and free events, and anything outside the window, are ignored', () => {
	const r = parseBusy(
		cal(
			ev('c', 'DTSTART:20261201T090000', 'DTEND:20261201T100000', 'STATUS:CANCELLED'),
			ev('f', 'DTSTART:20261201T110000', 'DTEND:20261201T120000', 'TRANSP:TRANSPARENT'),
			ev('past', 'DTSTART:20261101T090000', 'DTEND:20261101T100000'),
			ev('far', 'DTSTART:20270601T090000', 'DTEND:20270601T100000')
		),
		FROM,
		30
	);
	expect(r.byDate).toEqual({});
	expect(r.occurrences).toBe(0);
});

test('an edited instance of a series replaces the original time', () => {
	const r = parseBusy(
		cal(
			ev('lab', 'DTSTART:20261130T140000', 'DTEND:20261130T160000', 'RRULE:FREQ=WEEKLY;COUNT=2'),
			ev('lab', 'RECURRENCE-ID:20261207T140000', 'DTSTART:20261207T140000', 'DTEND:20261207T150000')
		),
		FROM,
		30
	);
	expect(r.byDate).toEqual({ '2026-11-30': 120, '2026-12-07': 60 });
});

test('non-calendar text gives a readable error', () => {
	expect(() => parseBusy('hello', FROM)).toThrow(/isn't a calendar/);
});
