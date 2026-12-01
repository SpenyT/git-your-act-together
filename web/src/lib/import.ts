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

/** The prompt a student pastes into any AI chatbot together with their syllabus. */
export function importPrompt(today: string): string {
	return `You are helping a university student turn course syllabi into a study plan.
Read the syllabus at the end and list every graded or assessed item that has a date: exams, midterms, quizzes, assignments, labs, essays, projects, presentations, and readings with a due date.

Reply with ONLY one JSON code block in exactly this shape:
{
  "version": 2,
  "courses": [
    {
      "code": "MATH 221",
      "name": "Linear Algebra",
      "items": [
        {
          "ref": "midterm1",
          "kind": "exam",
          "title": "Midterm 1",
          "due": "2026-10-14T18:00",
          "difficulty": 4,
          "notes": "Chapters 1-4, 25%",
          "branch": "exams",
          "after": ["lab2"],
          "subtasks": [
            { "ref": "l1", "title": "Lecture 1: Vectors", "est_hours": 1.5 },
            { "ref": "l2", "title": "Lecture 2: Matrices", "est_hours": 1.5, "after": ["l1"] },
            { "title": "Problem set 1 (lectures 1-2)", "est_hours": 3, "due": "2026-10-10", "after": ["l1", "l2"] }
          ]
        },
        { "ref": "lab2", "kind": "assignment", "title": "Lab 2", "due": "2026-10-07", "est_hours": 3, "difficulty": 2 }
      ]
    }
  ]
}

Rules:
- kind: exam, assignment, reading, project or other. Quizzes and tests are exam; labs and presentations are assignment.
- due: local date and time as YYYY-MM-DDTHH:MM, or YYYY-MM-DD when no time is given. Today is ${today}, so use the right year.
- difficulty: a whole number from 1 (light) to 5 (hardest), judged from weight, scope and topic.
- est_hours: realistic total hours a typical student needs to prepare for or complete it (for exams, total study time). A number. Leave it out when the item has subtasks: their hours are added up.
- subtasks: the pieces a student actually works through, only when the syllabus shows what an item covers. For an exam, one subtask per lecture, chapter or topic it covers, plus practice problems or past papers; for a project, its milestones. Each has a title and est_hours (hours to study or do just that piece). Add "due" only if the piece must be done before the item itself, and "difficulty" (1-5) only if it differs. If the syllabus does not say what an item covers, leave subtasks out. Subtasks cannot have subtasks.
- ref: a short unique name for an item or a subtask (letters and digits, unique across the whole reply). Only needed when something else waits for it.
- after: the refs of items or subtasks that should be finished first, only when the material clearly implies an order (a lab report after its lab, a project proposal before the project). On an item it can point at items in other courses. Never make a loop, and never point a subtask at its own item or an item at its own subtask.
- If I give you lecture slides, problem sets or reading lists, read them to decide the order inside an item. Problems for a lecture go after that lecture. A lecture goes after an earlier one only when it builds on it heavily (it re-uses its definitions, results or examples throughout). That is an exception: most lectures wait for nothing, so never chain every subtask. If in doubt, leave "after" out.
- branch: a short lane name inside the course, like "labs", "exams" or "project", to group related items. Optional, at most 4 per course.
- notes: optional and short (chapters, weight, format).
- Only include items with a date. Do not invent anything.
- If I paste several syllabi, include one course for each.

Syllabus:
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
