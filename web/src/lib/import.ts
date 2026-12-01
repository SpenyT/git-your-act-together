// Syllabus import: the copyable AI prompt, and the review rows built from the engine's
// validated result. Pure functions; the page owns state and saving.
import type { ImportIssue, ImportResult, Kind } from './engine/index.js';
import { m } from './paraglide/messages.js';
import type { ItemInput } from './state/data.svelte.js';
import type { Row } from './supabase.js';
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
}

export const PRESETS: Record<Scenario, Parts> = {
	syllabus: { subtasks: true, waits: true, branches: true, difficulty: true, notes: true },
	exam: { subtasks: true, waits: true, branches: false, difficulty: true, notes: false },
	problems: { subtasks: true, waits: false, branches: false, difficulty: true, notes: false },
	project: { subtasks: true, waits: true, branches: true, difficulty: true, notes: false }
};

export interface PromptOptions {
	scenario: Scenario;
	parts: Parts;
	/** The course the material belongs to (a code), when the scenario is about one item. */
	course?: string;
	/** The exam, assignment or project being planned. */
	target?: string;
	/** Its date, YYYY-MM-DD. */
	date?: string;
}

const intro = (o: Required<PromptOptions>): string => {
	const about = [o.target && `"${o.target}"`, o.course && `in ${o.course}`, o.date && `on ${o.date}`].filter(Boolean).join(' ');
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
function example(p: Parts, o: Required<PromptOptions>): string {
	const sub = (title: string, hours: number, more: object = {}) => ({ title, est_hours: hours, ...more });
	const subtasks = p.waits
		? [sub('Lecture 1: Vectors', 1.5, { ref: 'l1' }), sub('Lecture 2: Matrices', 1.5, { ref: 'l2', after: ['l1'] }), sub('Problem set 1 (lectures 1-2)', 3, { due: '2026-10-10', after: ['l1', 'l2'] })]
		: [sub('Lecture 1: Vectors', 1.5), sub('Lecture 2: Matrices', 1.5), sub('Problem set 1 (lectures 1-2)', 3, { due: '2026-10-10' })];
	const kind = o.scenario === 'problems' ? 'assignment' : o.scenario === 'project' ? 'project' : 'exam';
	const main = {
		...(p.waits && { ref: 'main' }),
		kind,
		title: o.target || (kind === 'exam' ? 'Midterm 1' : kind === 'project' ? 'Term project' : 'Problem set 3'),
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
	const code = o.course || 'MATH 221';
	return JSON.stringify({ version: 2, courses: [{ code, name: 'Linear Algebra', items }] }, null, 2);
}

/** The prompt a student pastes into any AI chatbot together with their material. */
export function importPrompt(today: string, opts: Partial<PromptOptions> = {}): string {
	const o: Required<PromptOptions> = { scenario: 'syllabus', parts: PRESETS.syllabus, course: '', target: '', date: '', ...opts };
	const p = o.parts;
	const rules = [
		'kind: exam, assignment, reading, project or other. Quizzes and tests are exam; labs and presentations are assignment.',
		`due: local date and time as YYYY-MM-DDTHH:MM, or YYYY-MM-DD when no time is given. Today is ${today}, so use the right year.`,
		p.difficulty && 'difficulty: a whole number from 1 (light) to 5 (hardest), judged from weight, scope and topic.',
		`est_hours: realistic total hours a typical student needs to prepare for or complete it (for exams, total study time). A number.${p.subtasks ? ' Leave it out when the item has subtasks: their hours are added up.' : ''}`,
		p.subtasks &&
			`subtasks: the pieces a student actually works through, only when the material shows what an item covers. For an exam, one subtask per lecture, chapter or topic it covers, plus practice problems or past papers; for a project, its milestones. Each has a title and est_hours (hours to study or do just that piece). Add "due" only if the piece must be done before the item itself${p.difficulty ? ', and "difficulty" (1-5) only if it differs' : ''}. If the material does not say what an item covers, leave subtasks out. Subtasks cannot have subtasks.`,
		p.waits && 'ref: a short unique name for an item or a subtask (letters and digits, unique across the whole reply). Only needed when something else waits for it.',
		p.waits &&
			'after: the refs of items or subtasks that should be finished first, only when the material clearly implies an order (a lab report after its lab, a project proposal before the project). On an item it can point at items in other courses. Never make a loop, and never point a subtask at its own item or an item at its own subtask.',
		p.waits &&
			p.subtasks &&
			'If I give you lecture slides, problem sets or reading lists, read them to decide the order inside an item. Problems for a lecture go after that lecture. A lecture goes after an earlier one only when it builds on it heavily (it re-uses its definitions, results or examples throughout). That is an exception: most lectures wait for nothing, so never chain every subtask. If in doubt, leave "after" out.',
		p.waits && o.scenario === 'project' && 'Milestones are done in order: each one waits (after) for the one before it.',
		p.branches && 'branch: a short lane name inside the course, like "labs", "exams" or "project", to group related items. Optional, at most 4 per course.',
		p.notes && 'notes: optional and short (chapters, weight, format).',
		o.scenario === 'syllabus' ? 'Only include items with a date. Do not invent anything.' : 'Reply with that one item only. Do not invent anything the material does not support.',
		o.scenario === 'syllabus' && 'If I paste several syllabi, include one course for each.'
	].filter((r): r is string => !!r);
	return `${intro(o)}

Reply with ONLY one JSON code block in exactly this shape:
${example(p, o)}

Rules:
${rules.map((r) => `- ${r}`).join('\n')}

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
	courseName: string;
	/** Matches a course the student already has (by code, ignoring case). */
	existingCourseId: string | null;
	/** Same course, title and due date as an item already in the plan. */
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
	/** A lane of work inside the course. */
	branch: string | null;
	/** Refs of rows this waits for. */
	after: string[];
	subtasks: ReviewSub[];
}

const norm = (s: string) => s.trim().toLowerCase();
const quarter = (minutes: number) => Math.round((minutes / 60) * 4) / 4 || 0.25;

/** Minutes the student will be working on a row: its subtasks added up, else its own hours. */
export const rowMinutes = (r: Pick<ReviewRow, 'hours' | 'subtasks'>): number =>
	r.subtasks.length ? r.subtasks.reduce((s, x) => s + Math.max(1, Math.round(x.hours * 60)), 0) : Math.max(1, Math.round(r.hours * 60));

/** Turns validated import data into editable rows; duplicates start unticked. */
export function toReviewRows(
	result: ImportResult,
	courses: Row<'courses'>[],
	items: Row<'items'>[]
): ReviewRow[] {
	const byCode = new Map(courses.map((c) => [norm(c.code), c]));
	const existing = new Set(items.map((i) => `${i.course_id}|${norm(i.title)}|${localDate(i.due_at)}`));
	return result.courses.flatMap((c, ci) => {
		const course = byCode.get(norm(c.code));
		return c.items.map((it, ii) => {
			const [date, time] = it.due.split('T');
			const duplicate = !!course && existing.has(`${course.id}|${norm(it.title)}|${date}`);
			return {
				key: `${ci}-${ii}`,
				code: course?.code ?? c.code,
				courseName: course?.name ?? c.name,
				existingCourseId: course?.id ?? null,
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
				subtasks: it.subtasks.map((s, si) => {
					const [sd, st] = s.due.split('T');
					return { key: `${ci}-${ii}-${si}`, title: s.title, date: sd, time: st, hours: quarter(s.est_minutes), difficulty: s.difficulty, ref: s.ref, after: s.after };
				})
			};
		});
	});
}

/** Courses that ticked rows need but the student doesn't have yet, one per code. */
export function newCourses(rows: ReviewRow[]): { code: string; name: string }[] {
	const seen = new Map<string, { code: string; name: string }>();
	for (const r of rows) if (r.include && !r.existingCourseId && !seen.has(norm(r.code))) seen.set(norm(r.code), { code: r.code, name: r.courseName });
	return [...seen.values()];
}

const due = (date: string, time: string) => new Date(`${date}T${time || '23:59'}`).toISOString();

/**
 * What saving the ticked rows writes: items (parents before their subtasks), the waits between
 * them, and the branches they sit on. `courseId` and `branchId` say where each row goes.
 */
export function toSave(
	rows: ReviewRow[],
	courseId: (code: string) => string,
	branchId: (code: string, name: string) => string | null
): { items: ItemInput[]; waits: [string, string][] } {
	const picked = rows.filter((r) => r.include);
	const idOf = new Map<string, string>();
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
		const id = (r.ref && idOf.get(r.ref)) || crypto.randomUUID();
		const course_id = courseId(r.code);
		const branch_id = r.branch ? branchId(r.code, r.branch) : null;
		items.push({
			id,
			course_id,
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
				course_id,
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
