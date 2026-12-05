import { expect, test } from 'vitest';
import { blockers, canWaitOn, comparator, DEFAULT_DRAFT, matches, nextDraft, waitsOn, type BoardTicket } from './board.js';

const t = (id: string, o: Partial<BoardTicket> = {}): BoardTicket => ({
	id,
	title: id,
	course_id: 'c1',
	priority: 3,
	difficulty: 3,
	est_minutes: 60,
	due_at: null,
	created_at: '2026-01-01',
	status: 'todo',
	parent_id: null,
	labels: [],
	notes: null,
	done_at: null,
	...o
});
const code = (id: string | null) => ({ c1: 'COMP 346', c2: 'ENGL 233' })[id ?? ''] ?? '';
const ids = (list: BoardTicket[]) => list.map((x) => x.id);

test('each sort orders by its own key, and priority breaks the ties', () => {
	const a = t('a', { priority: 2, due_at: '2026-12-09', difficulty: 2, est_minutes: 30, created_at: '2026-01-01' });
	const b = t('b', { priority: 1, due_at: '2026-12-05', difficulty: 5, est_minutes: 90, created_at: '2026-01-03', course_id: 'c2' });
	const c = t('c', { priority: 3, due_at: null, difficulty: 5, est_minutes: 90, created_at: '2026-01-02' });
	const sorted = (s: Parameters<typeof comparator>[0]) => ids([a, b, c].sort(comparator(s, code)));
	expect(sorted('priority')).toEqual(['b', 'a', 'c']);
	expect(sorted('due')).toEqual(['b', 'a', 'c']); // undated last
	expect(sorted('course')).toEqual(['a', 'c', 'b']); // COMP before ENGL; a (P2) before c (P3)
	expect(sorted('difficulty')).toEqual(['b', 'c', 'a']); // hardest first; b (P1) before c (P3)
	expect(sorted('estimate')).toEqual(['b', 'c', 'a']);
	expect(sorted('added')).toEqual(['b', 'c', 'a']); // newest first
});

test('a ticket with no course sorts by course ahead of the named ones', () => {
	const none = t('none', { course_id: null });
	expect(ids([t('a'), none].sort(comparator('course', code)))).toEqual(['none', 'a']);
});

test('a ticket is blocked by the unfinished tickets it waits on, not the finished ones', () => {
	const a = t('a');
	const b = t('b', { status: 'done' });
	const c = t('c', { done_at: '2026-12-01' });
	const d = t('d');
	const byId = new Map([a, b, c, d].map((x) => [x.id, x]));
	const deps = [
		{ item_id: 'a', depends_on: 'b' },
		{ item_id: 'a', depends_on: 'c' },
		{ item_id: 'a', depends_on: 'd' },
		{ item_id: 'x', depends_on: 'd' }
	];
	expect(blockers('a', deps, byId)).toEqual(['d']);
	expect(blockers('d', deps, byId)).toEqual([]);
});

test('After never offers a ticket that would make a loop, itself, or its own pieces', () => {
	const tickets = [t('a'), t('b'), t('c'), t('sub', { parent_id: 'a' }), t('gone', { status: 'done' })];
	const deps = [{ item_id: 'b', depends_on: 'a' }]; // b waits on a
	expect(waitsOn(deps, 'b', 'a')).toBe(true); // b waits on a, so a after b would close a loop
	expect(waitsOn(deps, 'a', 'b')).toBe(false);
	expect(ids(tickets.filter((x) => canWaitOn(x, 'a', tickets, deps)))).toEqual(['c']);
	// a draft has no id of its own: everything open and not a piece of another ticket is offered
	expect(ids(tickets.filter((x) => canWaitOn(x, null, tickets, deps)))).toEqual(['a', 'b', 'c']);
});

test('the next draft keeps locked fields and resets the rest; the title never carries', () => {
	const cur = { ...DEFAULT_DRAFT, title: 'Read ch. 3', course: 'c2', status: 'doing' as const, priority: 1, due: '2026-12-09', after: ['x'], labels: 'exam' };
	expect(nextDraft(cur, ['course', 'status'])).toEqual({ ...DEFAULT_DRAFT, course: 'c2', status: 'doing' });
	const kept = nextDraft(cur, ['priority', 'due', 'after', 'labels']);
	expect(kept).toMatchObject({ title: '', priority: 1, due: '2026-12-09', after: ['x'], labels: 'exam', course: DEFAULT_DRAFT.course });
	// the copy is its own: editing the next draft's list must not reach back into the last one
	expect(kept.after).not.toBe(cur.after);
});

test('the quick filter matches title, labels and notes, ignoring case', () => {
	const a = t('a', { title: 'Assignment 4', labels: ['proofs'], notes: 'Dijkstra' });
	expect(matches(a, '')).toBe(true);
	expect(matches(a, 'ASSIGN')).toBe(true);
	expect(matches(a, 'proof')).toBe(true);
	expect(matches(a, 'dijk')).toBe(true);
	expect(matches(a, 'bellman')).toBe(false);
});
