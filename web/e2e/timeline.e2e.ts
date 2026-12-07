import { test, expect, addFirstItem } from './fixtures.js';

const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });

test('the timeline draws waits as a hatched bar, opens a day from a node, and moves work to a later day', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 6h @test101/exams');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 1h in "Midterm 2" after "Warm-up"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('merge: Warm-up into Lecture 7');

	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await expect(page.getByRole('heading', { name: 'Timeline', level: 1 })).toBeVisible();

	// rows: the exam as a summary with its subtask indented below; a sub-project is not repeated as a tag on the row
	await expect(page.locator('.label', { hasText: 'Midterm 2' })).toBeVisible();
	await expect(page.locator('.label', { hasText: 'Midterm 2' }).getByText('exams', { exact: true })).toHaveCount(0);
	await expect(page.locator('.label.sub', { hasText: 'Lecture 7' })).toBeVisible();
	// no curves between routes: the wait is a hatched bar on the waiting route itself (grey, then in its own colour)
	await expect(page.locator('.edges')).toHaveCount(0);
	await expect(page.locator('.track.waiting .wait')).toHaveCount(2);

	// a day number opens its day: what's planned, grouped by project, and how full it is; a node opens the tasks it stands for
	const warm = page.locator('[data-line]').filter({ has: page.locator('button.st') }).first();
	const node = warm.locator('button.st').first();
	await page.locator('.scale button.day').first().click();
	const day = page.locator('.daypop:not(.nodepop):not(.barpop)');
	await expect(day).toBeVisible();
	await expect(day).toContainText('planned');
	await expect(day.locator('.grp').first()).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(day).toBeHidden();
	await node.click();
	const pop = page.locator('.nodepop');
	await expect(pop).toBeVisible();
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

// A project with several lines to fold and unfold.
async function projectWithLines(page: import('@playwright/test').Page) {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 6h');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 1h in "Midterm 2"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lecture 7');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await expect(page.locator('.label.sub', { hasText: 'Lecture 7' })).toBeVisible();
}

test('folding a project slides its rows shut instead of snapping, and opening slides them back', async ({ signedIn: page }) => {
	await projectWithLines(page);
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

// On a narrow screen the project's name, "today" pill and "+N more" used to be painted over each other.
test('the project header never paints one part over another on a narrow screen', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 260, height: 700 });
	await projectWithLines(page);
	await page.getByRole('button', { name: 'Collapse TEST 101' }).click(); // hides some lines: "+N more"
	const head = page.locator('.project-toggle');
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

type Page = import('@playwright/test').Page;
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
/** The day offsets an item has work on, left to right. */
const nodes = (page: Page, title: string) =>
	page.getByRole('group', { name: new RegExp(`^${title}`) }).locator('button.st').evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.i)));
const node = (page: Page, title: string, i: number) => page.getByRole('group', { name: new RegExp(`^${title}`) }).locator(`button.st[data-i="${i}"]`);

test('arrow keys move a focused node a day, never before today, and Ctrl+Z puts it back', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Report" 4h dec 24');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Report');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800); // the entrance motion is over

	const start = await nodes(page, 'Report');
	expect(start.length).toBeGreaterThan(1);
	const first = start[0];
	await node(page, 'Report', first).focus();
	await page.keyboard.press('ArrowRight');
	// the keyboard stays on the node as it moves
	const there = page.getByRole('group', { name: /^Report/ }).locator('button.st:focus');
	await expect(there).toHaveAttribute('data-i', String(first + 1));
	await expect(page.getByRole('status')).toContainText('Moved Report');
	await page.keyboard.press('ArrowLeft');
	await expect(there).toHaveAttribute('data-i', String(first));

	// not before today
	if (first === 0) {
		await page.keyboard.press('ArrowLeft');
		await expect(page.getByRole('alert')).toContainText('before today');
	}

	// Ctrl+Z puts the last move back, Ctrl+Y does it again
	await page.keyboard.press('ArrowRight');
	await expect(there).toHaveAttribute('data-i', String(first + 1));
	await blur(page);
	await page.keyboard.press('Control+z');
	await expect(page.getByRole('status')).toContainText('Undone');
	await expect.poll(async () => (await nodes(page, 'Report')).includes(first)).toBe(true);
	await page.keyboard.press('Control+y');
	await expect(page.getByRole('status')).toContainText('Redone');
	await expect.poll(async () => (await nodes(page, 'Report')).includes(first + 1)).toBe(true);
});

