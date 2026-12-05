// Syllabus import: the copyable AI prompt, and the review rows built from the engine's
// validated result. Pure functions; the page owns state and saving.
import type { ImportIssue, ImportItem, ImportResult, KnownItem, Kind } from './engine/index.js';
import { m } from './paraglide/messages.js';
import type { ItemInput } from './state/data.svelte.js';
import type { Item, Row } from './supabase.js';
import { localDate } from './date.js';

const sentences = m as unknown as Record<string, ((args: Record<string, string>) => string) | undefined>;

/** An issue from the engine as a sentence in the app's language: `imp_issue_<code>`. */
export const issueMessage = (i: ImportIssue): string => sentences[`imp_issue_${i.code}`]?.(i.args) ?? i.code;

/** What is being imported; each one starts from its own set of prompt parts. */
export type Scenario = 'syllabus' | 'exam' | 'problems' | 'project';

/** The parts of the reply the prompt asks for. Each one off is left out of the rules and of the example. */
export interface Parts {
	subtasks: boolean;
	waits: boolean;
	branches: boolean;
	difficulty: boolean;
	notes: boolean;
	/** Tell the AI the student's own projects and open items. */
	mine: boolean;
}

export const PRESETS: Record<Scenario, Parts> = {
	syllabus: { subtasks: true, waits: true, branches: true, difficulty: true, notes: true, mine: true },
	exam: { subtasks: true, waits: true, branches: false, difficulty: true, notes: false, mine: true },
	problems: { subtasks: true, waits: false, branches: false, difficulty: true, notes: false, mine: true },
	project: { subtasks: true, waits: true, branches: true, difficulty: true, notes: false, mine: true }
};

/** What the prompt says about the student's own work, so the AI reuses their projects and can add to their items. */
export interface Mine {
	projects: { code: string; name: string }[];
	items: { ref: string; code: string; kind: string; title: string; due: string }[];
}

const MAX_MINE_ITEMS = 60;

/** Short, stable names for the student's open top-level items: "x" and the start of the id, longer if two collide. */
export function mineRefs(items: Item[]): Map<string, Item> {
	const refs = new Map<string, Item>();
	for (const i of items) {
		if (i.done_at || i.parent_id) continue;
		const hex = i.id.replace(/-/g, '').toLowerCase();
		let n = 6;
		while (refs.has(`x${hex.slice(0, n)}`) && n < hex.length) n++;
		refs.set(`x${hex.slice(0, n)}`, i);
	}
	return refs;
}

