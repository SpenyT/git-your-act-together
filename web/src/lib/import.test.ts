import { expect, test } from 'vitest';
import type { ImportResult } from './engine/index.js';
import type { Row } from './supabase.js';
import { importPrompt, newCourses, toReviewRows } from './import.js';

const math: Row<'courses'> = { id: 'm', user_id: 'u', code: 'MATH 221', name: 'Linear Algebra', color: '#6e8bff', archived: false, created_at: '' };
const existingMidterm: Row<'items'> = {
	id: 'i1',
	user_id: 'u',
	course_id: 'm',
	kind: 'exam',
	title: 'Midterm 1',
	due_at: new Date(2026, 9, 14, 18, 0).toISOString(),
	est_minutes: 600,
	difficulty: 4,
	notes: null,
	done_at: null,
	created_at: ''
};
const result: ImportResult = {
	errors: [],
	courses: [
		{
			code: 'math 221', // different case: still the same course
			name: 'Lin Alg',
			items: [
				{ kind: 'exam', title: 'midterm 1 ', due: '2026-10-14T18:00', est_minutes: 600, difficulty: 4, notes: null },
				{ kind: 'assignment', title: 'PS 3', due: '2026-10-20T23:59', est_minutes: 100, difficulty: 2, notes: 'Ch 3' }
			]
		},
		{ code: 'ENGL 110', name: 'Literature', items: [{ kind: 'reading', title: 'Ch 1', due: '2026-10-01T23:59', est_minutes: 20, difficulty: 1, notes: null }] }
	]
};

test('rows reuse existing courses by code and untick items already in the plan', () => {
	const rows = toReviewRows(result, [math], [existingMidterm]);
	expect(rows.map((r) => [r.code, r.existingCourseId, r.duplicate, r.include])).toEqual([
		['MATH 221', 'm', true, false],
		['MATH 221', 'm', false, true],
		['ENGL 110', null, false, true]
	]);
	expect(rows[1]).toMatchObject({ date: '2026-10-20', time: '23:59', hours: 1.5, notes: 'Ch 3' }); // 100 min → nearest half hour
	expect(rows[2].hours).toBe(0.5); // never rounds down to zero
});

test('new courses: only for ticked rows, once per code', () => {
	const rows = toReviewRows(result, [math], [existingMidterm]);
	expect(newCourses(rows)).toEqual([{ code: 'ENGL 110', name: 'Literature' }]);
	expect(newCourses(rows.map((r) => ({ ...r, include: r.code !== 'ENGL 110' && r.include })))).toEqual([]);
});

test('the prompt names today so the AI picks the right year', () => {
	expect(importPrompt('2026-11-29')).toContain('Today is 2026-11-29');
});