test("moving one item's work leaves the other items where they were", async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Alpha" 4h dec 20');
	await line(page).press('Enter');
	await line(page).fill('"Beta" 2h dec 18');
	await line(page).press('Enter');
	await line(page).fill('"Gamma" 3h dec 24');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Gamma');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const others = async () => ({ beta: await nodes(page, 'Beta'), gamma: await nodes(page, 'Gamma'), warm: await nodes(page, 'Warm-up') });
	const before = await others();
	const alpha = await nodes(page, 'Alpha');
	await node(page, 'Alpha', alpha[alpha.length - 1]).focus();
	await page.keyboard.press('ArrowLeft');
	await expect(page.getByRole('status')).toContainText('Moved Alpha');
	expect(await nodes(page, 'Alpha')).not.toEqual(alpha);
	expect(await others()).toEqual(before);
});

test('dragging a parent moves its subtasks together', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 6h dec 20');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 2h in "Midterm 2"');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 8" 2h in "Midterm 2"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lecture 8');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const parent = await nodes(page, 'Midterm 2:');
	const at = parent[parent.length - 1]; // the last day of work, with room before it
	const day = parseFloat(await page.locator('.tl').evaluate((el) => getComputedStyle(el).getPropertyValue('--day'))) || 42;
	const pins = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	await node(page, 'Midterm 2:', at).scrollIntoViewIfNeeded(); // far along the chart, off screen
	const box = (await node(page, 'Midterm 2:', at).boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x - day / 2, y, { steps: 5 });
	await page.mouse.move(x - day, y, { steps: 5 });
	await page.mouse.up();
	expect((await pins).ok()).toBe(true);
	await expect(page.getByRole('status')).toContainText('Moved Midterm 2');
	// the parent's work on that day is now a day earlier, and so is every subtask's that was on it
	await expect.poll(async () => (await nodes(page, 'Midterm 2:')).includes(at - 1)).toBe(true);
});

/** Drag a node `days` days (a negative number is earlier), in steps, and let go. */
async function dragNode(page: Page, title: string, i: number, days: number) {
	const day = parseFloat(await page.locator('.tl').evaluate((el) => getComputedStyle(el).getPropertyValue('--day'))) || 42;
	await node(page, title, i).scrollIntoViewIfNeeded();
	const box = (await node(page, title, i).boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + (days * day) / 2, y, { steps: 6 });
	await page.mouse.move(x + days * day, y, { steps: 6 });
	return { x, y, day, release: () => page.mouse.up() };
}

test('pulling the first node inward folds the sessions it passes onto its new day', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Report" 6h dec 24');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Report');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const start = await nodes(page, 'Report');
	expect(start.length).toBeGreaterThan(2);
	const pins = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	const d = await dragNode(page, 'Report', start[0], start[2] - start[0]);
	// while it is held there, the nodes it passed have flowed into it: nothing is drawn behind it
	await expect.poll(() => page.locator('svg.lava g').first().locator('circle').count()).toBe(start.length - 2);
	await d.release();
	expect((await pins).ok()).toBe(true);
	// the first node and the one it passed now sit on the third node's day: the route starts there
	await expect.poll(async () => (await nodes(page, 'Report'))[0]).toBe(start[2]);
	expect((await nodes(page, 'Report')).length).toBe(start.length - 2);
});

test('a waiting route cannot be dragged before what it waits on ends: it stretches like an elastic and springs back', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h dec 18');
	await line(page).press('Enter');
	await line(page).fill('"Lab 6" 1h dec 22 after "Lab 5"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lab 6');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const lab5 = await nodes(page, 'Lab 5');
	const lab6 = await nodes(page, 'Lab 6');
	const first = Math.max(...lab5) + 1; // the first day Lab 6 may use
	expect(lab6[0]).toBeGreaterThanOrEqual(first);
	const before = (await node(page, 'Lab 6', lab6[0]).boundingBox())!;
	const d = await dragNode(page, 'Lab 6', lab6[0], -(lab6[0] + 3)); // far before what it waits on
	const mid = (await node(page, 'Lab 6', lab6[0]).boundingBox())!;
	// it followed the pointer less and less: it never got further than 0.9 of a day past the first allowed day
	const limitX = before.x - (lab6[0] - first) * d.day;
	expect(mid.x).toBeGreaterThanOrEqual(limitX - 0.9 * d.day - 1);
	expect(mid.x).toBeLessThan(limitX + 1); // and it did go past the limit, stretching
	await expect(page.locator('.heldby')).toContainText('after Lab 5'); // and says what holds it
	await d.release();
	await expect(page.locator('.heldby')).toHaveCount(0);
	// nothing invalid is saved: it dropped on the first allowed day or stayed
	await expect.poll(async () => Math.min(...(await nodes(page, 'Lab 6')))).toBeGreaterThanOrEqual(first);
});

