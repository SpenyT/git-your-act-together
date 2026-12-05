import { expect, test } from 'vitest';
import type { ImportItem, ImportResult } from './engine/index.js';
import type { Item, Row } from './supabase.js';
import { addSub, addWait, importPrompt, issueMessage, knownOf, mineOf, mineRefs, moveSub, newProjects, newRow, PRESETS, rowMinutes, toReviewRows, toSave } from './import.js';

const math: Row<'projects'> = { id: 'm', user_id: 'u', workspace_id: 'w', code: 'MATH 221', name: 'Linear Algebra', color: '#6e8bff', archived: false, note: null, created_at: '' };
const existingMidterm: Item = {
	id: 'i1',
	user_id: 'u', workspace_id: 'w',
	project_id: 'm',
	title: 'Midterm 1',
	due_at: new Date(2026, 9, 14, 18, 0).toISOString(),
	est_minutes: 600,
	difficulty: 4,
	notes: null,
	done_at: null,
	parent_id: null,
	branch_id: null,
	unblocked: false, status: 'todo', priority: 3,
	created_at: ''
};
/** What the student's own items are (their first built-in label). */
const kindOf = (id: string) => (id === existingMidterm.id ? ('exam' as const) : null);
const item = (over: Partial<ImportItem>): ImportItem => ({
	kind: 'assignment',
	title: 'x',
	due: '2026-10-20T23:59',
	est_minutes: 60,
	difficulty: 3,
	notes: null,
	ref: null,
	branch: null,
	after: [],
	subtasks: [],
	existing: null,
	...over
});
const result: ImportResult = {
	errors: [],
	warnings: [],
	projects: [
		{
			code: 'math 221', // different case: still the same project
			name: 'Lin Alg',
			items: [
				item({ kind: 'exam', title: 'midterm 1 ', due: '2026-10-14T18:00', est_minutes: 600, difficulty: 4 }),
				item({ title: 'PS 3', est_minutes: 100, difficulty: 2, notes: 'Ch 3' })
			]
		},
		{ code: 'ENGL 110', name: 'Literature', items: [item({ kind: 'reading', title: 'Ch 1', due: '2026-10-01T23:59', est_minutes: 20, difficulty: 1 })] }
	]
};

test('rows reuse existing projects by code and untick items already in the plan', () => {
	const rows = toReviewRows(result, [math], [existingMidterm]);
	expect(rows.map((r) => [r.code, r.existingProjectId, r.duplicate, r.include])).toEqual([
		['MATH 221', 'm', true, false],
		['MATH 221', 'm', false, true],
		['ENGL 110', null, false, true]
	]);
	expect(rows[1]).toMatchObject({ date: '2026-10-20', time: '23:59', hours: 1.5, notes: 'Ch 3' }); // 100 min → nearest half hour
	expect(rows[2].hours).toBe(0.5); // never rounds down to zero
});

test('new projects: only for ticked rows, once per code', () => {
	const rows = toReviewRows(result, [math], [existingMidterm]);
	expect(newProjects(rows)).toEqual([{ code: 'ENGL 110', name: 'Literature' }]);
	expect(newProjects(rows.map((r) => ({ ...r, include: r.code !== 'ENGL 110' && r.include })))).toEqual([]);
});

test('the prompt names today and asks for the v2 shape with subtasks, waits and branches', () => {
	const p = importPrompt('2026-11-29');
	expect(p).toContain('Today is 2026-11-29');
	for (const word of ['"version": 2', '"subtasks"', '"after"', '"ref"', '"branch"', 'Leave it out when the item has subtasks']) expect(p).toContain(word);
});

