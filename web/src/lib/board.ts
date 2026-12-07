import type { Row } from '#lib/supabase.js';
import type { LabelPick } from '#lib/state/data.svelte.js';

/** What the board needs of a ticket (an `items` row, narrowed so tests can build one by hand). */
export type BoardTicket = Pick<
	Row<'items'>,
	'id' | 'title' | 'project_id' | 'priority' | 'difficulty' | 'est_minutes' | 'due_at' | 'created_at' | 'status' | 'parent_id' | 'notes' | 'done_at'
>;

export const SORTS = ['priority', 'due', 'project', 'difficulty', 'estimate', 'added'] as const;
export type Sort = (typeof SORTS)[number];

/** ISO times sort as plain strings: no locale rules needed, and a busy board sorts thousands of pairs. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byDue = (a: BoardTicket, b: BoardTicket) => order(a.due_at ?? '9', b.due_at ?? '9');
const byPriority = (a: BoardTicket, b: BoardTicket) => a.priority - b.priority || byDue(a, b) || order(a.created_at, b.created_at);

/** Each sort by its own key; priority (then date, then age) settles a tie. Hardest, longest and newest come first. */
export function comparator(sort: Sort, projectCode: (projectId: string | null) => string): (a: BoardTicket, b: BoardTicket) => number {
	const key: Record<Sort, (a: BoardTicket, b: BoardTicket) => number> = {
		priority: () => 0,
		due: byDue,
		project: (a, b) => projectCode(a.project_id).localeCompare(projectCode(b.project_id)),
		difficulty: (a, b) => b.difficulty - a.difficulty,
		estimate: (a, b) => b.est_minutes - a.est_minutes,
		added: (a, b) => order(b.created_at, a.created_at)
	};
	return (a, b) => key[sort](a, b) || byPriority(a, b);
}

/** The quick filter: title, notes and the names of its labels, ignoring case. */
export function matches(t: BoardTicket, query: string, labels: string[] = []): boolean {
	const q = query.trim().toLowerCase();
	return !q || [t.title, t.notes ?? '', ...labels].some((s) => s.toLowerCase().includes(q));
}

const open = (t: BoardTicket | undefined): t is BoardTicket => !!t && t.status !== 'done' && !t.done_at;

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

export type Group<T> = { project: string; items: T[] } | { item: T };

/**
 * A column's cards with each project that holds only items folded into one card of its own, placed where
 * its first item was. Items with no project, or whose project holds other projects, stay loose.
 */
export function groupByProject<T extends { project_id: string | null }>(list: T[], isLeaf: (projectId: string) => boolean): Group<T>[] {
	const out: Group<T>[] = [];
	const at = new Map<string, { project: string; items: T[] }>();
	for (const item of list) {
		const p = item.project_id;
		if (!p || !isLeaf(p)) {
			out.push({ item });
			continue;
		}
		let g = at.get(p);
		if (!g) {
			g = { project: p, items: [] };
			at.set(p, g);
			out.push(g);
		}
		g.items.push(item);
	}
	return out;
}

/**
 * The first `n` cards of a column, a project card cut short if it straddles the line; `keep` (the
 * selected card) is shown however far down it is. `hidden`: the cards left out.
 */
export function take<T>(groups: Group<T>[], n: number, keep?: (t: T) => boolean): { shown: Group<T>[]; hidden: number } {
	const cards = (g: Group<T>) => ('project' in g ? g.items : [g.item]);
	if (keep) {
		let i = 0;
		for (const g of groups) for (const t of cards(g)) if ((i++, keep(t))) n = Math.max(n, i);
	}
	const shown: Group<T>[] = [];
	let left = n;
	let hidden = 0;
	for (const g of groups) {
		const c = cards(g);
		if (left >= c.length) shown.push(g);
		else if (left > 0) shown.push({ project: (g as { project: string }).project, items: c.slice(0, left) });
		hidden += Math.max(0, c.length - Math.max(left, 0));
		left -= c.length;
	}
	return { shown, hidden };
}