test('pushing a requirement later offers to replan the work pinned inside it, and Replan moves that work after it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h dec 18');
	await line(page).press('Enter');
	await line(page).fill('"Lab 6" 1h dec 22 after "Lab 5"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lab 6');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	// Lab 6 pinned two days later than it needs to be
	const lab6 = (await nodes(page, 'Lab 6'))[0];
	const pin6 = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	await (await dragNode(page, 'Lab 6', lab6, 2)).release();
	await pin6;
	await expect.poll(async () => (await nodes(page, 'Lab 6'))[0]).toBe(lab6 + 2);

	// Lab 5 pushed onto that same day: Lab 6's pinned work now sits inside what it waits on
	const lab5 = (await nodes(page, 'Lab 5'))[0];
	const pin5 = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	await (await dragNode(page, 'Lab 5', lab5, lab6 + 2 - lab5)).release();
	await pin5;
	const sheet = page.getByRole('group', { name: /Lab 5 now ends later/ });
	await expect(sheet).toBeVisible();
	// Lab 6's work now sits inside what it waits on: that part fades, and a red tick marks where Lab 5 ends
	await expect(page.getByRole('group', { name: /^Lab 6/ }).locator('.tick')).toHaveCount(1);
	await sheet.getByRole('button', { name: 'Replan' }).click();
	await expect(sheet).toBeHidden();
	await expect.poll(async () => (await nodes(page, 'Lab 6'))[0]).toBe(lab6 + 3);
});

test('the expected date is a dot that can be pulled later, never before the last task, and Ctrl+Z puts it back', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h dec 18');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lab 5');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const row = page.getByRole('group', { name: /^Lab 5/ });
	const dot = row.locator('.term');
	const label = row.locator('.tlabel');
	const was = await label.innerText();
	const day = parseFloat(await page.locator('.tl').evaluate((el) => getComputedStyle(el).getPropertyValue('--day'))) || 42;
	const pull = async (days: number) => {
		const b = (await dot.boundingBox())!;
		const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + (days * day) / 2, y, { steps: 5 });
		await page.mouse.move(x + days * day, y, { steps: 5 });
		await page.mouse.up();
	};
	await pull(2);
	await expect(label).not.toHaveText(was);
	const later = await label.innerText();
	// far before the last task: it stretches, then settles on the last task's day, never before it
	await pull(-60);
	await expect.poll(async () => {
		const last = (await nodes(page, 'Lab 5')).at(-1)!;
		const [d, n] = [(await dot.boundingBox())!, (await node(page, 'Lab 5', last).boundingBox())!];
		return d.x + d.width / 2 >= n.x + n.width / 2 - 1;
	}).toBe(true);
	await page.keyboard.press('Control+z');
	await expect(label).toHaveText(later);
});

test('a task pulled out of a node moves alone, as wax that divides and merges, and the nodes come back once', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 6h dec 20');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 2h in "Midterm 2"');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 8" 2h in "Midterm 2"');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lecture 8');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const parent = await nodes(page, 'Midterm 2:');
	const at = parent[parent.length - 1];
	const day = parseFloat(await page.locator('.tl').evaluate((el) => getComputedStyle(el).getPropertyValue('--day'))) || 42;
	await node(page, 'Midterm 2:', at).scrollIntoViewIfNeeded();
	const nbox = (await node(page, 'Midterm 2:', at).boundingBox())!;
	await node(page, 'Midterm 2:', at).click();
	const pop = page.locator('.nodepop');
	await expect(pop).toBeVisible();
	const row = pop.locator('li.peel').first();
	const rbox = (await row.boundingBox())!;
	const pins = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	await page.mouse.move(rbox.x + 30, rbox.y + rbox.height / 2);
	await page.mouse.down();
	await page.mouse.move(nbox.x + nbox.width / 2 - day / 2, nbox.y + nbox.height / 2, { steps: 8 });
	await expect(page.locator('svg.lava')).toHaveCount(1); // the wax is drawn, and the real nodes step aside
	await expect(page.locator('.track.lava button.st').first()).toBeHidden();
	await page.mouse.move(nbox.x + nbox.width / 2 - day, nbox.y + nbox.height / 2, { steps: 8 });
	await page.mouse.up();
	expect((await pins).ok()).toBe(true);
	await expect(page.getByRole('status')).toContainText('Moved');
	await expect(page.locator('svg.lava')).toHaveCount(0); // it ends, and the nodes are back
	await expect(page.locator('.track.lava')).toHaveCount(0);
});

