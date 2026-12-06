import { test, expect, dayFromToday, addFirstItem } from './fixtures.js';

// A v2 reply: an exam split into subtasks that waits for a lab, in a branch, and a report in
// another project that waits for the exam.
const reply = JSON.stringify({
	version: 2,
	projects: [
		{
			code: 'MATH 221',
			name: 'Linear Algebra',
			items: [
				{
					ref: 'mid',
					kind: 'exam',
					title: 'Midterm 1',
					due: `${dayFromToday(30)}T18:00`,
					difficulty: 4,
					branch: 'exams',
					after: ['lab'],
					subtasks: [
						{ ref: 'l1', title: 'Lecture 1', est_hours: 1.5 },
						{ title: 'Practice set', est_hours: 3, due: dayFromToday(26), after: ['l1'] }
					]
				},
				{ ref: 'lab', kind: 'assignment', title: 'Lab 2', due: dayFromToday(20), est_hours: 3, difficulty: 2 }
			]
		},
		{ code: 'PHYS 201', name: 'Mechanics', items: [{ kind: 'project', title: 'Report', due: dayFromToday(45), est_hours: 6, difficulty: 3, after: 'mid' }] }
	]
});

test('a v2 syllabus reply imports subtasks, waits and sub-projects as one reviewed batch', async ({ signedIn: page }) => {
	await page.goto('/import');
	await expect(page.getByText('"version": 2')).toBeVisible(); // the prompt asks for the new shape
	await page.locator('textarea.reply').fill(reply);

	// the review shows the subtasks nested, the exam's hours added up, and the waits
	await expect(page.getByLabel('Subtask name')).toHaveCount(2);
	await expect(page.getByLabel('Added up from the subtasks')).toHaveValue('4.5');
	await expect(page.getByText('after Lab 2')).toBeVisible();
	await expect(page.getByText('after Midterm 1')).toBeVisible();
	await expect(page.getByText('after Lecture 1')).toBeVisible();
	await expect(page.getByText('in exams', { exact: true })).toBeVisible(); // the reply's branch is a sub-project

	// editing a subtask's hours changes the total
	await page.getByLabel('Subtask hours').first().fill('2');
	await expect(page.getByLabel('Added up from the subtasks')).toHaveValue('5');

	await page.locator('form.review button.btn-primary').click();
	await expect(page.getByRole('status').getByText(/3 items|Added 3/)).toBeVisible();

	// everything arrived, and survives a reload: one commit for the items, one for the waits
	await page.goto('/');
	const log = page.getByRole('complementary', { name: 'git log' });
	await expect(log).toContainText('add: 5 items');
	await expect(log).toContainText('merge: 3 dependencies');
	await page.reload();
	await expect(log).toContainText('merge: 3 dependencies');
});

// The importer's problems used to be English sentences written in Rust. They are codes now, and the
// page says them in the student's language.
test('problems with a syllabus reply are explained in the app language', async ({ signedIn: page }) => {
	const bad = JSON.stringify({
		version: 2,
		projects: [{ code: 'MATH 221', name: 'Linear Algebra', items: [{ kind: 'quiz', title: 'Midterm 1', due: dayFromToday(10), est_hours: 2, difficulty: 3 }] }]
	});
	await page.goto('/import');
	await page.locator('textarea.reply').fill(bad);
	await expect(page.locator('.bad')).toContainText('MATH 221, item 1 (Midterm 1): kind must be exam, assignment, reading, deliverable or other, not “quiz”.');

	// the same problem in French
	await page.evaluate(() => localStorage.setItem('PARAGLIDE_LOCALE', 'fr'));
	await page.reload();
	await page.locator('textarea.reply').fill(bad);
	await expect(page.locator('.bad')).toContainText('MATH 221, élément 1 (Midterm 1)');
	await expect(page.locator('.bad')).toContainText('le type doit être exam, assignment, reading, deliverable ou other');
	await expect(page.locator('.bad')).not.toContainText('kind must be');
});