test('each scenario asks for its own thing, and parts that are off leave the rules and the example', () => {
	const exam = importPrompt('2026-11-29', { scenario: 'exam', parts: PRESETS.exam, project: 'MATH 221', target: 'Midterm 2', date: '2026-12-10' });
	expect(exam).toContain('prepare for an exam: "Midterm 2" in MATH 221 on 2026-12-10');
	expect(exam).toContain('"title": "Midterm 2"');
	expect(exam).toContain('"due": "2026-12-10T18:00"');
	expect(exam).toContain('Material:');
	expect(exam).not.toContain('If I paste several syllabi');
	expect(exam).not.toContain('"branch"');

	const problems = importPrompt('2026-11-29', { scenario: 'problems', parts: PRESETS.problems });
	expect(problems).toContain('a subtask for each question');
	expect(problems).not.toContain('"after"');
	expect(problems).not.toContain('"ref"');

	const project = importPrompt('2026-11-29', { scenario: 'project', parts: PRESETS.project });
	expect(project).toContain('each one waits (after) for the one before it');
	expect(project).toContain('"kind": "deliverable"');

	// the parts are independent of the scenario
	const bare = importPrompt('2026-11-29', { parts: { subtasks: false, waits: false, branches: false, difficulty: false, notes: false, mine: false } });
	for (const word of ['"subtasks"', '"after"', '"ref"', '"branch"', '"difficulty"', '"notes"', 'Leave it out when']) expect(bare).not.toContain(word);
	expect(bare).toContain('"est_hours": 6');
});

test('the default prompt is the whole-syllabus one with every part', () => {
	expect(importPrompt('2026-11-29')).toBe(importPrompt('2026-11-29', { scenario: 'syllabus', parts: PRESETS.syllabus }));
	expect(importPrompt('2026-11-29')).toContain('Syllabus:');
});

const v2: ImportResult = {
	errors: [],
	warnings: [],
	projects: [
		{
			code: 'MATH 221',
			name: 'Linear Algebra',
			items: [
				item({
					ref: 'mid',
					kind: 'exam',
					title: 'Midterm 1',
					due: '2026-10-14T18:00',
					est_minutes: 270,
					branch: 'exams',
					after: ['lab'],
					subtasks: [
						{ title: 'Lecture 1', due: '2026-10-14T18:00', est_minutes: 90, difficulty: 4, ref: 'l1', after: [] },
						{ title: 'Practice set', due: '2026-10-10T23:59', est_minutes: 180, difficulty: 2, ref: null, after: ['l1'] }
					]
				}),
				item({ ref: 'lab', title: 'Lab 2', due: '2026-10-07T23:59', est_minutes: 180 })
			]
		},
		{ code: 'PHYS 201', name: 'Mechanics', items: [item({ title: 'Report', after: ['mid'] })] }
	]
};

test('subtasks come through as editable pieces, and a row’s hours are theirs added up', () => {
	const rows = toReviewRows(v2, [], []);
	expect(rows[0].subtasks.map((s) => [s.title, s.date, s.hours])).toEqual([
		['Lecture 1', '2026-10-14', 1.5],
		['Practice set', '2026-10-10', 3]
	]);
	expect(rowMinutes(rows[0])).toBe(270);
	rows[0].subtasks[0].hours = 2; // edited in the review
	expect(rowMinutes(rows[0])).toBe(300);
	expect(rowMinutes(rows[1])).toBe(180);
});

test('saving writes parents before their subtasks, waits between rows, and drops waits on unticked rows', () => {
	const rows = toReviewRows(v2, [], []);
	const out = toSave(rows, (code) => `project-${code}`, (code, name) => `branch-${code}-${name}`);
	expect(out.items.map((i) => [i.title, i.parent_id ? 'sub' : 'item'])).toEqual([
		['Midterm 1', 'item'],
		['Lecture 1', 'sub'],
		['Practice set', 'sub'],
		['Lab 2', 'item'],
		['Report', 'item']
	]);
	const [mid, l1, ps, lab, report] = out.items;
	expect([l1.parent_id, ps.parent_id]).toEqual([mid.id, mid.id]);
	expect(mid).toMatchObject({ est_minutes: 270, project_id: 'project-MATH 221', branch_id: 'branch-MATH 221-exams', kind: 'exam' });
	expect(l1).toMatchObject({ kind: 'exam', branch_id: 'branch-MATH 221-exams', est_minutes: 90, difficulty: 4 });
	expect(lab.branch_id).toBeNull();
	expect(new Set(out.items.map((i) => i.id)).size).toBe(5);
	expect(out.waits).toEqual([
		[ps.id, l1.id], // the practice set waits for the lecture
		[mid.id, lab.id],
		[report.id, mid.id]
	]);

	// leave the lab out: the midterm no longer waits for it, the report still waits for the midterm
	rows[1].include = false;
	const without = toSave(rows, (c) => c, () => null);
	const [mid2, l12, ps2, report2] = without.items; // Midterm, its two subtasks, Report
	expect(without.items.map((i) => i.title)).toEqual(['Midterm 1', 'Lecture 1', 'Practice set', 'Report']);
	expect(without.waits).toEqual([[ps2.id, l12.id], [report2.id, mid2.id]]);
});

