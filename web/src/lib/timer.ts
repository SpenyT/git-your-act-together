import { m } from './paraglide/messages.js';
import { localDate } from './date.js';

/** The study timer row: the chosen method plus the running state (see migrations/…_study.sql). */
export type Study = {
	focus_min: number; // 0 = open-ended stopwatch
	short_min: number;
	long_min: number;
	long_every: number;
	count_up: boolean;
	sound: string;
	item_id: string | null;
	phase: 'focus' | 'short' | 'long';
	started_at: string | null; // null while paused or idle
	elapsed_ms: number; // time in this phase before started_at
	extra_ms: number; // time added to this phase with +5 / +10 / +30
	round: number; // focus runs finished since the last long break
	run_id: string; // id of the log this focus run writes, so two devices can't log it twice
};

export const DEFAULT_STUDY: Omit<Study, 'run_id'> = {
	focus_min: 25,
	short_min: 5,
	long_min: 15,
	long_every: 4,
	count_up: false,
	sound: 'chime',
	item_id: null,
	phase: 'focus',
	started_at: null,
	elapsed_ms: 0,
	extra_ms: 0,
	round: 0
};

export type Method = Pick<Study, 'focus_min' | 'short_min' | 'long_min' | 'long_every'>;
export const PRESETS: { name: string; hint: string; method: Method }[] = [
	{ name: 'Pomodoro', get hint() { return m.timer_preset_pomodoro_hint(); }, method: { focus_min: 25, short_min: 5, long_min: 15, long_every: 4 } },
	{ name: '52 / 17', get hint() { return m.timer_preset_52_hint(); }, method: { focus_min: 52, short_min: 17, long_min: 17, long_every: 1 } },
	{ name: '50 / 10', get hint() { return m.timer_preset_50_hint(); }, method: { focus_min: 50, short_min: 10, long_min: 30, long_every: 3 } },
	{ get name() { return m.timer_preset_deep(); }, get hint() { return m.timer_preset_deep_hint(); }, method: { focus_min: 90, short_min: 20, long_min: 20, long_every: 1 } },
	{ get name() { return m.timer_preset_stopwatch(); }, get hint() { return m.timer_preset_stopwatch_hint(); }, method: { focus_min: 0, short_min: 10, long_min: 10, long_every: 1 } }
];
export const presetOf = (s: Method) =>
	PRESETS.find((p) => (Object.keys(p.method) as (keyof Method)[]).every((k) => p.method[k] === s[k]));

const MIN = 60_000;
/** Length of the current phase in ms, with any time added to it; Infinity for an open-ended focus. */
export const phaseMs = (s: Study) =>
	s.phase === 'focus' ? (s.focus_min ? s.focus_min * MIN + (s.extra_ms ?? 0) : Infinity) : (s.phase === 'short' ? s.short_min : s.long_min) * MIN + (s.extra_ms ?? 0);
export const elapsed = (s: Study, now: number) =>
	s.elapsed_ms + (s.started_at ? Math.max(0, now - Date.parse(s.started_at)) : 0);
export const remaining = (s: Study, now: number) => Math.max(0, phaseMs(s) - elapsed(s, now));
export const isIdle = (s: Study) => s.phase === 'focus' && !s.started_at && s.elapsed_ms === 0;

/** What a timer action changes, and the study time it records (if any). */
export type Step = { patch: Partial<Study>; log?: { id: string; item_id: string; minutes: number; date: string } };

const iso = (t: number) => new Date(t).toISOString();
const logOf = (s: Study, ms: number, at: number): Step['log'] => {
	const minutes = Math.round(ms / MIN);
	return minutes >= 1 && s.item_id ? { id: s.run_id, item_id: s.item_id, minutes, date: localDate(new Date(at)) } : undefined;
};
const idle = (round: number): Partial<Study> => ({
	phase: 'focus',
	started_at: null,
	elapsed_ms: 0,
	extra_ms: 0,
	round,
	run_id: crypto.randomUUID()
});

export const start = (s: Study, now: number): Step => ({ patch: s.started_at ? {} : { started_at: iso(now) } });
export const pause = (s: Study, now: number): Step => ({ patch: { elapsed_ms: elapsed(s, now), started_at: null } });

/** End a focus run (after `focusMs`) and start its break at `at`. */
function toBreak(s: Study, focusMs: number, at: number): Step {
	const round = s.round + 1;
	const long = round >= s.long_every;
	// time added to the focus run is shared with the break in the same proportion (+5 on 25 / 5 is +1)
	const brk = long ? s.long_min : s.short_min;
	const extra = s.focus_min ? Math.round((s.extra_ms ?? 0) / MIN * brk / s.focus_min) * MIN : 0;
	return {
		patch: { phase: long ? 'long' : 'short', started_at: iso(at), elapsed_ms: 0, extra_ms: extra, round: long ? 0 : round, run_id: crypto.randomUUID() },
		log: logOf(s, focusMs, at)
	};
}

/** The most time that can be added to one phase. */
const MAX_EXTRA = 240 * MIN;

/**
 * Add minutes to the phase you are in (+5, +10, +30), running or paused. Nothing to add to when idle
 * or on an open stopwatch. In a focus run the break after it grows in proportion; see `toBreak`.
 */
export const extend = (s: Study, minutes: number): Step =>
	isIdle(s) || phaseMs(s) === Infinity ? { patch: {} } : { patch: { extra_ms: Math.min(MAX_EXTRA, (s.extra_ms ?? 0) + minutes * MIN) } };

/** Stop focusing now, log what was done, and take the break. */
export const breakNow = (s: Study, now: number): Step =>
	s.phase === 'focus' ? toBreak(s, elapsed(s, now), now) : { patch: {} };

/** Done for now: log any focus time and go back to idle. */
export const finish = (s: Study, now: number): Step =>
	s.phase === 'focus' ? { patch: idle(0), log: logOf(s, elapsed(s, now), now) } : { patch: idle(s.round) };

/** Cut a break short and start the next focus run now. */
export const skipBreak = (s: Study, now: number): Step =>
	s.phase === 'focus' ? { patch: {} } : { patch: { ...idle(s.round), started_at: iso(now) } };

/**
 * The phase ran out (null if it hasn't). A finished focus run is logged and its break starts
 * when the focus ended; a finished break waits for you, so a forgotten timer logs at most one
 * run. The result depends only on the row, so devices that both notice write the same thing.
 */
export function expire(s: Study, now: number): Step | null {
	if (!s.started_at || remaining(s, now) > 0) return null;
	const end = Date.parse(s.started_at) + phaseMs(s) - s.elapsed_ms;
	return s.phase === 'focus' ? toBreak(s, phaseMs(s), end) : { patch: idle(s.round) };
}

/** 1:05:09 / 25:00 */
export function clock(ms: number): string {
	const t = Math.round(ms / 1000);
	const h = Math.floor(t / 3600);
	const m = Math.floor((t % 3600) / 60);
	const sec = String(t % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
