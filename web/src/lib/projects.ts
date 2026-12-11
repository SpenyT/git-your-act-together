import type { Row } from './supabase.js';
import type { TrackStatus } from './metrics.js';
import { addDays, daysBetween } from './date-core.js';

type Project = Row<'projects'>;
export const byCode = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Projects in tree order, each after its parent, with how deep it sits (0 at the top). Siblings
 * go by code (Week 2 before Week 10, case ignored) unless `order` says otherwise. A project whose parent is missing counts as top-level.
 */
export function projectTree<P extends Project>(projects: P[], order: (a: P, b: P) => number = (a, b) => byCode.compare(a.code, b.code)): { project: P; depth: number }[] {
	const ids = new Set(projects.map((p) => p.id));
	const kids = new Map<string | null, P[]>();
	for (const p of projects) {
		const up = p.parent_id && ids.has(p.parent_id) ? p.parent_id : null;
		kids.set(up, [...(kids.get(up) ?? []), p]);
	}
	const out: { project: P; depth: number }[] = [];
	const seen = new Set<string>();
	const walk = (up: string | null, depth: number) => {
		for (const p of kids.get(up) ?? []) {
			if (seen.has(p.id)) continue; // a loop in bad data
			seen.add(p.id);
			out.push({ project: p, depth });
			walk(p.id, depth + 1);
		}
	};
	for (const list of kids.values()) list.sort(order);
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

type Ticket = { id: string; title: string; project_id: string | null; due_at: string | null; done_at: string | null };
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
const worse = (a: TrackStatus | null, b: TrackStatus) => (a === null || RANK[b] > RANK[a] ? b : a);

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
	for (const t of tickets)
		for (const s of up(t.project_id)) {
			s.total++;
			if (t.done_at) s.done++;
		}
	for (const f of forecasts)
		for (const s of up(f.item.project_id)) {
			s.next ??= f.item;
			s.status = worse(s.status, f.status);
		}
	const end = addDays(today, days);
	for (const d of plan.days) {
		if (d.date < today || d.date >= end) continue;
		const i = daysBetween(today, d.date);
		for (const c of d.chunks) for (const s of up(projectOf.get(c.item_id) ?? null)) s.heat[i] += c.minutes;
	}
	return out;
}

type PathProject = Pick<Project, 'id' | 'parent_id' | 'code'> & { former_codes?: string[] };
/** A code as a URL segment: "MATH 221" → "math-221". Accents go; a code with no letters or digits left is empty. */
export const slug = (code: string) =>
	code
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
const short = (id: string) => id.slice(0, 8);

/**
 * Each project's address under /organize/projects: its codes from the root down ("math-221/labs"). Siblings that
 * slug the same (or to nothing) add a piece of their id ("lab-a~44444444"). With `sealed` (the vault is on) it is
 * the id alone, so no code reaches a server log.
 */
export function projectPaths(projects: PathProject[], sealed = false): Map<string, string> {
	const out = new Map<string, string>();
	if (sealed) {
		for (const p of projects) out.set(p.id, short(p.id));
		return out;
	}
	const seen = new Map<string, number>(); // parent + slug → how many siblings share it
	const key = (p: PathProject) => `${p.parent_id}/${slug(p.code)}`;
	for (const p of projects) seen.set(key(p), (seen.get(key(p)) ?? 0) + 1);
	const byId = new Map(projects.map((p) => [p.id, p]));
	const path = (p: PathProject, depth = 0): string => {
		const s = slug(p.code);
		const free = s && seen.get(key(p)) === 1 && (p.parent_id || s !== 'new'); // /organize/projects/new is the new-project page
		const seg = free ? s : `${s}~${short(p.id)}`;
		const up = p.parent_id ? byId.get(p.parent_id) : undefined;
		const done = out.get(p.id);
		if (done) return done;
		const full = up && depth < 32 ? `${path(up, depth + 1)}/${seg}` : seg;
		out.set(p.id, full);
		return full;
	};
	for (const p of projects) path(p);
	return out;
}

/**
 * The project an address opens. `exact` is false when it was found another way (a former code, a project that
 * moved), so the caller rewrites the address. `before` names a project that used this code before the one that
 * has it now. Null when nothing matches or the match is a guess between several.
 */
export function resolvePath(projects: PathProject[], paths: Map<string, string>, path: string): { id: string; exact: boolean; before?: string } | null {
	const segs = path.split('/').filter(Boolean).map((s) => decodeURIComponent(s).toLowerCase());
	const last = segs.at(-1) ?? '';
	const formerly = (p: PathProject, seg: string) => (p.former_codes ?? []).some((c) => slug(c) === seg);
	const only = <T>(xs: T[]) => (xs.length === 1 ? xs[0] : undefined);
	for (const [id, at] of paths)
		if (at === segs.join('/')) {
			const before = only(projects.filter((p) => p.id !== id && formerly(p, last)))?.id;
			return before ? { id, exact: true, before } : { id, exact: true };
		}
	// a piece of an id ("~44444444", or the whole segment when sealed)
	const tail = /(?:^|~)([0-9a-f]{8})$/.exec(last)?.[1];
	const byTail = tail && only(projects.filter((p) => short(p.id) === tail));
	if (byTail) return { id: byTail.id, exact: false };
	// walk down, each level by its code, else a code it had before
	let up: string | null = null;
	let found: PathProject | undefined;
	for (const seg of segs) {
		const kids = projects.filter((p) => (p.parent_id ?? null) === up);
		found = only(kids.filter((p) => slug(p.code) === seg)) ?? only(kids.filter((p) => formerly(p, seg)));
		if (!found) break;
		up = found.id;
	}
	if (found) return { id: found.id, exact: false };
	// ponytail: a moved project is found by its last segment alone; keep full former paths if that proves too loose
	const moved = only(projects.filter((p) => slug(p.code) === last)) ?? only(projects.filter((p) => formerly(p, last)));
	return moved ? { id: moved.id, exact: false } : null;
}
