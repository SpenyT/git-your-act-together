import type { Row } from './supabase.js';

type Project = Row<'projects'>;
const byCode = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Projects in tree order, each after its parent, with how deep it sits (0 at the top). Siblings
 * go by code (Week 2 before Week 10, case ignored). A project whose parent is missing counts as top-level.
 */
export function projectTree(projects: Project[]): { project: Project; depth: number }[] {
	const ids = new Set(projects.map((p) => p.id));
	const kids = new Map<string | null, Project[]>();
	for (const p of projects) {
		const up = p.parent_id && ids.has(p.parent_id) ? p.parent_id : null;
		kids.set(up, [...(kids.get(up) ?? []), p]);
	}
	const out: { project: Project; depth: number }[] = [];
	const seen = new Set<string>();
	const walk = (up: string | null, depth: number) => {
		for (const p of kids.get(up) ?? []) {
			if (seen.has(p.id)) continue; // a loop in bad data
			seen.add(p.id);
			out.push({ project: p, depth });
			walk(p.id, depth + 1);
		}
	};
	for (const list of kids.values()) list.sort((a, b) => byCode.compare(a.code, b.code));
	walk(null, 0);
	return out;
}

/** Select options for picking a project, nested; `show` keeps a project listed (archived ones, and what is inside them, are left out otherwise). */
export function projectOptions(projects: Project[], show?: string | null) {
	const hidden = new Set<string>();
	return projectTree(projects)
		.filter(({ project }) => {
			if (project.archived || hidden.has(project.parent_id ?? '')) hidden.add(project.id);
			return !hidden.has(project.id) || project.id === show;
		})
		.map(({ project, depth }) => ({ value: project.id, label: project.name, project, depth }));
}
