import { expect, test } from 'vitest';
import { depRow, target, waiter, waitsOf } from './deps.js';

const base = { user_id: 'u', workspace_id: 'w' };
const projects = new Set(['math', 'labs']);
const isProject = (id: string) => projects.has(id);

test('a wait puts each end in the item or the project column, and reads back the same', () => {
	const a = depRow('hw1', 'labs', isProject, base);
	expect(a).toMatchObject({ item_id: 'hw1', project_id: null, on_item: null, on_project: 'labs' });
	const b = depRow('math', 'hw1', isProject, base);
	expect(b).toMatchObject({ item_id: null, project_id: 'math', on_item: 'hw1', on_project: null });
	expect([waiter(a), target(a), waiter(b), target(b)]).toEqual(['hw1', 'labs', 'math', 'hw1']);
	expect(a.id).not.toBe(b.id);
	expect(waitsOf([a, b, depRow('hw1', 'hw2', isProject, base)], 'hw1')).toEqual(['labs', 'hw2']);
});
