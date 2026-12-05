import type { Row } from '#lib/supabase.js';
import type { LabelPick } from '#lib/state/data.svelte.js';

/** What the board needs of a ticket (an `items` row, narrowed so tests can build one by hand). */
export type BoardTicket = Pick<
	Row<'items'>,
	'id' | 'title' | 'project_id' | 'priority' | 'difficulty' | 'est_minutes' | 'due_at' | 'created_at' | 'status' | 'parent_id' | 'notes' | 'done_at'
>;
type Dep = { item_id: string; depends_on: string };

export const SORTS = ['priority', 'due', 'project', 'difficulty', 'estimate', 'added'] as const;
export type Sort = (typeof SORTS)[number];

const byDue = (a: BoardTicket, b: BoardTicket) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9');
const byPriority = (a: BoardTicket, b: BoardTicket) => a.priority - b.priority || byDue(a, b) || a.created_at.localeCompare(b.created_at);

/** Each sort by its own key; priority (then date, then age) settles a tie. Hardest, longest and newest come first. */
export function comparator(sort: Sort, projectCode: (projectId: string | null) => string): (a: BoardTicket, b: BoardTicket) => number {
	const key: Record<Sort, (a: BoardTicket, b: BoardTicket) => number> = {
		priority: () => 0,
		due: byDue,
		project: (a, b) => projectCode(a.project_id).localeCompare(projectCode(b.project_id)),
		difficulty: (a, b) => b.difficulty - a.difficulty,
		estimate: (a, b) => b.est_minutes - a.est_minutes,
		added: (a, b) => b.created_at.localeCompare(a.created_at)
	};
	return (a, b) => key[sort](a, b) || byPriority(a, b);
}

/** The quick filter: title, notes and the names of its labels, ignoring case. */
export function matches(t: BoardTicket, query: string, labels: string[] = []): boolean {
	const q = query.trim().toLowerCase();
	return !q || [t.title, t.notes ?? '', ...labels].some((s) => s.toLowerCase().includes(q));
}

const open = (t: BoardTicket | undefined): t is BoardTicket => !!t && t.status !== 'done' && !t.done_at;

/** The unfinished tickets this one waits on. */
export function blockers(id: string, deps: Dep[], byId: Map<string, BoardTicket>): string[] {
	return deps.filter((d) => d.item_id === id && open(byId.get(d.depends_on))).map((d) => d.depends_on);
}

/**
 * May the ticket being edited wait on `c`? Open tickets only, and none the engine refuses for it
 * (`refused`: itself, its own parent or pieces, anything that would close a loop; see
 * `data.ws.notWaitable`). A draft has no id yet, so nothing is refused (pass null).
 */
export function canWaitOn(c: BoardTicket, refused: ReadonlySet<string> | null): boolean {
	return open(c) && !refused?.has(c.id);
}

// ---- the new-ticket draft and its locks --------------------------------------------------------

export type Status = 'todo' | 'doing' | 'review' | 'done';
export type Draft = { title: string; project: string; status: Status; priority: number; due: string; est: number; labels: LabelPick[]; notes: string; after: string[] };
/** The fields that can be kept for the next ticket. The title never is. */
export const LOCKABLE = ['project', 'status', 'priority', 'due', 'est', 'labels', 'notes', 'after'] as const;
export type Lockable = (typeof LOCKABLE)[number];
export const DEFAULT_LOCKS: Lockable[] = ['project', 'status'];
export const DEFAULT_DRAFT: Draft = { title: '', project: '', status: 'todo', priority: 3, due: '', est: 60, labels: [], notes: '', after: [] };

/** The draft after one is created: locked fields carry over, the rest start again. */
export function nextDraft(current: Draft, locks: readonly Lockable[], base: Draft = DEFAULT_DRAFT): Draft {
	const next: Draft = { ...base, after: [], labels: [] };
	for (const k of locks) (next as Record<Lockable, unknown>)[k] = Array.isArray(current[k]) ? [...current[k]] : current[k];
	return next;
}
