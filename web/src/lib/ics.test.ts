import { expect, test } from 'vitest';
import { escapeText, fold, toIcs } from './ics.js';

test('text values escape the characters iCalendar reserves', () => {
	expect(escapeText('Ch. 1, 2; notes\\x\nline 2')).toBe('Ch. 1\\, 2\\; notes\\\\x\\nline 2');
});

test('long lines fold at 75 octets without splitting a character', () => {
	const long = 'SUMMARY:' + 'é'.repeat(60); // 2 bytes each
	const folded = fold(long);
	const parts = folded.split('\r\n');
	expect(parts.length).toBeGreaterThan(1);
	for (const [i, p] of parts.entries()) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
	expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
	expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(long);
	expect(fold('SHORT:x')).toBe('SHORT:x');
});

test('sessions are all-day events, deadlines are timed, all with stable UIDs and CRLF lines', () => {
	const ics = toIcs(
		[{ itemId: 'a1', date: '2026-12-31', title: 'Midterm 2', minutes: 90, course: 'MATH 221' }],
		[{ itemId: 'a1', at: '2027-01-02T23:00:00.000Z', title: 'Midterm 2', kind: 'exam', course: 'MATH 221' }],
		new Date('2026-11-29T12:00:00Z')
	);
	expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
	expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
	expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
	expect(ics).toContain('UID:a1-2026-12-31@git-your-act-together');
	expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101'); // across the year end
	expect(ics).toContain('SUMMARY:Study: Midterm 2 (1h 30m)');
	expect(ics).toContain('DTSTART:20270102T230000Z');
	expect(ics).toContain('SUMMARY:Exam: Midterm 2 (MATH 221)');
	expect(ics).toContain('DTSTAMP:20261129T120000Z');
});
