import { expect, test } from 'vitest';
import { parseCommit, tokenize } from './commit.js';

// 2026-11-30 is a Monday.
const TODAY = '2026-11-30';
const courses = [
	{ id: 'm', code: 'MATH 221' },
	{ id: 'p', code: 'PHIL101' }
];
const p = (s: string) => parseCommit(s, TODAY, courses, ['en', 'fr']);

test('quotes keep a phrase together, straight or curly', () => {
	expect(tokenize('"Client report" 6h “ch. 7 notes”')).toEqual([
		{ word: 'Client report', quoted: true },
		{ word: '6h', quoted: false },
		{ word: 'ch. 7 notes', quoted: true }
	]);
});

test('the landing page example', () => {
	expect(p('"Client report" 6h fri 18')).toEqual({ title: 'Client report', minutes: 360, due: '2026-12-18' });
});

test('durations add up and accept several spellings', () => {
	expect(p('Essay 2h 30m').minutes).toBe(150);
	expect(p('Essay 1.5h').minutes).toBe(90);
	expect(p('Essay 2h30').minutes).toBe(150);
	expect(p('Essay 45min').minutes).toBe(45);
});

test('dates: weekday, day, month, relative', () => {
	expect(p('x fri').due).toBe('2026-12-04');
	expect(p('x mon').due).toBe('2026-12-07'); // "mon" alone never means today
	expect(p('x dec 19').due).toBe('2026-12-19');
	expect(p('x 3 jan').due).toBe('2027-01-03');
	expect(p('x tomorrow').due).toBe('2026-12-01');
	expect(p('x ven 4').due).toBe('2026-12-04'); // French
});

test('course codes, kinds, and words that only look like dates', () => {
	expect(p('Midterm 2 math 221 exam')).toEqual({ title: 'Midterm 2', courseId: 'm', kind: 'exam' });
	expect(p('Read phil101').courseId).toBe('p');
	expect(p('"Sun lab" 1h').title).toBe('Sun lab');
	expect(p('Marketing plan').title).toBe('Marketing plan');
});
