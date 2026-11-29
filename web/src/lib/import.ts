// Syllabus import: the copyable AI prompt, and the review rows built from the engine's
// validated result. Pure functions; the page owns state and saving.
import type { ImportResult, Kind } from './engine/index.js';
import type { Row } from './supabase.js';
import { localDate } from './date.js';

/** The prompt a student pastes into any AI chatbot together with their syllabus. */
export function importPrompt(today: string): string {
	return `You are helping a university student turn a course syllabus into a study plan.
Read the syllabus at the end and list every graded or assessed item that has a date: exams, midterms, quizzes, assignments, labs, essays, projects, presentations, and readings with a due date.

Reply with ONLY one JSON code block in exactly this shape:
{
  "version": 1,
  "courses": [
    {
      "code": "MATH 221",
      "name": "Linear Algebra",
      "items": [
        { "kind": "exam", "title": "Midterm 1", "due": "2026-10-14T18:00", "est_hours": 10, "difficulty": 4, "notes": "Chapters 1-4, 25%" }
      ]
    }
  ]
}

Rules:
- kind: exam, assignment, reading, project or other. Quizzes and tests are exam; labs and presentations are assignment.
- due: local date and time as YYYY-MM-DDTHH:MM, or YYYY-MM-DD when no time is given. Today is ${today}, so use the right year.
- est_hours: realistic total hours a typical student needs to prepare for or complete it (for exams, total study time). A number.
- difficulty: a whole number from 1 (light) to 5 (hardest), judged from weight, scope and topic.
- notes: optional and short (chapters, weight, format).
- Only include items with a date. Do not invent anything.
- If I paste several syllabi, include one course for each.

Syllabus:
`;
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
	hours: number;
	difficulty: number;
	notes: string | null;
}

const norm = (s: string) => s.trim().toLowerCase();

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
				notes: it.notes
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
