import { expect, test } from 'vitest';
import type { Plan } from './engine/index.js';
import type { Item, Row } from './supabase.js';
import { projectProgress, forecast, weekHours, weekStart, workloadAhead, yearActivity } from './metrics.js';

const TODAY = '2026-12-02'; // a Wednesday
const at = (day: string, hh = 23, mm = 59) => {
	const [y, m, d] = day.split('-').map(Number);
	return new Date(y, m - 1, d, hh, mm).toISOString();
};
const item = (id: string, due: string, est: number, over: Partial<Item> = {}): Item => ({
	id,
	user_id: 'u', workspace_id: 'w',
	project_id: 'c1',
	title: id,
	due_at: at(due),
	est_minutes: est,
	difficulty: 3,
	notes: null,
	done_at: null,
	parent_id: null,
	unblocked: false,
	archived: false,
	status: 'todo',
	priority: 3,
	created_at: '',
	...over
});
const log = (item_id: string, date: string, minutes: number): Row<'logs'> => ({
	id: `${item_id}-${date}-${minutes}`,
	user_id: 'u', workspace_id: 'w',
	item_id,
	date,
	minutes,
	created_at: ''
});
const day = (date: string, capacity: number, chunks: [string, number][]) => ({
	date,
	capacity,
	used: chunks.reduce((s, [, m]) => s + m, 0),
	chunks: chunks.map(([item_id, minutes]) => ({ item_id, minutes, pinned: false }))
});

// Wed–Sat: 'a' due Fri fills most of the time; 'b' due Sat is 90 min short.
const plan: Plan = {
	days: [
		day('2026-12-02', 120, [['a', 60], ['b', 60]]),
		day('2026-12-03', 120, [['a', 90], ['b', 30]]),
		day('2026-12-04', 120, [['a', 30]]),
		day('2026-12-05', 60, [['b', 60]])
	],
	overloaded: [{ item_id: 'b', minutes: 90, reason: 'capacity' }],
	cyclic: [],
	unplanned_waits: []
};
const items = [item('a', '2026-12-04', 240), item('b', '2026-12-05', 300)];
const noExam = () => false;

test('weekStart is the Monday of the week', () => {
	expect(weekStart(TODAY)).toBe('2026-11-30');
	expect(weekStart('2026-11-30')).toBe('2026-11-30');
	expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday belongs to the week before
});

test('forecast splits the time before each deadline and flags shortfalls', () => {
	const [a, b] = forecast(plan, items, [log('a', '2026-12-01', 60)], TODAY, noExam);
	// a: window Wed–Fri, 360 available, 270 used, 180 of it a's own
	expect(a).toMatchObject({ placed: 180, others: 90, free: 90, short: 0, remaining: 180, pct: 25, status: 'on-track' });
	// per-day breakdown places a's sessions where the plan put them; it finishes Friday
	expect(a.days.map((d) => [d.date, d.own, d.others])).toEqual([
		['2026-12-02', 60, 60],
		['2026-12-03', 90, 30],
		['2026-12-04', 30, 0]
	]);
	expect(a.finish).toBe('2026-12-04');
	// b: window Wed–Sat, 420 available, 330 used, still 90 short (the shortfall wins over free time)
	expect(b).toMatchObject({ placed: 150, others: 180, free: 90, short: 90, status: 'short' });
	// shrink Friday to what's already used: a's window has no spare time left
	const full = {
		days: plan.days.map((d) => (d.date === '2026-12-04' ? { ...d, capacity: 30 } : d)),
		overloaded: [],
		cyclic: [],
		unplanned_waits: []
	};
	expect(forecast(full, items, [], TODAY, noExam)[0]).toMatchObject({ free: 0, status: 'tight' });
	// finished and done items drop out
	expect(forecast(plan, [item('x', '2026-12-04', 30, { done_at: 'now' })], [], TODAY, noExam)).toEqual([]);
	// exam study (an exam, or part of one, as the engine says) ends the day before: a's window loses Friday
	expect(forecast(plan, items, [], TODAY, (id) => id === 'a')[0].lastDay).toBe('2026-12-03');
});

test('week hours: past days show what was done, today onward what is planned', () => {
	const cap = () => 120;
	const w = weekHours(plan, [log('a', '2026-12-01', 45), log('b', '2026-12-02', 30)], TODAY, cap);
	expect(w.map((d) => d.date)[0]).toBe('2026-11-30');
	expect(w[1]).toEqual({ date: '2026-12-01', done: 45, planned: 0, capacity: 120 }); // Tue, past
	expect(w[2]).toEqual({ date: '2026-12-02', done: 30, planned: 120, capacity: 120 }); // today
	expect(w[6].planned).toBe(0); // Sunday: nothing planned
});

test('project progress is the engine total: done is what no longer remains', () => {
	const project = { id: 'c1', user_id: 'u', workspace_id: 'w', code: 'MATH 221', name: 'Linear Algebra', color: '#6e8bff', archived: false, former_codes: [], note: null, parent_id: null, created_at: '' };
	const empty = { ...project, id: 'c2' };
	// the engine counts done items fully and caps over-logged time (workspace.rs rollup tests)
	const [p, q] = projectProgress([project, empty], { c1: { est: 200, logged: 150, remaining: 50, open: 1 } });
	expect(p).toMatchObject({ estimated: 200, done: 150, pct: 75, open: 1 });
	expect(q).toMatchObject({ estimated: 0, done: 0, pct: 0, open: 0 });
});

test('workload ahead: rolling 7-day windows from today, shortfall lands in its deadline window', () => {
	const [first, next] = workloadAhead(plan, items, TODAY, () => 60, noExam);
	expect(first).toEqual({ start: '2026-12-02', capacity: 7 * 60, planned: 330, short: 90 });
	expect(next).toEqual({ start: '2026-12-09', capacity: 7 * 60, planned: 0, short: 0 });
});

test('yearActivity lays the year out in Monday-first weeks and counts the streak', () => {
	const logs = [log('a', '2026-12-02', 20), log('b', '2026-12-02', 45), log('a', '2026-12-01', 30), log('a', '2026-11-30', 130), log('a', '2025-12-31', 10)];
	const y = yearActivity(logs, 2026, TODAY);
	expect(y.weeks.every((w) => w.length === 7)).toBe(true);
	// 1 January 2026 is a Thursday: the first column starts Monday 29 December, which is last year
	expect(y.weeks[0].map((c) => c?.date)).toEqual([undefined, undefined, undefined, '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']);
	const cell = (d: string) => y.weeks.flat().find((c) => c?.date === d);
	expect(cell('2026-12-02')).toEqual({ date: '2026-12-02', minutes: 65, level: 3 });
	expect(cell('2026-11-30')?.level).toBe(4);
	expect(y.total).toBe(65 + 30 + 130);
	expect(y.days).toBe(3);
	expect(y.streak).toBe(3);
	// today empty: the streak still counts through yesterday
	expect(yearActivity(logs, 2026, '2026-12-03').streak).toBe(3);
	expect(yearActivity(logs, 2026, '2026-12-04').streak).toBe(0);
});