test('choosing what you are importing changes the prompt, and its parts can still be switched', async ({ signedIn: page }) => {
	await page.goto('/import');
	const prompt = page.locator('pre.prompt');
	await expect(page.getByRole('radio', { name: /Whole syllabus/ })).toBeChecked();
	await expect(prompt).toContainText('Syllabus:');
	await expect(prompt).toContainText('"branch"');

	// a problem set asks for subtasks by question, with no waits or branches until they are switched on
	await page.getByText('Problem set', { exact: true }).click();
	await expect(page.getByRole('radio', { name: /Problem set/ })).toBeChecked();
	await expect(prompt).toContainText('a subtask for each question');
	await expect(prompt).not.toContainText('"after"');
	await expect(page.getByRole('checkbox', { name: 'Waits (after)' })).not.toBeChecked();
	await page.getByRole('checkbox', { name: 'Waits (after)' }).check();
	await expect(prompt).toContainText('"after"');
	await page.getByRole('checkbox', { name: 'Subtasks' }).uncheck();
	await expect(prompt).not.toContainText('"subtasks"');

	// exam prep names the exam in the prompt
	await page.getByText('Exam prep', { exact: true }).click();
	await expect(page.getByRole('checkbox', { name: 'Subtasks' })).toBeChecked(); // choosing again resets the parts
	await page.getByLabel('Project code').fill('MATH 221');
	await page.getByLabel('Exam title').fill('Midterm 2');
	await page.getByLabel('Exam date').fill('2026-12-10');
	await expect(prompt).toContainText('prepare for an exam: "Midterm 2" in MATH 221 on 2026-12-10');
	await expect(prompt).toContainText('Material:');

	// a reply still lands in the same review, whatever was asked for
	await page.locator('textarea.reply').fill(reply);
	await expect(page.getByLabel('Subtask name')).toHaveCount(2);
});

test('the prompt lists what you already have, and a reply can add subtasks to one of your items', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up'); // makes the project TEST 101 and one open item
	await page.goto('/import');
	const prompt = page.locator('pre.prompt');
	await expect(prompt).toContainText('My projects (reuse these codes exactly):');
	await expect(prompt).toContainText('- TEST 101 ·');
	const ref = /- (x[0-9a-f]{6}) · TEST 101 · assignment · \d{4}-\d{2}-\d{2} · Warm-up/.exec((await prompt.textContent()) ?? '')?.[1];
	expect(ref, 'the open item is listed with a ref').toBeTruthy();

	// switching the part off takes the lists out
	await page.getByRole('checkbox', { name: 'My projects and items' }).uncheck();
	await expect(prompt).not.toContainText('My open items');
	await page.getByRole('checkbox', { name: 'My projects and items' }).check();

	const reply = JSON.stringify({
		version: 2,
		projects: [
			{
				code: 'TEST 101',
				name: 'Test',
				items: [
					{ existing: ref, subtasks: [{ title: 'Read chapter 1', est_hours: 1 }, { title: 'Read chapter 2', est_hours: 1 }] },
					{ kind: 'assignment', title: 'Follow-up', due: dayFromToday(20), est_hours: 2, after: ref }
				]
			}
		]
	});
	await page.locator('textarea.reply').fill(reply);
	await expect(page.getByText('Adds subtasks to')).toBeVisible();
	await expect(page.locator('form.review').getByText('Warm-up', { exact: true })).toBeVisible();
	await expect(page.getByText('after Warm-up')).toBeVisible();
	await page.locator('form.review button.btn-primary').click();
	await expect(page.getByRole('status').getByText(/Added/)).toBeVisible();

	// the subtasks and the follow-up arrived (the existing item was not added again), with the wait
	await page.goto('/');
	const log = page.getByRole('complementary', { name: 'git log' });
	await expect(log).toContainText('add: 3 items');
	await expect(log).toContainText(/merge: 1 dependenc/);
});

