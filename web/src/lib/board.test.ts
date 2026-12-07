import { expect, test } from 'vitest';
import { canWaitOn, comparator, DEFAULT_DRAFT, groupByProject, matches, nextDraft, take, type BoardTicket } from './board.js';

const t = (id: string, o: Partial<BoardTicket> = {}): BoardTicket => ({
	id,
	title: id,
	project_id: 'c1',
	priority: 3,
	difficulty: 3,
	est_minutes: 60,
	due_at: null,
	created_at: '2026-01-01',
	status: 'todo',
	parent_id: null,
	notes: null,
	done_at: null,
	...o
});
const code = (id: string | null) => ({ c1: 'COMP 346', c2: 'ENGL 233' })[id ?? ''] ?? '';
const ids = (list: BoardTicket[]) => list.map((x) => x.id);

test('each sort orders by its own key, and priority breaks the ties', () => {
	const a = t('a', { priority: 2, due_at: '2026-12-09', difficulty: 2, est_minutes: 30, created_at: '2026-01-01' });
	const b = t('b', { priority: 1, due_at: '2026-12-05', difficulty: 5, est_minutes: 90, created_at: '2026-01-03', project_id: 'c2' });
	const c = t('c', { priority: 3, due_at: null, difficulty: 5, est_minutes: 90, created_at: '2026-01-02' });
	const sorted = (s: Parameters<typeof comparator>[0]) => ids([a, b, c].sort(comparator(s, code)));
	expect(sorted('priority')).toEqual(['b', 'a', 'c']);
	expect(sorted('due')).toEqual(['b', 'a', 'c']); // undated last
	expect(sorted('project')).toEqual(['a', 'c', 'b']); // COMP before ENGL; a (P2) before c (P3)
	expect(sorted('difficulty')).toEqual(['b', 'c', 'a']); // hardest first; b (P1) before c (P3)
	expect(sorted('estimate')).toEqual(['b', 'c', 'a']);
	expect(sorted('added')).toEqual(['b', 'c', 'a']); // newest first
});

test('a ticket with no project sorts by project ahead of the named ones', () => {
	const none = t('none', { project_id: null });
	expect(ids([t('a'), none].sort(comparator('project', code)))).toEqual(['none', 'a']);
});

test('After offers open tickets the engine allows: never one that would make a loop, itself, or its own pieces', () => {
	const tickets = [t('a'), t('b'), t('c'), t('sub', { parent_id: 'a' }), t('gone', { status: 'done' })];
	// what the engine (workspace.rs, which has the loop and tree tests) refuses for a: itself, b (b waits on a), its own piece
	const refused = new Set(['a', 'b', 'sub']);
	expect(ids(tickets.filter((x) => canWaitOn(x, refused)))).toEqual(['c']);
	// a draft has no id of its own: everything open is offered, sub-items included
	expect(ids(tickets.filter((x) => canWaitOn(x, null)))).toEqual(['a', 'b', 'c', 'sub']);
});

test('the next draft keeps locked fields and resets the rest; the title never carries', () => {
	const cur = { ...DEFAULT_DRAFT, title: 'Read ch. 3', project: 'c2', status: 'doing' as const, priority: 1, due: '2026-12-09', after: ['x'], labels: [{ label_id: 'l1', cascade: true }] };
	expect(nextDraft(cur, ['project', 'status'])).toEqual({ ...DEFAULT_DRAFT, project: 'c2', status: 'doing' });
	const kept = nextDraft(cur, ['priority', 'due', 'after', 'labels']);
	expect(kept).toMatchObject({ title: '', priority: 1, due: '2026-12-09', after: ['x'], labels: [{ label_id: 'l1', cascade: true }], project: DEFAULT_DRAFT.project });
	// the copy is its own: editing the next draft's list must not reach back into the last one
	expect(kept.after).not.toBe(cur.after);
	expect(kept.labels).not.toBe(cur.labels);
});

test('the quick filter matches title, labels and notes, ignoring case', () => {
	const a = t('a', { title: 'Assignment 4', notes: 'Dijkstra' });
	expect(matches(a, '')).toBe(true);
	expect(matches(a, 'ASSIGN')).toBe(true);
	expect(matches(a, 'proof', ['proofs'])).toBe(true);
	expect(matches(a, 'proof')).toBe(false);
	expect(matches(a, 'dijk')).toBe(true);
	expect(matches(a, 'bellman')).toBe(false);
});

test('groupByProject: a project that holds only items becomes one card, in order of its first item', () => {
	const mk = (id: string, project_id: string | null) => ({ id, project_id });
	const list = [mk('a', 'labs'), mk('b', null), mk('c', 'phil'), mk('d', 'labs'), mk('e', 'math')];
	// math has sub-projects, so its own items stay loose cards
	const leaf = (id: string) => id !== 'math';
	expect(groupByProject(list, leaf)).toEqual([
		{ project: 'labs', items: [mk('a', 'labs'), mk('d', 'labs')] },
		{ item: mk('b', null) },
		{ project: 'phil', items: [mk('c', 'phil')] },
		{ item: mk('e', 'math') }
	]);
});

test('take: the first n cards, cutting into a project card, and as far as the one to keep', () => {
	const mk = (id: string, project_id: string | null) => ({ id, project_id });
	const groups = groupByProject([mk('a', 'labs'), mk('b', null), mk('c', 'labs'), mk('d', 'phil'), mk('e', null)], () => true);
	// cards in order: a, c (labs), b, d (phil), e
	expect(take(groups, 1)).toEqual({ shown: [{ project: 'labs', items: [mk('a', 'labs')] }], hidden: 4 });
	expect(take(groups, 3)).toEqual({ shown: groups.slice(0, 2), hidden: 2 });
	expect(take(groups, 9)).toEqual({ shown: groups, hidden: 0 });
	// the selected card is past the cut: shown anyway, with all before it
	expect(take(groups, 1, (t) => t.id === 'd')).toEqual({ shown: groups.slice(0, 3), hidden: 1 });
});
