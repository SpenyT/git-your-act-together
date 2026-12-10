import { describe, expect, it } from 'vitest';
import type { Row } from './supabase.js';
import { projectOptions, projectTree } from './projects.js';

const p = (id: string, parent_id: string | null = null, archived = false): Row<'projects'> => ({
	id,
	parent_id,
	archived,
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
