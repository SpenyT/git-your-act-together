import { expect, test } from 'vitest';
import { zonedToUtc } from '../../../supabase/functions/mcp/time.js';

const iso = (s: string, tz: string) => zonedToUtc(s, tz)?.toISOString();

test('a wall-clock time becomes the right instant in the zone', () => {
	expect(iso('2026-12-10T14:30', 'America/Toronto')).toBe('2026-12-10T19:30:00.000Z'); // EST, UTC-5
	expect(iso('2026-07-10T14:30', 'America/Toronto')).toBe('2026-07-10T18:30:00.000Z'); // EDT, UTC-4
	expect(iso('2026-12-10T14:30', 'UTC')).toBe('2026-12-10T14:30:00.000Z');
	expect(iso('2026-12-10 08:00', 'Asia/Kolkata')).toBe('2026-12-10T02:30:00.000Z'); // a half-hour zone
});

test('a bare date is 23:59 local, like the app', () => {
	expect(iso('2026-12-10', 'America/Toronto')).toBe('2026-12-11T04:59:00.000Z');
});

test('the day the clocks change still lands on the right side', () => {
	expect(iso('2026-03-08T01:30', 'America/Toronto')).toBe('2026-03-08T06:30:00.000Z'); // before the jump, EST
	expect(iso('2026-03-08T12:00', 'America/Toronto')).toBe('2026-03-08T16:00:00.000Z'); // after, EDT
	expect(iso('2026-11-01T12:00', 'America/Toronto')).toBe('2026-11-01T17:00:00.000Z'); // after falling back, EST
});

test('impossible or malformed input is refused', () => {
	for (const bad of ['2026-02-30', '2026-13-01', '2026-12-10T25:00', '2026-12-10T14:75', 'tomorrow', '2026-12-10T14', '']) expect(zonedToUtc(bad, 'UTC')).toBeNull();
});