/** The point on a route's bar between its first two nodes: on the bar, not on a node. */
async function onBar(page: Page, title: string, days: number[]) {
	// both nodes in view: with only the first, some dates leave it at the chart's edge and the point past it, off the chart
	await node(page, title, days[1]).scrollIntoViewIfNeeded();
	const a = (await node(page, title, days[0]).boundingBox())!;
	const b = (await node(page, title, days[1]).boundingBox())!;
	return { x: (a.x + a.width + b.x) / 2, y: a.y + a.height / 2 };
}

test('dragging the bar moves all of its work the same number of days, as one undo step', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Report" 6h dec 31');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Report');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	// the plan spreads the work up to its deadline: squeeze it first, so there is room to move the whole bar a day earlier
	const first = await nodes(page, 'Report');
	expect(first.length).toBeGreaterThan(2);
	const squeezed = await dragNode(page, 'Report', first[0], first[2] - first[0]);
	await squeezed.release();
	await expect.poll(async () => (await nodes(page, 'Report'))[0]).toBe(first[2]);
	await page.waitForTimeout(1200);
	const start = await nodes(page, 'Report');
	expect(start.length).toBeGreaterThan(1);
	const day = squeezed.day;
	await node(page, 'Report', start[0]).scrollIntoViewIfNeeded();
	const at = await onBar(page, 'Report', start);
	const pins = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	await page.mouse.move(at.x, at.y);
	await page.mouse.down();
	await page.mouse.move(at.x - day / 2, at.y, { steps: 5 });
	await page.mouse.move(at.x - day, at.y, { steps: 5 });
	await page.mouse.up();
	expect((await pins).ok()).toBe(true);
	await expect(page.getByRole('status')).toContainText('Moved Report');
	await expect.poll(async () => (await nodes(page, 'Report')).join()).toBe(start.map((d) => d - 1).join());
	// one step: a single Ctrl+Z puts every session back
	await blur(page);
	await page.keyboard.press('Control+z');
	await expect.poll(async () => (await nodes(page, 'Report')).join()).toBe(start.join());
});

test('clicking a bar selects it and lists its tasks by day; clicking it again unselects', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Report" 6h dec 31');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Report');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1800);

	const start = await nodes(page, 'Report');
	await node(page, 'Report', start[0]).scrollIntoViewIfNeeded();
	const at = await onBar(page, 'Report', start);
	await page.mouse.click(at.x, at.y);
	const pop = page.locator('.barpop');
	await expect(pop).toBeVisible();
	await expect(pop.locator('.grp')).toHaveCount(start.length); // a group per day, each with its project
	await expect(page.locator('.line.sel')).toHaveCount(1);
	await page.mouse.click(at.x, at.y);
	await expect(pop).toBeHidden();
	await expect(page.locator('.line.sel')).toHaveCount(0);
});

test('the day header and the project header stay in view while the chart scrolls down', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 560 });
	await addFirstItem(page, 'Warm-up');
	for (let n = 1; n <= 9; n++) {
		await line(page).fill(`"Chapter ${n}" 1h dec ${12 + n} @test101`);
		await line(page).press('Enter');
		await expect(page.getByRole('complementary', { name: 'git log' })).toContainText(`add: Chapter ${n}`);
	}
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await expect(page.locator('.label', { hasText: 'Chapter 9' })).toBeVisible();
	await page.waitForTimeout(1200);

	const scroller = page.locator('.scroller');
	const head = page.locator('.scale');
	const project = page.locator('.project-label').first();
	const row = page.locator('.label', { hasText: 'Chapter 5' });
	const before = { head: (await head.boundingBox())!.y, project: (await project.boundingBox())!.y, row: (await row.boundingBox())!.y };
	await scroller.evaluate((e) => e.scrollBy(0, 200));
	await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
	// the chart scrolled under them: the rows moved up, the day header did not, and the project header stuck under it
	expect((await row.boundingBox())!.y).toBeLessThan(before.row - 100);
	expect(Math.abs((await head.boundingBox())!.y - before.head)).toBeLessThan(1.5);
	const stuck = (await project.boundingBox())!.y;
	const headBottom = (await head.boundingBox())!.y + (await head.boundingBox())!.height;
	expect(Math.abs(stuck - headBottom)).toBeLessThan(1.5);
});

