import type { Row } from './supabase.js';
import type { TrackStatus } from './metrics.js';
import { addDays, daysBetween } from './date-core.js';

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

type Ticket = { id: string; project_id: string | null; due_at: string | null; done_at: string | null };
export interface ProjectSummary<T extends Ticket = Ticket> {
	/** The worst of its open deadlines (its sub-projects' too); null when none is open. */
	status: TrackStatus | null;
	/** The open item due first. */
	next: T | null;
	/** Planned minutes per day from today, one entry a day. */
	heat: number[];
	done: number;
	total: number;
}
const RANK: Record<TrackStatus, number> = { 'on-track': 0, tight: 1, short: 2 };

/**
 * What the projects list shows of each project, its sub-projects counted in: how it is going, what is next,
 * the work planned in the next `days`, and how many items are done. `forecasts` come sorted by due date
 * (metrics.forecast), so the first one a project meets is its next.
 */
export function projectSummaries<T extends Ticket>(
	projects: Pick<Project, 'id' | 'parent_id'>[],
	tickets: T[],
	forecasts: { item: T; status: TrackStatus }[],
	plan: { days: { date: string; chunks: { item_id: string; minutes: number }[] }[] },
	today: string,
	days = 14
): Map<string, ProjectSummary<T>> {
	const parent = new Map(projects.map((p) => [p.id, p.parent_id]));
	const out = new Map<string, ProjectSummary<T>>(projects.map((p) => [p.id, { status: null, next: null, heat: new Array<number>(days).fill(0), done: 0, total: 0 }]));
	/** Each summary the item counts in: its project's, then every one above it. */
	const up = function* (project: string | null) {
		for (let p = project, d = 0; p && d < 32; p = parent.get(p) ?? null, d++) {
			const s = out.get(p);
			if (s) yield s;
		}
	};
	const projectOf = new Map(tickets.map((t) => [t.id, t.project_id]));
	for (const t of tickets) for (const s of up(t.project_id)) (s.total++, t.done_at && s.done++);
	for (const f of forecasts)
		for (const s of up(f.item.project_id)) {
			s.next ??= f.item;
			if (s.status === null || RANK[f.status] > RANK[s.status]) s.status = f.status;
		}
	const end = addDays(today, days);
	for (const d of plan.days) {
		if (d.date < today || d.date >= end) continue;
		const i = daysBetween(today, d.date);
		for (const c of d.chunks) for (const s of up(projectOf.get(c.item_id) ?? null)) s.heat[i] += c.minutes;
	}
	return out;
}
