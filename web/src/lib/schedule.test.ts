import { expect, test } from 'vitest';
import { parseSchedule, scheduleBusy, unionMinutes } from './schedule.js';

// The week in the screenshot this feature was built from (Mon 23 Nov 2026).
const REPLY = `Here you go:
\`\`\`json
{ "term_start": null, "term_end": null, "classes": [
  { "code": "SOEN 384", "name": null, "type": "LEC", "day": "Mon", "start": "08:45", "end": "10:00", "every_weeks": 1, "first_date": null },
  { "code": "SOEN 384", "type": "LEC", "day": "Wednesday", "start": "08:45", "end": "10:00" },
  { "code": "ENGR 371", "type": "LEC", "day": "Mon", "start": "17:45", "end": "20:15" },
  { "code": "SOEN 343", "type": "LAB", "day": "Fri", "start": "10:15", "end": "12:00", "every_weeks": 2, "first_date": "2026-11-27" },
  { "code": "SOEN 384", "type": "TUT", "day": "Fri", "start": "08:45", "end": "09:45" }
] }
\`\`\``;

test('a reply with chatter and a code fence parses; full day names are fine', () => {
	const s = parseSchedule(REPLY);
	expect(s.term_start).toBeNull();
	expect(s.classes).toHaveLength(5);
	expect(s.classes[1]).toMatchObject({ code: 'SOEN 384', day: 3, start: 525, end: 600, every_weeks: 1, name: null });
	expect(s.classes[3]).toMatchObject({ every_weeks: 2, first_date: '2026-11-27' });
});

test('bad replies give readable errors', () => {
	expect(() => parseSchedule('sorry, I cannot read that')).toThrow(/JSON block/);
	expect(() => parseSchedule('{"classes": []}')).toThrow(/no classes/);
	expect(() => parseSchedule('{"classes": [{"code": "X 1", "day": "Mon", "start": "10:00", "end": "09:00"}]}')).toThrow(
		/Class 1 \(X 1\): ends before it starts/
	);
	expect(() => parseSchedule('{"classes": [{"code": "X 1", "day": "Funday", "start": "10:00", "end": "11:00"}]}')).toThrow(/Mon to Sun/);
});

test('weekly classes land on their weekday across the range; alternate weeks skip a week', () => {
	const { classes } = parseSchedule(REPLY);
	const busy = scheduleBusy(classes, '2026-11-23', '2026-12-06'); // two weeks
	expect(busy['2026-11-23']).toBe(75 + 150); // Mon: SOEN 384 + ENGR 371
	expect(busy['2026-11-30']).toBe(225);
	expect(busy['2026-11-25']).toBe(75); // Wed
	expect(busy['2026-11-27']).toBe(60 + 105); // Fri with the lab
	expect(busy['2026-12-04']).toBe(60); // Fri, lab week off
	expect(busy['2026-11-28']).toBeUndefined(); // Sat: nothing
	expect(Object.keys(busy).every((d) => d >= '2026-11-23' && d <= '2026-12-06')).toBe(true);
});

test('an alternate-week class with no known date starts in the first week of the term', () => {
	const lab = { code: 'X', name: null, type: 'LAB', day: 5, start: 600, end: 660, every_weeks: 2 as const, first_date: null };
	const busy = scheduleBusy([lab], '2026-11-23', '2026-12-13');
	expect(Object.keys(busy)).toEqual(['2026-11-27', '2026-12-11']);
});

test('overlapping classes count once', () => {
	expect(unionMinutes([[600, 700], [650, 720], [800, 830]])).toBe(150);
	expect(unionMinutes([])).toBe(0);
});