test('holding the chart background and dragging pans it, and opens nothing', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Report" 6h dec 31');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Report');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1500);

	const scroller = page.locator('.scroller');
	expect(await scroller.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(150);
	const track = page.getByRole('group', { name: /^Report/ });
	const b = (await track.boundingBox())!;
	const sb = (await scroller.boundingBox())!;
	const [x, y] = [sb.x + sb.width - 60, b.y + 5]; // the track's top edge, clear of the route and its nodes
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x - 80, y, { steps: 5 });
	await page.mouse.move(x - 160, y, { steps: 5 });
	await page.mouse.up();
	await expect.poll(() => scroller.evaluate((e) => e.scrollLeft)).toBeGreaterThan(120);
	await expect(page.locator('.daypop:popover-open')).toHaveCount(0);
});

test('week views: this week from Monday, the next 7 days from today, with how full each day is; 1, 2, 3 switch and T goes back to today', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Report" 6h dec 31');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Report');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1500);
	const views = page.getByRole('group', { name: 'View' });
	const days = page.locator('.scale .day');
	const monday = await page.evaluate(() => (new Date().getDay() + 6) % 7); // how many days this week has had before today

	await views.getByRole('button', { name: 'This week' }).click();
	await expect(days).toHaveCount(7);
	await expect(days.nth(monday)).toHaveClass(/now/);
	await expect(page.locator('.scale .load')).toHaveCount(7);
	// the week fills the chart: no sideways scrolling
	expect(await page.locator('.scroller').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThan(2);

	await page.keyboard.press('2');
	await expect(views.getByRole('button', { name: 'Next 7 days' })).toHaveAttribute('aria-pressed', 'true');
	await expect(days).toHaveCount(7);
	await expect(days.first()).toHaveClass(/now/);

	await page.reload();
	await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Next 7 days' })).toHaveAttribute('aria-pressed', 'true');

	await page.keyboard.press('3');
	await expect(page.locator('.scale .day').nth(10)).toBeVisible();
	const scroller = page.locator('.scroller');
	await scroller.evaluate((e) => e.scrollTo(300, 0));
	await page.keyboard.press('t');
	await expect.poll(() => scroller.evaluate((e) => e.scrollLeft)).toBe(0);
});

test('sorting: by name, by deadline, a change keeps the rows in place until a re-sort, and all tasks in one list', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h dec 18');
	await line(page).press('Enter');
	await line(page).fill('"Essay" 1h dec 19');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Essay');
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await page.waitForTimeout(1500);
	const titles = () => page.locator('.label .t').allInnerTexts();
	const sortBy = async (name: string) => {
		await page.getByRole('button', { name: /^Sort:/ }).click();
		await page.getByRole('option', { name }).click();
	};
	const resort = page.getByRole('button', { name: /not re-sorted/ });

	await sortBy('Name A–Z');
	await expect.poll(titles).toEqual(['Essay', 'Lab 5', 'Warm-up']);

	await sortBy('Deadline');
	await expect.poll(async () => (await titles()).filter((t) => t !== 'Warm-up')).toEqual(['Lab 5', 'Essay']);
	await expect(resort).toHaveCount(0);
	// pull Lab 5's deadline after Essay's: the rows stay where they were, and the sort says so
	const dot = page.getByRole('group', { name: /^Lab 5/ }).locator('.term');
	const day = parseFloat(await page.locator('.tl').evaluate((el) => getComputedStyle(el).getPropertyValue('--day'))) || 42;
	const b = (await dot.boundingBox())!;
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
	await page.mouse.down();
	await page.mouse.move(b.x + b.width / 2 + day * 1.5, b.y + b.height / 2, { steps: 5 });
	await page.mouse.move(b.x + b.width / 2 + day * 3, b.y + b.height / 2, { steps: 5 });
	await page.mouse.up();
	await expect(resort).toBeVisible();
	expect((await titles()).filter((t) => t !== 'Warm-up')).toEqual(['Lab 5', 'Essay']);
	await resort.click();
	await expect.poll(async () => (await titles()).filter((t) => t !== 'Warm-up')).toEqual(['Essay', 'Lab 5']);
	await expect(resort).toHaveCount(0);

	await page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'All tasks' }).click();
	await expect(page.locator('.project-label')).toHaveCount(0);
	await expect.poll(async () => (await titles()).length).toBe(3);
	await page.reload();
	await expect(page.getByRole('group', { name: 'Group' }).getByRole('button', { name: 'All tasks' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: /^Sort: Deadline/ })).toBeVisible();
});