test("the engine's issues become sentences with the values filled in", () => {
	const issue = { code: 'bad_kind', args: { project: 'MATH 221', n: '1', title: 'Midterm 1', got: 'quiz' } };
	expect(issueMessage(issue)).toBe('MATH 221, item 1 (Midterm 1): kind must be exam, assignment, reading, deliverable or other, not “quiz”.');
	expect(issueMessage({ code: 'no_projects', args: {} })).toBe('No projects found.');
	// a code the page doesn't know still shows something, rather than nothing
	expect(issueMessage({ code: 'something_new', args: {} })).toBe('something_new');
});

test('the prompt lists the student’s projects and open items, and says how to add to them', () => {
	const done = { ...existingMidterm, id: 'i2', title: 'Done thing', done_at: new Date().toISOString() };
	const sub = { ...existingMidterm, id: 'i3', title: 'A subtask', parent_id: 'i1' };
	const refs = mineRefs([existingMidterm, done, sub]);
	expect([...refs.keys()]).toEqual(['xi1']); // open top-level items only
	const mine = mineOf([math], refs, kindOf);
	const p = importPrompt('2026-11-29', { mine });
	expect(p).toContain('My projects (reuse these codes exactly):\n- MATH 221 · Linear Algebra');
	expect(p).toContain('- xi1 · MATH 221 · exam · 2026-10-14 · Midterm 1');
	expect(p).toContain('{"existing": "<its ref>", "subtasks": [...]}');
	expect(p).toContain('after may also name the refs of my open items.');
	// switched off, or nothing to list: nothing about them
	expect(importPrompt('2026-11-29', { mine, parts: { ...PRESETS.syllabus, mine: false } })).not.toContain('My projects');
	expect(importPrompt('2026-11-29', { mine: { projects: [], items: [] } })).not.toContain('My projects');
	// a ref is longer when two ids start the same
	const twin = { ...existingMidterm, id: 'abcdef1234' };
	expect([...mineRefs([twin, { ...twin, id: 'abcdef5678' }]).keys()]).toEqual(['xabcdef', 'xabcdef5']);
	expect(knownOf(refs)).toEqual([{ ref: 'xi1', due: '2026-10-14T18:00', difficulty: 4 }]);
});

test('an entry that adds to an existing item shows it read-only, and saving writes only its subtasks, under it', () => {
	const refs = mineRefs([existingMidterm]);
	const adds: ImportResult = {
		errors: [],
		warnings: [],
		projects: [
			{
				code: 'whatever',
				name: 'x',
				items: [
					item({
						title: '',
						kind: 'assignment',
						existing: 'xi1',
						due: '2026-10-14T18:00',
						subtasks: [{ title: 'Lecture 9', due: '2026-10-14T18:00', est_minutes: 90, difficulty: 4, ref: 'l9', after: [] }, { title: 'Problems', due: '2026-10-12T23:59', est_minutes: 60, difficulty: 2, ref: null, after: ['l9'] }]
					}),
					item({ title: 'Report', after: ['xi1'] })
				]
			}
		]
	};
	const rows = toReviewRows(adds, [math], [existingMidterm], refs, kindOf);
	expect(rows[0]).toMatchObject({ code: 'MATH 221', existingItemId: 'i1', title: 'Midterm 1', kind: 'exam', date: '2026-10-14', time: '18:00', include: true });
	expect(rows[0].subtasks.map((s) => s.title)).toEqual(['Lecture 9', 'Problems']);
	const { items, waits } = toSave(rows, () => 'm', () => null, new Map([['xi1', 'i1']]));
	expect(items.map((i) => i.title)).toEqual(['Lecture 9', 'Problems', 'Report']); // the existing item itself is not saved again
	expect(items.slice(0, 2).every((i) => i.parent_id === 'i1' && i.kind === 'exam')).toBe(true);
	const [l9, problems, report] = items;
	// subtask waits, and a new item waiting for one of the student's own
	expect(waits).toEqual([[problems.id, l9.id], [report.id, 'i1']]);
});

