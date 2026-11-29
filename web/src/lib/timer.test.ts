import { expect, test } from 'vitest';
import { DEFAULT_STUDY, breakNow, clock, elapsed, expire, finish, pause, remaining, skipBreak, start, type Study } from './timer.js';

const T0 = Date.parse('2026-12-02T10:00:00Z');
const MIN = 60_000;
const base: Study = { ...DEFAULT_STUDY, item_id: 'i1', run_id: 'r1' };
const apply = (s: Study, patch: Partial<Study>): Study => ({ ...s, ...patch });
const running = (s: Study = base) => apply(s, start(s, T0).patch);

test('pause keeps the time so far, and resuming carries on from it', () => {
	const p = apply(running(), pause(running(), T0 + 10 * MIN).patch);
	expect(p.started_at).toBeNull();
	expect(elapsed(p, T0 + 99 * MIN)).toBe(10 * MIN); // paused: the clock is frozen
	const r = apply(p, start(p, T0 + 20 * MIN).patch);
	expect(remaining(r, T0 + 25 * MIN)).toBe(10 * MIN); // 25 - 10 - 5
});

test('a focus run that runs out is logged in full and starts its break when it ended', () => {
	expect(expire(running(), T0 + 24 * MIN)).toBeNull();
	// noticed 3 minutes late (a sleeping tab): still 25 logged, break counted from minute 25
	const step = expire(running(), T0 + 28 * MIN)!;
	expect(step.log).toEqual({ id: 'r1', item_id: 'i1', minutes: 25, date: expect.any(String) });
	expect(step.patch).toMatchObject({ phase: 'short', started_at: new Date(T0 + 25 * MIN).toISOString(), round: 1 });
});

test('every long_every-th focus run earns the long break', () => {
	const s = running(apply(base, { round: 3 }));
	expect(expire(s, T0 + 25 * MIN)!.patch).toMatchObject({ phase: 'long', round: 0 });
});

test('a finished break waits for you instead of starting another run', () => {
	const br = running(apply(base, { phase: 'short' }));
	const step = expire(br, T0 + 6 * MIN)!;
	expect(step.log).toBeUndefined();
	expect(step.patch).toMatchObject({ phase: 'focus', started_at: null, elapsed_ms: 0 });
});

test('break now logs the time actually studied, rounded to minutes', () => {
	const step = breakNow(running(), T0 + 12 * MIN + 20_000);
	expect(step.log?.minutes).toBe(12);
	expect(step.patch.phase).toBe('short');
	expect(breakNow(running(), T0 + 20_000).log).toBeUndefined(); // under a minute: nothing to log
});

test('the stopwatch never expires, and finish logs and resets', () => {
	const sw = running(apply(base, { focus_min: 0 }));
	expect(expire(sw, T0 + 600 * MIN)).toBeNull();
	const step = finish(sw, T0 + 95 * MIN);
	expect(step.log?.minutes).toBe(95);
	expect(step.patch).toMatchObject({ phase: 'focus', started_at: null, elapsed_ms: 0, round: 0 });
});

test('nothing is logged without an item, and skipping a break starts focusing', () => {
	expect(finish(running(apply(base, { item_id: null })), T0 + 30 * MIN).log).toBeUndefined();
	const s = skipBreak(running(apply(base, { phase: 'short' })), T0 + MIN);
	expect(s.patch).toMatchObject({ phase: 'focus', started_at: new Date(T0 + MIN).toISOString() });
});

test('clock formats minutes and hours', () => {
	expect([clock(25 * MIN), clock(65 * MIN + 9000), clock(0)]).toEqual(['25:00', '1:05:09', '0:00']);
});