test('the review can be edited: all or none, another project, subtasks, waits (not loops), rows', async ({ signedIn: page }) => {
	await page.goto('/import');
	await page.locator('textarea.reply').fill(reply);
	const row = (title: string) => page.locator('form.review .r').filter({ has: page.getByRole('checkbox', { name: `Include ${title}` }) });

	// all / none for a project
	await page.getByRole('button', { name: 'Untick every item of PHYS 201' }).click();
	await expect(page.getByRole('checkbox', { name: 'Include Report' })).not.toBeChecked();
	await page.getByRole('button', { name: 'Tick every item of PHYS 201', exact: true }).click();
	await expect(page.getByRole('checkbox', { name: 'Include Report' })).toBeChecked();

	// a row moves to another project, and the groups follow
	await row('Report').getByRole('button', { name: 'Project' }).click();
	await page.getByRole('option', { name: /MATH 221/ }).click();
	await expect(page.locator('.gh').filter({ hasText: 'PHYS 201' })).toHaveCount(0);

	// a wait that would make a loop is refused: Report waits for the midterm, which waits for Lab 2
	await row('Lab 2').getByRole('button', { name: 'Waits for…' }).click();
	await page.getByRole('option', { name: /Report/ }).click();
	await expect(page.getByRole('alert')).toContainText('That would make a loop');
	await expect(row('Lab 2').getByText(/after Report/)).toHaveCount(0);
	// one that does not is added, and can be removed again
	await row('Report').getByRole('button', { name: 'Waits for…' }).click();
	await page.getByRole('option', { name: /Lab 2/ }).click();
	await expect(row('Report').getByText('after Lab 2')).toBeVisible();
	await row('Report').getByRole('button', { name: 'Stop waiting for Lab 2' }).click();
	await expect(row('Report').getByText('after Lab 2')).toHaveCount(0);

	// subtasks: add one to Lab 2 (it keeps the hours as the first), and move it
	await row('Lab 2').getByRole('button', { name: 'Add subtask' }).click();
	await row('Lab 2').getByLabel('Subtask name').fill('Extra');
	await expect(row('Lab 2').getByLabel('Added up from the subtasks')).toHaveValue('3');

	// a row is removed with an undo, and an item can be added to a project
	await row('Report').getByRole('button', { name: 'Remove Report' }).click();
	await expect(page.getByRole('checkbox', { name: 'Include Report' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('checkbox', { name: 'Include Report' })).toBeVisible();
	await page.getByRole('button', { name: 'Add item' }).first().click();
	await page.locator('form.review').getByLabel('Title', { exact: true }).last().fill('Quiz 3');

	await page.locator('form.review button.btn-primary').click();
	await expect(page.getByRole('status').getByText(/Added/)).toBeVisible();
	await page.goto('/');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: 7 items');
});

test('by hand: no AI, add a project and items, make one wait for the other, and save', async ({ signedIn: page }) => {
	await page.goto('/import');
	await page.getByText('By hand', { exact: true }).click();
	await expect(page.getByRole('radio', { name: /By hand/ })).toBeChecked();
	await expect(page.locator('pre.prompt')).toBeHidden(); // the prompt and the reply box are not needed
	await expect(page.locator('textarea.reply')).toBeHidden();

	await page.getByLabel('New project code').fill('ART 100');
	await page.getByLabel('Project name (optional)').fill('Drawing');
	await page.getByRole('button', { name: 'Add project' }).click();
	const review = page.locator('form.review');
	await expect(review.locator('.gh').getByText('Drawing')).toBeVisible();
	await review.getByLabel('Title', { exact: true }).first().fill('Still life');
	await review.getByRole('button', { name: 'Add item' }).click();
	await review.getByLabel('Title', { exact: true }).last().fill('Portrait');

	// the portrait waits for the still life
	const portrait = review.locator('.r').filter({ has: page.getByRole('checkbox', { name: 'Include Portrait' }) });
	await portrait.getByRole('button', { name: 'Waits for…' }).click();
	await page.getByRole('option', { name: /Still life/ }).click();
	await expect(portrait.getByText('after Still life')).toBeVisible();

	await review.locator('button.btn-primary').click();
	await expect(page.getByRole('status').getByText(/Added/)).toBeVisible();
	await page.goto('/');
	const log = page.getByRole('complementary', { name: 'git log' });
	await expect(log).toContainText('add: 2 items');
	await expect(log).toContainText(/merge: 1 dependenc/);
});

// Height of a block over the next 700ms, one sample per frame.
const heightsOf = (block: import('@playwright/test').Locator) =>
	block.evaluate(
		(el) =>
			new Promise<number[]>((done) => {
				const out: number[] = [];
				const t0 = performance.now();
				const tick = () => {
					out.push(Math.round(el.getBoundingClientRect().height));
					if (performance.now() - t0 < 700) requestAnimationFrame(tick);
					else done(out);
				};
				tick();
			})
	);

test('the import cards grow and shrink smoothly: the scenario card, and the review as rows are added', async ({ signedIn: page }) => {
	await page.goto('/import');
	await expect(page.getByText('Whole syllabus', { exact: true })).toBeVisible();
	await page.waitForTimeout(1800); // the entrance motion is over

	// choosing exam prep opens the project, title and date fields in the scenario card
	const scenario = page.locator('section.scn');
	let heights = heightsOf(scenario);
	await page.getByText('Exam prep', { exact: true }).click();
	let h = await heights;
	expect(new Set(h).size).toBeGreaterThan(3);
	expect(h[h.length - 1]).toBeGreaterThan(h[0]);

	// by hand: the review card grows as an item is added
	await page.getByText('By hand', { exact: true }).click();
	await page.getByLabel('New project code').fill('ART 100');
	await page.getByRole('button', { name: 'Add project' }).click();
	await expect(page.locator('form.review .r')).toHaveCount(1);
	await page.waitForTimeout(700);
	heights = heightsOf(page.locator('form.review'));
	await page.locator('form.review').getByRole('button', { name: 'Add item' }).click();
	h = await heights;
	expect(new Set(h).size).toBeGreaterThan(3);
	expect(h[h.length - 1]).toBeGreaterThan(h[0]);
});
