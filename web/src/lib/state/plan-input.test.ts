import { expect, test } from 'vitest';
import { buildPlanInput, buildSnapshot, DEFAULT_DAILY_MINUTES } from './plan-input.js';
import type { Row } from '../supabase.js';

type Item = Row<'items'>;

const item = (id: string, over: Partial<Item> = {}): Item => ({
	id,
	user_id: 'u', workspace_id: 'w',
	project_id: 'c',
	title: id,
	// 6pm local on Oct 14: must map to the same local date in any timezone
	due_at: new Date(2026, 9, 14, 18, 0).toISOString(),
	est_minutes: 120,
	difficulty: 3,
	notes: null,
	done_at: null,
	parent_id: null,
	unblocked: false,
	status: 'todo',
	priority: 3,
	archived: false,
	created_at: '',
	...over
});
const log = (item_id: string, minutes: number): Row<'logs'> => ({
	id: crypto.randomUUID(),
	user_id: 'u', workspace_id: 'w',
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

test('the snapshot gives the engine each item with its logged minutes and its place in the tree', () => {
	const snap = buildSnapshot(
		rows({
			projects: [{ id: 'c', parent_id: null, archived: false }, { id: 'labs', parent_id: 'c', archived: true }],
			items: [
				item('a'),
				item('old', { archived: true }),
				item('s', { parent_id: 'a', est_minutes: 30, done_at: '2026-10-01T00:00:00Z' }),
				item('backlog', { due_at: null, project_id: null })
			],
			logs: [log('a', 45), log('a', 15), log('s', 30)],
			deps: [
				{ item_id: 'a', project_id: null, on_item: 'backlog', on_project: null },
				{ item_id: null, project_id: 'c', on_item: 'a', on_project: null }
			],
			labels: [{ id: 'x', key: 'exam' }],
			itemLabels: [{ item_id: 'a', label_id: 'x', cascade: true }],
			projectLabels: [{ project_id: 'c', label_id: 'x', cascade: false }]
		})
	);
	expect(snap.projects).toEqual([{ id: 'c', parent_id: null }, { id: 'labs', parent_id: 'c' }]); // a sub-project keeps its place
	expect(snap.items).toEqual([
		{ id: 'a', project_id: 'c', parent_id: null, due: '2026-10-14', est: 120, logged: 60, done: false, difficulty: 3, unblocked: false },
		{ id: 'old', project_id: 'c', parent_id: null, due: '2026-10-14', est: 120, logged: 0, done: false, difficulty: 3, unblocked: false },
		{ id: 's', project_id: 'c', parent_id: 'a', due: '2026-10-14', est: 30, logged: 30, done: true, difficulty: 3, unblocked: false },
		{ id: 'backlog', project_id: null, parent_id: null, due: null, est: 120, logged: 0, done: false, difficulty: 3, unblocked: false }
	]);
	expect(snap.archived).toEqual(['labs', 'old']); // what's inside them the engine works out
	expect(snap.deps).toEqual([
		['a', 'backlog'],
		['c', 'a']
	]); // an item or a project waits; the engine tells them apart by id
	expect(snap.labels).toEqual([{ id: 'x', key: 'exam' }]);
	expect(snap.labelled).toEqual([
		{ owner: 'a', label: 'x', cascade: true },
		{ owner: 'c', label: 'x', cascade: false }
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

test("time logged today comes off today's capacity, never below zero", () => {
	const today = '2026-10-01';
	const withLogs = (minutes: number[]) =>
		buildPlanInput(rows({ items: [item('a')], logs: minutes.map((m) => ({ ...log('a', m), date: today })) }), today);
	expect(withLogs([30, 15]).overrides?.[today]).toBe(DEFAULT_DAILY_MINUTES - 45);
	expect(withLogs([200]).overrides?.[today]).toBe(0);
});

// Ticking a row on Today logs it. The item used to come straight back on today (it still had
// minutes left and today still had room), so it showed under Done and again as the first open row.
test('an item worked on today is not planned again today, and its pin for today goes', () => {
	const pin = (item_id: string, date: string): Row<'pins'> => ({ id: crypto.randomUUID(), user_id: 'u', workspace_id: 'w', item_id, date, minutes: 30, created_at: '' }) as Row<'pins'>;
	const input = buildPlanInput(
		rows({
			items: [item('a'), item('b')],
			logs: [log('a', 30), { ...log('b', 30), date: '2026-09-30' }],
			pins: [pin('a', '2026-10-01'), pin('a', '2026-10-03'), pin('b', '2026-10-01')]
		}),
		'2026-10-01'
	);
	expect(input.skips).toEqual([{ item_id: 'a', date: '2026-10-01' }]);
	expect(input.pins?.map((p) => [p.item_id, p.date])).toEqual([
		['a', '2026-10-03'],
		['b', '2026-10-01']
	]);
});
