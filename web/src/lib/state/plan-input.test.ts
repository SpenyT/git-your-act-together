import { expect, test } from 'vitest';
import { buildPlanInput, DEFAULT_DAILY_MINUTES } from './plan-input.js';
import type { Row } from '../supabase.js';

const item = (id: string, over: Partial<Row<'items'>> = {}): Row<'items'> => ({
	id,
	user_id: 'u',
	course_id: 'c',
	kind: 'assignment',
	title: id,
	// 6pm local on Oct 14: must map to the same local date in any timezone
	due_at: new Date(2026, 9, 14, 18, 0).toISOString(),
	est_minutes: 120,
	difficulty: 3,
	notes: null,
	done_at: null,
	created_at: '',
	...over
});
const log = (item_id: string, minutes: number): Row<'logs'> => ({
	id: crypto.randomUUID(),
	user_id: 'u',
	item_id,
	date: '2026-10-01',
	minutes,
	created_at: ''
});
const rows = (over: Partial<Parameters<typeof buildPlanInput>[0]> = {}): Parameters<typeof buildPlanInput>[0] => ({
	items: [],
	logs: [],
	availability: [],
	overrides: [],
	...over
});

test('remaining = estimate minus logged; finished and done items drop out', () => {
	const input = buildPlanInput(
		rows({
			items: [
				item('a'),
				item('fully-logged'),
				item('over-logged', { est_minutes: 30 }),
				item('done', { done_at: '2026-10-01T00:00:00Z' })
			],
			logs: [log('a', 45), log('a', 15), log('fully-logged', 120), log('over-logged', 90)]
		}),
		'2026-10-01'
	);
	expect(input.items).toEqual([
		{ id: 'a', due: '2026-10-14', remaining: 60, difficulty: 3, kind: 'assignment' }
	]);
});

test('availability falls back to the default; overrides are keyed by date', () => {
	const input = buildPlanInput(
		rows({
			availability: [{ user_id: 'u', weekday: 6, minutes: 30 }],
			overrides: [{ user_id: 'u', date: '2026-10-10', minutes: 0 }]
		}),
		'2026-10-01'
	);
	expect(input.weekly).toEqual([...Array(6).fill(DEFAULT_DAILY_MINUTES), 30]);
	expect(input.overrides).toEqual({ '2026-10-10': 0, '2026-10-01': DEFAULT_DAILY_MINUTES });
});

test('calendar busy time comes off the weekday hours, but a hand-set day wins', () => {
	const input = buildPlanInput(
		rows({
			availability: [{ user_id: 'u', weekday: 1, minutes: 180 }], // Mondays: 3h
			overrides: [{ user_id: 'u', date: '2026-10-12', minutes: 60 }],
			busyByDate: { '2026-10-05': 120, '2026-10-12': 120, '2026-10-19': 600 }
		}),
		'2026-10-01'
	);
	expect(input.overrides?.['2026-10-05']).toBe(60); // 3h - 2h busy
	expect(input.overrides?.['2026-10-12']).toBe(60); // set by hand: unchanged
	expect(input.overrides?.['2026-10-19']).toBe(0); // never below zero
});

test('pins pass through to the planner, except for finished items', () => {
	const pin = (item_id: string, minutes: number): Row<'pins'> => ({ user_id: 'u', item_id, date: '2026-10-05', minutes, created_at: '' });
	const input = buildPlanInput(
		rows({ items: [item('a'), item('done', { done_at: 'now' })], pins: [pin('a', 45), pin('done', 60)] }),
		'2026-10-01'
	);
	expect(input.pins).toEqual([{ item_id: 'a', date: '2026-10-05', minutes: 45 }]);
});

test("time logged today comes off today's capacity, never below zero", () => {
	const today = '2026-10-01';
	const withLogs = (minutes: number[]) =>
		buildPlanInput(rows({ items: [item('a')], logs: minutes.map((m) => ({ ...log('a', m), date: today })) }), today);
	expect(withLogs([30, 15]).overrides?.[today]).toBe(DEFAULT_DAILY_MINUTES - 45);
	expect(withLogs([200]).overrides?.[today]).toBe(0);
});
