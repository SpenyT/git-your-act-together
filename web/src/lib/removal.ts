/**
 * What deleting some items, projects and labels takes with it, worked out before the delete: the database's
 * cascades (sub-projects, their items, sub-items, logs, pins, skipped days, waits, labels put on them), so the
 * screen can say it, remove it at once, and put it all back on Undo.
 */

type Id = { id: string };
type Dep = { item_id: string | null; project_id: string | null; on_item: string | null; on_project: string | null };

export interface Tables<
	P extends Id & { parent_id: string | null } = Id & { parent_id: string | null },
	T extends Id & { project_id: string | null; parent_id: string | null } = Id & { project_id: string | null; parent_id: string | null },
	L extends { item_id: string; minutes: number } = { item_id: string; minutes: number },
	PI extends { item_id: string } = { item_id: string },
	S extends { item_id: string } = { item_id: string },
	D extends Dep = Dep,
	IL extends { item_id: string; label_id: string } = { item_id: string; label_id: string },
	PL extends { project_id: string; label_id: string } = { project_id: string; label_id: string },
	LB extends Id = Id
> {
	projects: P[];
	tickets: T[];
	logs: L[];
	pins: PI[];
	skips: S[];
	deps: D[];
	itemLabels: IL[];
	projectLabels: PL[];
	labels: LB[];
}

export interface Roots {
	items?: string[];
	projects?: string[];
	labels?: string[];
}

export type Removal<X extends Tables = Tables> = {
	projects: X['projects'];
	items: X['tickets'];
	logs: X['logs'];
	pins: X['pins'];
	skips: X['skips'];
	deps: X['deps'];
	itemLabels: X['itemLabels'];
	projectLabels: X['projectLabels'];
	labels: X['labels'];
	loggedMinutes: number;
	/** What to ask the database to delete: the tops only, the rest goes by cascade. */
	roots: Required<Roots>;
};

/** Everything inside `starts` (them included), parents before what is inside them. */
function within<R extends Id>(rows: R[], parentOf: (r: R) => string | null, starts: Set<string>): R[] {
	const kids = new Map<string | null, R[]>();
	for (const r of rows) kids.set(parentOf(r), [...(kids.get(parentOf(r)) ?? []), r]);
	const inside = new Set<string>();
	const queue = rows.filter((r) => starts.has(r.id));
	while (queue.length) {
		const r = queue.shift()!;
		if (inside.has(r.id)) continue;
		inside.add(r.id);
		queue.push(...(kids.get(r.id) ?? []));
	}
	const byId = new Map(rows.map((r) => [r.id, r]));
	const levels = (r: R) => {
		let n = 0;
		for (let p = parentOf(r); p && inside.has(p) && n < 64; p = parentOf(byId.get(p)!)) n++;
		return n;
	};
	return rows.filter((r) => inside.has(r.id)).map((r) => [r, levels(r)] as const).sort((a, b) => a[1] - b[1]).map(([r]) => r);
}

export function takeOut<X extends Tables>(t: X, roots: Roots): Removal<X> {
	const projects = within(t.projects, (p) => p.parent_id, new Set(roots.projects));
	const goneProjects = new Set(projects.map((p) => p.id));
	const starts = new Set([...(roots.items ?? []), ...t.tickets.filter((i) => goneProjects.has(i.project_id ?? '')).map((i) => i.id)]);
	const items = within(t.tickets, (i) => i.parent_id, starts);
	const gone = new Set(items.map((i) => i.id));
	const goneLabels = new Set(roots.labels);
	const ends = (d: Dep) => [d.item_id, d.project_id, d.on_item, d.on_project];
	const logs = t.logs.filter((l) => gone.has(l.item_id));
	return {
		projects,
		items,
		logs,
		pins: t.pins.filter((p) => gone.has(p.item_id)),
		skips: t.skips.filter((s) => gone.has(s.item_id)),
		deps: t.deps.filter((d) => ends(d).some((x) => x && (gone.has(x) || goneProjects.has(x)))),
		itemLabels: t.itemLabels.filter((l) => gone.has(l.item_id) || goneLabels.has(l.label_id)),
		projectLabels: t.projectLabels.filter((l) => goneProjects.has(l.project_id) || goneLabels.has(l.label_id)),
		labels: t.labels.filter((l) => goneLabels.has(l.id)),
		loggedMinutes: logs.reduce((n, l) => n + l.minutes, 0),
		roots: {
			projects: projects.filter((p) => !goneProjects.has(p.parent_id ?? '')).map((p) => p.id),
			items: items.filter((i) => !gone.has(i.parent_id ?? '') && !goneProjects.has(i.project_id ?? '')).map((i) => i.id),
			labels: [...goneLabels]
		}
	} as Removal<X>;
}