const localDateTime = (iso: string): string => {
	const d = new Date(iso);
	const two = (n: number) => String(n).padStart(2, '0');
	return `${localDate(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** The same items for the engine, so it can check `existing` and `after` against them. */
export const knownOf = (refs: Map<string, Item>): KnownItem[] => [...refs].map(([ref, i]) => ({ ref, due: localDateTime(i.due_at), difficulty: i.difficulty }));

/** The projects and the next open items, as the prompt lists them. */
/** `kindOf`: what an item is (its first built-in label), as the prompt shows it. */
export function mineOf(projects: Row<'projects'>[], refs: Map<string, Item>, kindOf: (id: string) => string | null = () => null): Mine {
	const code = new Map(projects.map((c) => [c.id, c.code]));
	const items = [...refs]
		.sort(([, a], [, b]) => a.due_at.localeCompare(b.due_at))
		.slice(0, MAX_MINE_ITEMS)
		.map(([ref, i]) => ({ ref, code: code.get(i.project_id ?? '') ?? '', kind: kindOf(i.id) ?? '', title: i.title.replace(/\s+/g, ' ').trim(), due: localDate(i.due_at) }));
	return { projects: projects.filter((c) => !c.archived).map((c) => ({ code: c.code, name: c.name })), items };
}

export interface PromptOptions {
	scenario: Scenario;
	parts: Parts;
	/** The project the material belongs to (a code), when the scenario is about one item. */
	project?: string;
	/** The exam, assignment or project being planned. */
	target?: string;
	/** Its date, YYYY-MM-DD. */
	date?: string;
	/** The student's own projects and items, listed when the `mine` part is on. */
	mine?: Mine;
}

const intro = (o: Required<Omit<PromptOptions, 'mine'>>): string => {
	const about = [o.target && `"${o.target}"`, o.project && `in ${o.project}`, o.date && `on ${o.date}`].filter(Boolean).join(' ');
	switch (o.scenario) {
		case 'exam':
			return `You are helping a university student prepare for an exam${about ? `: ${about}` : ''}.
I will give you lecture slides, notes or a topic list. Plan the studying as ONE exam item with a subtask for each lecture, chapter or topic it covers, plus practice problems or past papers.`;
		case 'problems':
			return `You are helping a university student get through a problem set or assignment${about ? `: ${about}` : ''}.
I will give you its questions. Plan the work as ONE assignment item with a subtask for each question, or each group of related questions.`;
		case 'project':
			return `You are helping a university student plan a project${about ? `: ${about}` : ''}.
I will give you its description or brief. Plan the work as ONE project item whose subtasks are its milestones, in the order they happen.`;
		default:
			return `You are helping a university student turn course syllabi into a study plan.
Read the syllabus at the end and list every graded or assessed item that has a date: exams, midterms, quizzes, assignments, labs, essays, projects, presentations, and readings with a due date.`;
	}
};

/** The example reply, with only the parts that are switched on. */
function example(p: Parts, o: Required<Omit<PromptOptions, 'mine'>>): string {
	const sub = (title: string, hours: number, more: object | false = {}) => ({ title, est_hours: hours, ...more });
	const w = p.waits;
	const subtasks = [
		sub('Lecture 1: Vectors', 1.5, w && { ref: 'l1' }),
		sub('Lecture 2: Matrices', 1.5, w && { ref: 'l2', after: ['l1'] }),
		sub('Problem set 1 (lectures 1-2)', 3, { due: '2026-10-10', ...(w && { after: ['l1', 'l2'] }) })
	];
	const kind = o.scenario === 'problems' ? 'assignment' : o.scenario === 'project' ? 'deliverable' : 'exam';
	const main = {
		...(p.waits && { ref: 'main' }),
		kind,
		title: o.target || (kind === 'exam' ? 'Midterm 1' : kind === 'deliverable' ? 'Term project' : 'Problem set 3'),
		due: o.date ? `${o.date}T18:00` : '2026-10-14T18:00',
		...(p.difficulty && { difficulty: 4 }),
		...(p.notes && { notes: 'Chapters 1-4, 25%' }),
		...(p.branches && { branch: kind === 'exam' ? 'exams' : kind }),
		...(p.waits && o.scenario === 'syllabus' && { after: ['lab2'] }),
		...(p.subtasks ? { subtasks } : { est_hours: 6 })
	};
	const items =
		o.scenario === 'syllabus'
			? [main, { ...(p.waits && { ref: 'lab2' }), kind: 'assignment', title: 'Lab 2', due: '2026-10-07', est_hours: 3, ...(p.difficulty && { difficulty: 2 }) }]
			: [main];
	const code = o.project || 'MATH 221';
	return JSON.stringify({ version: 2, projects: [{ code, name: 'Linear Algebra', items }] }, null, 2);
}

/** The prompt a student pastes into any AI chatbot together with their material. */
export function importPrompt(today: string, opts: Partial<PromptOptions> = {}): string {
	const o: Required<Omit<PromptOptions, 'mine'>> = { scenario: 'syllabus', parts: PRESETS.syllabus, project: '', target: '', date: '', ...opts };
	const p = o.parts;
	const mine = p.mine && opts.mine?.projects.length ? opts.mine : undefined;
	const rules = [
		'kind: exam, assignment, reading, deliverable or other. Quizzes and tests are exam; labs and presentations are assignment.',
		`due: local date and time as YYYY-MM-DDTHH:MM, or YYYY-MM-DD when no time is given. Today is ${today}, so use the right year.`,
		p.difficulty && 'difficulty: a whole number from 1 (light) to 5 (hardest), judged from weight, scope and topic.',
		`est_hours: realistic total hours a typical student needs to prepare for or complete it (for exams, total study time). A number.${p.subtasks ? ' Leave it out when the item has subtasks: their hours are added up.' : ''}`,
		p.subtasks &&
			`subtasks: the pieces a student actually works through, only when the material shows what an item covers. For an exam, one subtask per lecture, chapter or topic it covers, plus practice problems or past papers; for a project, its milestones. Each has a title and est_hours (hours to study or do just that piece). Add "due" only if the piece must be done before the item itself${p.difficulty ? ', and "difficulty" (1-5) only if it differs' : ''}. If the material does not say what an item covers, leave subtasks out. Subtasks cannot have subtasks.`,
		p.waits && 'ref: a short unique name for an item or a subtask (letters and digits, unique across the whole reply). Only needed when something else waits for it.',
		p.waits &&
			'after: the refs of items or subtasks that should be finished first, only when the material clearly implies an order (a lab report after its lab, a project proposal before the project). On an item it can point at items in other projects. Never make a loop, and never point a subtask at its own item or an item at its own subtask.',
		p.waits &&
			p.subtasks &&
			'If I give you lecture slides, problem sets or reading lists, read them to decide the order inside an item. Problems for a lecture go after that lecture. A lecture goes after an earlier one only when it builds on it heavily (it re-uses its definitions, results or examples throughout). That is an exception: most lectures wait for nothing, so never chain every subtask. If in doubt, leave "after" out.',
		p.waits && o.scenario === 'project' && 'Milestones are done in order: each one waits (after) for the one before it.',
		p.branches && 'branch: a short lane name inside the project, like "labs", "exams" or "project", to group related items. Optional, at most 4 per project.',
		p.notes && 'notes: optional and short (chapters, weight, format).',
		mine && 'Reuse my project codes exactly when the material belongs to one of my projects (listed below).',
		mine && p.subtasks && mine.items.length > 0 &&
			'existing: to add subtasks to one of my open items listed below, put {"existing": "<its ref>", "subtasks": [...]} in that item\'s project, with no kind, title or due: those come from the item. Its subtasks are due on its date unless they give their own.',
		mine && p.waits && mine.items.length > 0 && 'after may also name the refs of my open items.',
		o.scenario === 'syllabus' ? 'Only include items with a date. Do not invent anything.' : 'Reply with that one item only. Do not invent anything the material does not support.',
		o.scenario === 'syllabus' && 'If I paste several syllabi, include one project for each.'
	].filter((r): r is string => !!r);
	return `${intro(o)}

Reply with ONLY one JSON code block in exactly this shape:
${example(p, o)}

Rules:
${rules.map((r) => `- ${r}`).join('\n')}
${mine ? `
My projects (reuse these codes exactly):
${mine.projects.map((c) => `- ${c.code} · ${c.name}`).join('\n')}
${mine.items.length ? `
My open items (ref · project · kind · due · title):
${mine.items.map((i) => `- ${i.ref} · ${i.code} · ${i.kind} · ${i.due} · ${i.title}`).join('\n')}
` : ''}` : ''}
${o.scenario === 'syllabus' ? 'Syllabus' : 'Material'}:
`;
}

export interface ReviewSub {
	key: string;
	title: string;
	date: string;
	time: string;
	hours: number;
	difficulty: number;
	ref: string | null;
	after: string[];
}

export interface ReviewRow {
	key: string;
	code: string;
	projectName: string;
	/** Matches a project the student already has (by code, ignoring case). */
	existingProjectId: string | null;
	/** Same project, title and due date as an item already in the plan. */
	duplicate: boolean;
	include: boolean;
	kind: Kind;
	title: string;
	date: string;
	time: string;
	/** Ignored when there are subtasks: the hours are theirs, added up. */
	hours: number;
	difficulty: number;
	notes: string | null;
	/** What other rows point at with `after`. */
	ref: string | null;
	/** A lane of work inside the project. */
	branch: string | null;
	/** Refs of rows this waits for. */
	after: string[];
	subtasks: ReviewSub[];
	/** One of the student's own items: this row only adds its subtasks to it, and its fields are read-only. */
	existingItemId: string | null;
	existingBranchId: string | null;
}

const norm = (s: string) => s.trim().toLowerCase();
const quarter = (minutes: number) => Math.round((minutes / 60) * 4) / 4 || 0.25;

/** Minutes the student will be working on a row: its subtasks added up, else its own hours. */
export const rowMinutes = (r: Pick<ReviewRow, 'hours' | 'subtasks'>): number =>
	r.subtasks.length ? r.subtasks.reduce((s, x) => s + Math.max(1, Math.round(x.hours * 60)), 0) : Math.max(1, Math.round(r.hours * 60));

/** Turns validated import data into editable rows; duplicates start unticked. */
export function toReviewRows(
	result: ImportResult,
	projects: Row<'projects'>[],
	items: Item[],
	/** The refs the prompt gave the student's own items. */
	mine: Map<string, Item> = new Map(),
	kindOf: (id: string) => Kind | null = () => null
): ReviewRow[] {
	const byCode = new Map(projects.map((c) => [norm(c.code), c]));
	const existing = new Set(items.map((i) => `${i.project_id}|${norm(i.title)}|${localDate(i.due_at)}`));
	return result.projects.flatMap((c, ci) => {
		const project = byCode.get(norm(c.code));
		return c.items.map((it, ii) => {
			const target = it.existing ? mine.get(it.existing) : undefined;
			if (target) return existingRow(`${ci}-${ii}`, it, target, projects, kindOf(target.id));
			const [date, time] = it.due.split('T');
			const duplicate = !!project && existing.has(`${project.id}|${norm(it.title)}|${date}`);
			return {
				key: `${ci}-${ii}`,
				code: project?.code ?? c.code,
				projectName: project?.name ?? c.name,
				existingProjectId: project?.id ?? null,
				duplicate,
				include: !duplicate,
				kind: it.kind,
				title: it.title,
				date,
				time,
				hours: Math.round((it.est_minutes / 60) * 2) / 2 || 0.5,
				difficulty: it.difficulty,
				notes: it.notes,
				ref: it.ref,
				branch: it.branch,
				after: it.after,
				subtasks: reviewSubs(`${ci}-${ii}`, it),
				existingItemId: null,
				existingBranchId: null
			};
		});
	});
}

const reviewSubs = (key: string, it: ImportItem): ReviewSub[] =>
	it.subtasks.map((s, si) => {
		const [sd, st] = s.due.split('T');
		return { key: `${key}-${si}`, title: s.title, date: sd, time: st, hours: quarter(s.est_minutes), difficulty: s.difficulty, ref: s.ref, after: s.after };
	});

/** A reply entry that adds subtasks to one of the student's own items. */
function existingRow(key: string, it: ImportItem, target: Item, projects: Row<'projects'>[], kind: Kind | null): ReviewRow {
	const project = projects.find((c) => c.id === target.project_id);
	const [date, time] = localDateTime(target.due_at).split('T');
	return {
		key,
		code: project?.code ?? '',
		projectName: project?.name ?? '',
		existingProjectId: target.project_id,
		duplicate: false,
		include: true,
		kind: kind ?? 'other',
		title: target.title,
		date,
		time,
		hours: 0.5,
		difficulty: target.difficulty as number,
		notes: null,
		ref: null,
		branch: null,
		after: [],
		subtasks: reviewSubs(key, it),
		existingItemId: target.id,
		existingBranchId: target.branch_id
	};
}

// ---- editing the review: pure helpers over the rows, so they can be tested without a page ----

type Node = ReviewRow | ReviewSub;

/** A name other rows can wait for: the node's own ref, or a new unique one. */
export function refOf(rows: ReviewRow[], n: Node): string {
	if (n.ref) return n.ref;
	const taken = new Set(rows.flatMap((r) => [r.ref, ...r.subtasks.map((s) => s.ref)]));
	let ref = `k${n.key}`.toLowerCase().replace(/[^a-z0-9]/g, '');
	while (taken.has(ref)) ref += 'x';
	n.ref = ref;
	return ref;
}

/** Does the row or subtask named `ref` (through what it waits for) end up waiting for `goal`? */
function reaches(rows: ReviewRow[], ref: string, goal: string): boolean {
	const after = new Map<string, string[]>();
	for (const n of rows.flatMap((r) => [r, ...r.subtasks])) if (n.ref) after.set(n.ref, n.after);
	const seen = new Set<string>();
	const stack = [ref];
	while (stack.length) {
		const x = stack.pop()!;
		if (x === goal) return true;
		if (seen.has(x)) continue;
		seen.add(x);
		stack.push(...(after.get(x) ?? []));
	}
	return false;
}

/**
 * Makes `owner` wait for `target` (a row, a subtask, or the ref of one of the student's own items).
 * Refused with 'loop' when the target already waits, through others, for the owner.
 */
export function addWait(rows: ReviewRow[], owner: Node, target: Node | string): 'ok' | 'loop' {
	const ref = typeof target === 'string' ? target : refOf(rows, target);
	if (typeof target !== 'string' && owner.ref && reaches(rows, ref, owner.ref)) return 'loop';
	if (!owner.after.includes(ref)) owner.after.push(ref);
	return 'ok';
}

/** Moves a subtask up (-1) or down (1) within its row. */
export function moveSub(row: ReviewRow, i: number, by: -1 | 1) {
	const j = i + by;
	if (j < 0 || j >= row.subtasks.length) return;
	[row.subtasks[i], row.subtasks[j]] = [row.subtasks[j], row.subtasks[i]];
}

/** A subtask to fill in: the first one keeps the row's hours, so adding it does not change the total. */
export function addSub(row: ReviewRow) {
	row.subtasks.push({ key: `${row.key}+${crypto.randomUUID().slice(0, 8)}`, title: '', date: row.date, time: row.time, hours: row.subtasks.length ? 1 : row.hours, difficulty: row.difficulty, ref: null, after: [] });
}

/** An empty item to fill in, in a project. */
export function newRow(project: { code: string; name: string; id: string | null }, date: string): ReviewRow {
	return {
		key: `new-${crypto.randomUUID().slice(0, 8)}`,
		code: project.code,
		projectName: project.name,
		existingProjectId: project.id,
		duplicate: false,
		include: true,
		kind: 'assignment',
		title: '',
		date,
		time: '',
		hours: 2,
		difficulty: 3,
		notes: null,
		ref: null,
		branch: null,
		after: [],
		subtasks: [],
		existingItemId: null,
		existingBranchId: null
	};
}

/** Projects that ticked rows need but the student doesn't have yet, one per code. */
export function newProjects(rows: ReviewRow[]): { code: string; name: string }[] {
	const seen = new Map<string, { code: string; name: string }>();
	for (const r of rows) if (r.include && !r.existingProjectId && !seen.has(norm(r.code))) seen.set(norm(r.code), { code: r.code, name: r.projectName });
	return [...seen.values()];
}

const due = (date: string, time: string) => new Date(`${date}T${time || '23:59'}`).toISOString();

/**
 * What saving the ticked rows writes: items (parents before their subtasks), the waits between
 * them, and the branches they sit on. `projectId` and `branchId` say where each row goes.
 */
export function toSave(
	rows: ReviewRow[],
	projectId: (code: string) => string,
	branchId: (code: string, name: string) => string | null,
	/** The student's own items by the refs the prompt gave them, for waits that name them. */
	known: Map<string, string> = new Map()
): { items: ItemInput[]; waits: [string, string][] } {
	const picked = rows.filter((r) => r.include);
	const idOf = new Map<string, string>(known);
	for (const r of picked) {
		if (r.ref) idOf.set(r.ref, crypto.randomUUID());
		for (const s of r.subtasks) if (s.ref) idOf.set(s.ref, crypto.randomUUID());
	}
	const items: ItemInput[] = [];
	const waits: [string, string][] = [];
	const waitsFor = (id: string, after: string[]) => {
		// a wait on a row that wasn't ticked is dropped
		for (const ref of after) {
			const dep = idOf.get(ref);
			if (dep && dep !== id) waits.push([id, dep]);
		}
	};
	for (const r of picked) {
		const id = r.existingItemId ?? ((r.ref && idOf.get(r.ref)) || crypto.randomUUID());
		const project_id = projectId(r.code);
		const branch_id = r.existingItemId ? r.existingBranchId : r.branch ? branchId(r.code, r.branch) : null;
		// an item the student already has is not saved again: its subtasks just go under it
		if (!r.existingItemId)
			items.push({
				id,
				project_id,
				kind: r.kind,
				title: r.title.trim(),
				due_at: due(r.date, r.time),
				est_minutes: rowMinutes(r),
				difficulty: r.difficulty,
				notes: r.notes,
				branch_id
			});
		for (const s of r.subtasks) {
			const sid = (s.ref && idOf.get(s.ref)) || crypto.randomUUID();
			waitsFor(sid, s.after);
			items.push({
				id: sid,
				project_id,
				kind: r.kind,
				title: s.title.trim(),
				due_at: due(s.date, s.time),
				est_minutes: Math.max(1, Math.round(s.hours * 60)),
				difficulty: s.difficulty,
				parent_id: id,
				branch_id
			});
		}
		waitsFor(id, r.after);
	}
	return { items, waits };
}
