import { describe, expect, it } from 'vitest';
import { takeOut, type Tables } from './removal.js';

const project = (id: string, parent_id: string | null = null) => ({ id, parent_id });
const item = (id: string, project_id: string | null, parent_id: string | null = null) => ({ id, project_id, parent_id });

// math > labs > week1; art on its own. Items: hw in math, lab and its sub-item lab.a in labs, w1 in week1, sketch in art.
const tables: Tables = {
	projects: [project('week1', 'labs'), project('labs', 'math'), project('math'), project('art')],
	tickets: [item('lab.a', 'labs', 'lab'), item('w1', 'week1'), item('hw', 'math'), item('lab', 'labs'), item('sketch', 'art')],
	logs: [{ item_id: 'lab.a', minutes: 30 }, { item_id: 'sketch', minutes: 15 }, { item_id: 'hw', minutes: 60 }],
	pins: [{ item_id: 'lab' }],
	skips: [{ item_id: 'sketch' }],
	deps: [
		{ item_id: 'sketch', project_id: null, on_item: 'lab', on_project: null },
		{ item_id: null, project_id: 'art', on_item: null, on_project: 'math' },
		{ item_id: 'sketch', project_id: null, on_item: 'hw', on_project: null }
	],
	itemLabels: [{ item_id: 'lab.a', label_id: 'x' }, { item_id: 'sketch', label_id: 'x' }],
	projectLabels: [{ project_id: 'labs', label_id: 'x' }, { project_id: 'art', label_id: 'y' }],
	labels: [{ id: 'x' }, { id: 'y' }]
};

describe('takeOut', () => {
	it('takes a project with its sub-projects, their items and everything hanging off them, parents first', () => {
		const r = takeOut(tables, { projects: ['labs'] });
		expect(r.projects.map((p) => p.id)).toEqual(['labs', 'week1']);
		expect(r.items.map((i) => i.id)).toEqual(['w1', 'lab', 'lab.a']);
		expect(r.logs).toEqual([{ item_id: 'lab.a', minutes: 30 }]);
		expect(r.pins).toEqual([{ item_id: 'lab' }]);
		expect(r.deps).toEqual([tables.deps[0]]); // sketch waited on lab: that wait goes too
		expect(r.itemLabels).toEqual([tables.itemLabels[0]]);
		expect(r.projectLabels).toEqual([tables.projectLabels[0]]);
		expect(r.labels).toEqual([]);
		expect(r.loggedMinutes).toBe(30);
	});

	it('takes several roots at once, each counted once', () => {
		const r = takeOut(tables, { projects: ['math', 'labs'], items: ['lab', 'sketch'] });
		expect(r.projects.map((p) => p.id)).toEqual(['math', 'labs', 'week1']);
		expect(r.items.map((i) => i.id).sort()).toEqual(['hw', 'lab', 'lab.a', 'sketch', 'w1']);
		expect(r.loggedMinutes).toBe(105);
		expect(r.deps).toHaveLength(3);
		// what the database is asked to delete: the tops, as the rest cascades
		expect(r.roots).toEqual({ projects: ['math'], items: ['sketch'], labels: [] });
	});

	it('takes an item with what is inside it, and a label with where it was put', () => {
		const i = takeOut(tables, { items: ['lab'] });
		expect(i.items.map((x) => x.id)).toEqual(['lab', 'lab.a']);
		expect(i.projects).toEqual([]);
		const l = takeOut(tables, { labels: ['x'] });
		expect(l.labels).toEqual([{ id: 'x' }]);
		expect(l.itemLabels).toHaveLength(2);
		expect(l.projectLabels).toEqual([tables.projectLabels[0]]);
		expect(l.items).toEqual([]);
	});
});
