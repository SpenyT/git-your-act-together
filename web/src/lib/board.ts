import type { Row } from '#lib/supabase.js';

/** What the board needs of a ticket (an `items` row, narrowed so tests can build one by hand). */
export type BoardTicket = Pick<
	Row<'items'>,
	'id' | 'title' | 'course_id' | 'priority' | 'difficulty' | 'est_minutes' | 'due_at' | 'created_at' | 'status' | 'parent_id' | 'labels' | 'notes' | 'done_at'
>;
type Dep = { item_id: string; depends_on: string };

export const SORTS = ['priority', 'due', 'course', 'difficulty', 'estimate', 'added'] as const;
export type Sort = (typeof SORTS)[number];

const byDue = (a: BoardTicket, b: BoardTicket) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9');
const byPriority = (a: BoardTicket, b: BoardTicket) => a.priority - b.priority || byDue(a, b) || a.created_at.localeCompare(b.created_at);

/** Each sort by its own key; priority (then date, then age) settles a tie. Hardest, longest and newest come first. */
export function comparator(sort: Sort, courseCode: (courseId: string | null) => string): (a: BoardTicket, b: BoardTicket) => number {
	const key: Record<Sort, (a: BoardTicket, b: BoardTicket) => number> = {
		priority: () => 0,
		due: byDue,
		course: (a, b) => courseCode(a.course_id).localeCompare(courseCode(b.course_id)),
		difficulty: (a, b) => b.difficulty - a.difficulty,
		estimate: (a, b) => b.est_minutes - a.est_minutes,
		added: (a, b) => b.created_at.localeCompare(a.created_at)
	};
	return (a, b) => key[sort](a, b) || byPriority(a, b);
}

/** The quick filter: title, labels and notes, ignoring case. */
export function matches(t: BoardTicket, query: string): boolean {
	const q = query.trim().toLowerCase();
	return !q || [t.title, t.notes ?? '', ...t.labels].some((s) => s.toLowerCase().includes(q));
}

const open = (t: BoardTicket | undefined): t is BoardTicket => !!t && t.status !== 'done' && !t.done_at;

/** The unfinished tickets this one waits on. */
export function blockers(id: string, deps: Dep[], byId: Map<string, BoardTicket>): string[] {
	return deps.filter((d) => d.item_id === id && open(byId.get(d.depends_on))).map((d) => d.depends_on);
}

/** Does `from` (transitively) wait on `target`? */
export function waitsOn(deps: Dep[], from: string, target: string): boolean {
	const seen = new Set<string>();
	const stack = [from];
	for (let x = stack.pop(); x !== undefined; x = stack.pop()) {
		if (x === target) return true;
		if (seen.has(x)) continue;
		seen.add(x);
		for (const d of deps) if (d.item_id === x) stack.push(d.depends_on);
	}
	return false;
}

/**
 * May `self` (a ticket's id, or null for a draft) wait on `c`? Open top-level tickets only, never
 * itself or its own pieces, and nothing that already waits on it (that would close a loop).
 */
export function canWaitOn(c: BoardTicket, self: string | null, tickets: BoardTicket[], deps: Dep[]): boolean {
	if (!open(c) || c.parent_id || c.id === self) return false;
	if (self && (tickets.find((x) => x.id === self)?.parent_id === c.id || waitsOn(deps, c.id, self))) return false;
	return true;
}

// ---- the new-ticket draft and its locks --------------------------------------------------------

export type Status = 'todo' | 'doing' | 'review' | 'done';
export type Draft = { title: string; course: string; status: Status; priority: number; due: string; est: number; labels: string; notes: string; after: string[] };
/** The fields that can be kept for the next ticket. The title never is. */
export const LOCKABLE = ['course', 'status', 'priority', 'due', 'est', 'labels', 'notes', 'after'] as const;
export type Lockable = (typeof LOCKABLE)[number];
export const DEFAULT_LOCKS: Lockable[] = ['course', 'status'];
export const DEFAULT_DRAFT: Draft = { title: '', course: '', status: 'todo', priority: 3, due: '', est: 60, labels: '', notes: '', after: [] };

/** The draft after one is created: locked fields carry over, the rest start again. */
export function nextDraft(current: Draft, locks: readonly Lockable[], base: Draft = DEFAULT_DRAFT): Draft {
	const next: Draft = { ...base, after: [] };
	for (const k of locks) (next as Record<Lockable, unknown>)[k] = k === 'after' ? [...current.after] : current[k];
	return next;
}