test('waits can be added by hand, but not when they would make a loop', () => {
	const rows = toReviewRows(v2, [], []);
	const [mid, lab, report] = rows;
	// mid already waits for lab, so lab waiting for mid would be a loop, and so would lab waiting for report (which waits for mid)
	expect(addWait(rows, lab, mid)).toBe('loop');
	expect(addWait(rows, lab, report)).toBe('loop');
	expect(lab.after).toEqual([]);
	// a subtask with no ref gets one the first time something waits for it
	const practice = mid.subtasks[1];
	expect(practice.ref).toBeNull();
	expect(addWait(rows, report, practice)).toBe('ok');
	expect(practice.ref).toBeTruthy();
	expect(report.after).toEqual(['mid', practice.ref]);
	// the student's own items are named by their refs; the same wait twice is one wait
	expect(addWait(rows, lab, 'xabc123')).toBe('ok');
	addWait(rows, lab, 'xabc123');
	expect(lab.after).toEqual(['xabc123']);
});

test('subtasks can be added and moved, and the first keeps the row’s hours', () => {
	const lab = toReviewRows(v2, [], [])[1];
	addSub(lab);
	expect(rowMinutes(lab)).toBe(180);
	addSub(lab);
	lab.subtasks[0].title = 'a';
	lab.subtasks[1].title = 'b';
	moveSub(lab, 1, -1);
	expect(lab.subtasks.map((s) => s.title)).toEqual(['b', 'a']);
	moveSub(lab, 0, -1); // already first: nothing happens
	expect(lab.subtasks.map((s) => s.title)).toEqual(['b', 'a']);
});

test('a new row is an empty item in the project, and is saved with the rest', () => {
	const row = newRow({ code: 'MATH 221', name: 'Linear Algebra', id: 'm' }, '2026-12-08');
	row.title = 'Quiz 3';
	const { items } = toSave([row], () => 'm', () => null);
	expect(items[0]).toMatchObject({ title: 'Quiz 3', project_id: 'm', est_minutes: 120, difficulty: 3 });
});

// Every code engine/src/import.rs can raise. A new one must get a sentence in both languages.
const ISSUE_CODES = [
	'no_json', 'bad_json', 'bad_version', 'no_projects', 'project_no_code', 'item_no_title', 'bad_kind', 'bad_due',
	'bad_difficulty', 'bad_hours', 'hours_required', 'sub_no_title', 'sub_bad_due', 'sub_bad_hours', 'sub_bad_difficulty',
	'ref_twice', 'after_missing', 'after_self', 'after_same_item', 'loop', 'subtasks_cut', 'sub_after_parent',
	'existing_unknown', 'existing_empty', 'existing_after'
];
const messageFiles = import.meta.glob('/messages/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

test('every issue code has a sentence in English and in French', () => {
	for (const lang of ['en', 'fr']) {
		const messages = JSON.parse(messageFiles[`/messages/${lang}.json`]) as Record<string, string>;
		for (const code of ISSUE_CODES) expect(messages[`imp_issue_${code}`], `${lang}: imp_issue_${code}`).toBeTruthy();
	}
});
