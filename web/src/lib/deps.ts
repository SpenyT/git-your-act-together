import type { Row } from './supabase.js';

export type Dep = Row<'deps'>;

/** What waits: an item or a project id. */
export const waiter = (d: Pick<Dep, 'item_id' | 'project_id'>): string => d.item_id ?? d.project_id ?? '';
/** What it waits on: an item or a project id. */
export const target = (d: Pick<Dep, 'on_item' | 'on_project'>): string => d.on_item ?? d.on_project ?? '';

/** The ids `id` waits on, in the order they were added. */
export const waitsOf = (deps: Dep[], id: string): string[] => deps.filter((d) => waiter(d) === id).map(target);

/** A wait of `from` on `on`, each put in the item or the project column as `isProject` says. */
export function depRow(from: string, on: string, isProject: (id: string) => boolean, base: Pick<Dep, 'user_id' | 'workspace_id'>): Dep {
	const [a, b] = [isProject(from), isProject(on)];
	return {
		...base,
		id: crypto.randomUUID(),
		item_id: a ? null : from,
		project_id: a ? from : null,
		on_item: b ? null : on,
		on_project: b ? on : null,
		created_at: new Date().toISOString()
	};
}
