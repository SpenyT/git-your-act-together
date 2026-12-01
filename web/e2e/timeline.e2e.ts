import { test, expect, addFirstItem } from './fixtures.js';

const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });

test('the timeline draws waits as curves, opens a day from a node, and moves work to a later day', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 6h #exams');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 1h in "Midterm 2" after "Warm-up"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('merge: Warm-up into Lecture 7');

	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await expect(page.getByRole('heading', { name: 'Timeline', level: 1 })).toBeVisible();

	// rows: the exam as a summary with its subtask indented below, tagged with its branch
	await expect(page.locator('.label', { hasText: 'Midterm 2' }).getByText('#exams')).toBeVisible();
	await expect(page.locator('.label.sub', { hasText: 'Lecture 7' })).toBeVisible();
	// the wait is drawn as a curve between the two routes
	await expect(page.locator('.edges path')).toHaveCount(1);

	// a node opens its day: what's planned, and how full it is
	const warm = page.locator('[data-line]').filter({ has: page.locator('button.st') }).first();
	const node = warm.locator('button.st').first();
	await node.click();
	const pop = page.locator('.daypop');
	await expect(pop).toBeVisible();
	await expect(pop).toContainText('planned');
	await expect(pop).toContainText('Warm-up');
	await page.keyboard.press('Escape');
	await expect(pop).toBeHidden();

	// dragging a node two days later pins the work there (and says so in the log)
	const pinned = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	const box = (await node.boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 50, y, { steps: 6 });
	await page.mouse.move(x + 90, y, { steps: 6 });
	await page.mouse.up();
	expect((await pinned).ok()).toBe(true);

	await page.getByRole('link', { name: 'Today' }).first().click();
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('move: Warm-up to');
});

test('a refused move says so as a warning, not as a confirmation', async ({ signedIn: page }) => {
	// due tomorrow: its last node is on the due day, so it cannot be moved a day later
	await line(page).fill('"Quick" 1h tomorrow MATH101');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Quick');

	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.locator('button.st').last().click();
	await page.getByRole('button', { name: /Move Quick a day later/ }).click();

	// an alert, not the green "done" status the successful actions use
	const warning = page.getByRole('alert').filter({ hasText: 'after the deadline' });
	await expect(warning).toBeVisible();
	await expect(page.getByRole('status').filter({ hasText: 'after the deadline' })).toHaveCount(0);
});

// A course with several lines to fold and unfold.
async function courseWithLines(page: import('@playwright/test').Page) {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 6h');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 1h in "Midterm 2"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lecture 7');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await expect(page.locator('.label.sub', { hasText: 'Lecture 7' })).toBeVisible();
}

test('folding a course slides its rows shut instead of snapping, and opening slides them back', async ({ signedIn: page }) => {
	await courseWithLines(page);
	await page.waitForTimeout(1800); // the entrance motion is over
	const grid = page.locator('.tl');
	const sample = () =>
		grid.evaluate(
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
	for (const [button, shrinks] of [['Collapse TEST 101', true], ['Expand TEST 101', false]] as const) {
		const heights = sample();
		await page.getByRole('button', { name: button }).click();
		const h = await heights;
		expect(new Set(h).size, `${button}: it passed through in-between heights`).toBeGreaterThan(3);
		expect(shrinks ? h[h.length - 1] < h[0] : h[h.length - 1] > h[0]).toBe(true);
	}
});

// On a narrow screen the course's name, "today" pill and "+N more" used to be painted over each other.
test('the course header never paints one part over another on a narrow screen', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 260, height: 700 });
	await courseWithLines(page);
	await page.getByRole('button', { name: 'Collapse TEST 101' }).click(); // hides some lines: "+N more"
	const head = page.locator('.course-toggle');
	await expect(head.locator('.more')).toBeVisible();
	const box = async (sel: string) => (await head.locator(sel).first().boundingBox())!;
	const [tag, today, more] = [await box('.tag'), await box('.today'), await box('.more')];
	expect(tag.x + tag.width).toBeLessThanOrEqual(today.x + 0.5);
	expect(today.x + today.width).toBeLessThanOrEqual(more.x + 0.5);
	// and the code itself is whole: the name is what gave way
	await expect(head.locator('.tag .code')).toHaveText('TEST 101');
	const code = (await head.locator('.tag .code').boundingBox())!;
	expect(code.width).toBeGreaterThan(40);
	expect(code.x + code.width).toBeLessThanOrEqual(today.x + 0.5); // the text itself ends before the pill starts
});
