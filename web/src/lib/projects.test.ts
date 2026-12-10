import { describe, expect, it } from 'vitest';
import type { Row } from './supabase.js';
import { projectOptions, projectSummaries, projectTree } from './projects.js';

const p = (id: string, parent_id: string | null = null, archived = false): Row<'projects'> => ({
	id,
	parent_id,
	archived,
	former_codes: [],
	code: id,
	name: id,
	color: '#6e8bff',
	note: null,
	user_id: 'u',
	workspace_id: 'w',
	created_at: ''
});

describe('projectTree', () => {
	it('puts each project after its parent, as deep as it sits', () => {
		const tree = projectTree([p('labs', 'math'), p('math'), p('week1', 'labs'), p('phil')]);
		expect(tree.map(({ project, depth }) => `${project.id}:${depth}`)).toEqual(['math:0', 'labs:1', 'week1:2', 'phil:0']);
	});

	it('orders siblings by code, numbers as numbers and case ignored', () => {
		const c = (id: string, code: string, parent: string | null = null) => ({ ...p(id, parent), code });
		const tree = projectTree([c('w10', 'Week 10', 'm2'), c('m2', 'MATH 221'), c('w2', 'Week 2', 'm2'), c('m1', 'math 101')]);
		expect(tree.map(({ project }) => project.code)).toEqual(['math 101', 'MATH 221', 'Week 2', 'Week 10']);
	});

	it('takes a project whose parent is gone as top-level, and stops at a loop', () => {
		expect(projectTree([p('a', 'gone')]).map((x) => x.depth)).toEqual([0]);
		expect(projectTree([p('a', 'b'), p('b', 'a')])).toEqual([]);
	});

	it('leaves archived projects out of the options unless one is the current choice', () => {
		const all = [p('math'), p('old', null, true)];
		expect(projectOptions(all).map((o) => o.value)).toEqual(['math']);
		expect(projectOptions(all, 'old').map((o) => o.value)).toEqual(['math', 'old']);
	});

	it('leaves out what is inside an archived project too', () => {
		const all = [p('math'), p('old', null, true), p('labs', 'old'), p('week1', 'labs')];
		expect(projectOptions(all).map((o) => o.value)).toEqual(['math']);
		expect(projectOptions(all, 'labs').map((o) => o.value)).toEqual(['math', 'labs']);
	});
});

describe('projectSummaries', () => {
	// math holds labs; a sits in labs, b in math, c (done) in phil
	const projects = [p('math'), p('labs', 'math'), p('phil')];
	const t = (id: string, project_id: string, due: string, done = false) => ({ id, project_id, due_at: `${due}T23:59:00`, done_at: done ? due : null });
	const tickets = [t('a', 'labs', '2026-12-04'), t('b', 'math', '2026-12-20'), t('c', 'phil', '2026-12-01', true)];
	const fc = (id: string, status: 'on-track' | 'tight' | 'short') => ({ item: tickets.find((x) => x.id === id)!, status });
	const day = (date: string, chunks: [string, number][]) => ({ date, chunks: chunks.map(([item_id, minutes]) => ({ item_id, minutes })) });
	const plan = { days: [day('2026-12-01', [['b', 30]]), day('2026-12-02', [['a', 60], ['b', 30]]), day('2026-12-16', [['b', 99]])] };
	const s = projectSummaries(projects, tickets, [fc('a', 'tight'), fc('b', 'on-track')], plan, '2026-12-02', 14);

	it('takes the worst status and the nearest deadline from its sub-projects too', () => {
		expect(s.get('math')).toMatchObject({ status: 'tight', next: { id: 'a' }, done: 0, total: 2 });
		expect(s.get('labs')).toMatchObject({ status: 'tight', next: { id: 'a' }, total: 1 });
	});

	it('draws the planned minutes of the next days, today first, from today on only', () => {
		expect(s.get('math')!.heat.slice(0, 3)).toEqual([90, 0, 0]);
		expect(s.get('labs')!.heat[0]).toBe(60);
		expect(s.get('math')!.heat).toHaveLength(14); // the 16th is past the window
		expect(s.get('math')!.heat.reduce((a, b) => a + b)).toBe(90);
	});

	it('has no status or next item when nothing is open, and still counts what is done', () => {
		expect(s.get('phil')).toMatchObject({ status: null, next: null, done: 1, total: 1 });
	});
});
