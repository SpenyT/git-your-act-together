import { readFileSync } from 'node:fs';
import { test, expect, addFirstItem, dayFromToday } from './fixtures.js';

test('signed-out visitors land on the landing page, which leads to sign-in @phone', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveURL(/\/welcome$/);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Commit a deadline');
	await page.getByRole('link', { name: 'Start planning, free' }).first().click();
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByRole('button', { name: 'Continue with email' })).toBeVisible();
});

test('"Continue with Google" hands off to Supabase OAuth and asks to come back here', async ({ page }) => {
	await page.route('https://accounts.google.com/**', (r) => r.abort()); // never depend on Google in tests
	await page.goto('/login');
	const authorize = page.waitForRequest((r) => r.url().includes('/auth/v1/authorize'));
	await page.getByRole('button', { name: 'Continue with Google' }).click();
	const url = new URL((await authorize).url());
	expect(url.searchParams.get('provider')).toBe('google');
	expect(url.searchParams.get('redirect_to')).toBe('http://localhost:5173');
});

test("a magic link's tokens leave the address bar once it has signed you in", async ({ signedIn: page }) => {
	// they would stay in the history, and each reload would sign in from them again (a round trip before any data)
	await expect.poll(() => page.url()).not.toContain('access_token');
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible(); // still signed in
});

test('an added item is planned, and ticking it off is saved @phone', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Lab 1: Linked lists');

	// planned into today (default 2h/day, due in a week) and listed under deadlines
	const today = page.getByRole('region', { name: "Today's plan" });
	const tick = today.getByRole('checkbox', { name: /Mark Lab 1: Linked lists done/ });
	await expect(tick).toBeVisible();
	await expect(page.getByRole('region', { name: 'Deadlines' }).getByText('Lab 1: Linked lists')).toBeVisible();

	// tick it, and let the save finish before reloading (as a person would)
	const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/logs') && r.request().method() === 'POST');
	await tick.check();
	const done = today.getByRole('list', { name: 'Done today' });
	await expect(done.getByText('Lab 1: Linked lists')).toBeVisible();
	expect((await saved).ok()).toBe(true);

	// the log was saved: still done after a reload
	await page.reload();
	await expect(page.getByRole('list', { name: 'Done today' }).getByText('Lab 1: Linked lists')).toBeVisible();
});

test('changes sync live to another open tab, without a reload', async ({ signedIn: page }) => {
	const other = await page.context().newPage(); // same browser, same signed-in user
	await other.goto('/');
	await expect(other.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await expect(other.getByText('Nothing planned yet.')).toBeVisible();

	await addFirstItem(page, 'Synced essay');
	await expect(other.getByRole('region', { name: 'Deadlines' }).getByText('Synced essay')).toBeVisible({ timeout: 10_000 });

	// and back the other way: tick it off in the second tab
	await other.getByRole('checkbox', { name: /Mark Synced essay done/ }).check();
	await expect(page.getByRole('list', { name: 'Done today' }).getByText('Synced essay')).toBeVisible({ timeout: 10_000 });
});

test('the calendar exports sessions and deadlines as an .ics file', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Lab 2, part A'); // a comma, which .ics must escape
	await page.getByRole('link', { name: 'Calendar' }).first().click();
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export .ics' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toMatch(/^work-plan-\d{4}-\d{2}-\d{2}\.ics$/);
	const ics = (await (await file.createReadStream()).toArray()).join('');
	expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
	expect(ics).toContain('SUMMARY:Work: Lab 2\\, part A');
	expect(ics).toContain('SUMMARY:Due: Lab 2\\, part A (TEST 101)');
});

test('an item can be edited, marked done (with undo) and deleted', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Problem set 1');
	const deadlines = page.getByRole('region', { name: 'Deadlines' });

	// edit: open from its title, rename, change the estimate
	await deadlines.getByRole('button', { name: 'Problem set 1' }).click();
	const dialog = page.getByRole('dialog', { name: 'Edit item' });
	await expect(dialog.getByText(/0m of 2h logged/)).toBeVisible();
	await dialog.getByLabel('Title').fill('Problem set 1 (revised)');
	await dialog.getByLabel('Time needed (hours)').fill('5');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(deadlines.getByText('Problem set 1 (revised)')).toBeVisible();
	await expect(deadlines.getByText('5h left')).toBeVisible();

	// mark done: it leaves the plan; undo brings it back
	await deadlines.getByRole('button', { name: 'Problem set 1 (revised)' }).click();
	await page.getByRole('dialog', { name: 'Edit item' }).getByRole('button', { name: 'Mark done' }).click();
	await expect(deadlines.getByText('Problem set 1 (revised)')).toBeHidden();
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect(deadlines.getByText('Problem set 1 (revised)')).toBeVisible();

	// delete (confirmed), and it stays deleted
	await deadlines.getByRole('button', { name: 'Problem set 1 (revised)' }).click();
	const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/items') && r.request().method() === 'DELETE');
	await page.getByRole('dialog', { name: 'Edit item' }).getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('dialog', { name: 'Delete “Problem set 1 (revised)”?' }).getByRole('button', { name: 'Delete' }).click();
	expect((await saved).ok()).toBe(true);
	await page.reload();
	await expect(page.getByText('Nothing planned yet.')).toBeVisible();
});

test('logging extra time gets you ahead; finishing early closes the item', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Reading week 3'); // 2h estimate
	const deadlines = page.getByRole('region', { name: 'Deadlines' });

	// get ahead: log 1.5h of a 2h task, only 30m are left to plan
	await deadlines.getByRole('button', { name: 'Reading week 3' }).click();
	let dialog = page.getByRole('dialog', { name: 'Edit item' });
	await dialog.getByLabel('Hours worked').fill('1.5');
	await dialog.getByRole('button', { name: 'Log', exact: true }).click();
	await expect(page.getByRole('status').getByText(/Logged 1h\s30 on/)).toBeVisible();
	await expect(deadlines.getByText('30m left')).toBeVisible();

	// finish early: log 15m more and say it's finished
	await deadlines.getByRole('button', { name: 'Reading week 3' }).click();
	dialog = page.getByRole('dialog', { name: 'Edit item' });
	await dialog.getByLabel('Hours worked').fill('0.25');
	await dialog.getByLabel('This finishes it').check();
	await dialog.getByRole('button', { name: 'Log', exact: true }).click();
	await expect(deadlines.getByText('Reading week 3')).toBeHidden();
	await expect(page.getByRole('status').getByText(/and marked it done/)).toBeVisible();
});

test('an imported calendar takes its busy time off the plan, and can be switched off', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Big project'); // 2h/day default, due in a week
	const today = page.getByRole('region', { name: "Today's plan" });
	await expect(today.getByText(/2h available/)).toBeVisible();

	// an 8h shift every day leaves no study time at 2h/day
	await page.getByRole('link', { name: 'Settings' }).first().click();
	await page.getByLabel('Import .ics file').setInputFiles(new URL('./busy.ics', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
	await expect(page.getByRole('status').getByText(/Imported “Work shifts”: busy time on \d+ days/)).toBeVisible();

	await page.getByRole('link', { name: 'Today' }).first().click();
	await expect(today.getByText('Day off. Nothing is planned today.')).toBeVisible();
	await expect(page.getByRole('status').filter({ hasText: "won't fit" })).toBeVisible();

	// switching the calendar off gives the time back
	await page.getByRole('link', { name: 'Settings' }).first().click();
	await page.getByLabel('Use Work shifts').uncheck();
	await page.getByRole('link', { name: 'Today' }).first().click();
	await expect(today.getByText(/2h available/)).toBeVisible();
});

test('subscribing to a calendar address imports its busy time and can be refreshed', async ({ signedIn: page }) => {
	// the Edge Function is replaced by the fixture calendar, so the test never leaves the machine
	const ics = readFileSync(new URL('./busy.ics', import.meta.url), 'utf8');
	const sent: unknown[] = [];
	await page.route('**/functions/v1/fetch-ics', (r) => {
		sent.push(r.request().postDataJSON());
		return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ics, sealed: 'v1.sealed-by-the-function' }) });
	});
	await addFirstItem(page, 'Group project');
	await page.getByRole('link', { name: 'Settings' }).first().click();
	await page.getByLabel('Or subscribe by address').fill('https://calendar.example.com/secret/basic.ics');
	await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
	await expect(page.getByRole('status').getByText(/Subscribed to “Work shifts”/)).toBeVisible();
	await expect(page.getByText(/Subscribed · \d+\sbusy days/)).toBeVisible();

	await page.getByRole('button', { name: 'Refresh' }).click();
	await expect(page.getByRole('status').getByText('Refreshed “Work shifts”')).toBeVisible();
	// the address goes to the function once; after that only its sealed copy is stored and sent
	expect(sent).toEqual([{ url: 'https://calendar.example.com/secret/basic.ics' }, { sealed: 'v1.sealed-by-the-function' }]);

	await page.getByRole('link', { name: 'Today' }).first().click();
	await expect(page.getByRole('region', { name: "Today's plan" }).getByText('Day off. Nothing is planned today.')).toBeVisible();
});

test('the calendar page opens the same calendar import in a centered dialog', async ({ signedIn: page }) => {
	await page.getByRole('link', { name: 'Calendar' }).first().click();
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Your calendars' });
	await expect(dialog).toBeVisible();

	// centered on screen, measured once the open animation (which starts 8px low) has finished
	await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
	const box = (await dialog.boundingBox())!;
	const vp = page.viewportSize()!;
	expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(2);
	expect(Math.abs(box.y + box.height / 2 - vp.height / 2)).toBeLessThan(2);

	await dialog.getByLabel('Import .ics file').setInputFiles(new URL('./busy.ics', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
	await expect(dialog.getByText('Work shifts')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
});

test('a pasted AI reply imports into the plan', async ({ signedIn: page }) => {
	await page.getByRole('link', { name: 'Import' }).first().click();
	await expect(page.getByRole('heading', { name: 'Import a syllabus' })).toBeVisible();

	const reply = `Here you go!\n\`\`\`json\n${JSON.stringify({
		version: 1,
		projects: [
			{
				code: 'CHEM 121',
				name: 'General Chemistry',
				items: [
					{ kind: 'exam', title: 'Quiz 1', due: `${dayFromToday(5)}T10:00`, est_hours: 2, difficulty: 2 },
					{ kind: 'assignment', title: 'Lab report 1', due: dayFromToday(9), est_hours: 4, difficulty: 3 },
					{ kind: 'project', title: 'Poster', due: dayFromToday(20), est_hours: 6, difficulty: 7 }
				]
			}
		]
	})}\n\`\`\``;
	await page.getByPlaceholder("Paste the AI's reply here…").fill(reply);

	await expect(page.locator('#reply-status')).toHaveText(/Found 2 items; 1 couldn't be read/);
	await expect(page.getByText('New project', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Add 2 items to plan' }).click();
	await expect(page.getByRole('heading', { name: /Added 2 items from 1 project/ })).toBeVisible();

	await page.getByRole('link', { name: 'See today' }).click();
	const deadlines = page.getByRole('region', { name: 'Deadlines' });
	await expect(deadlines.getByText('Quiz 1')).toBeVisible();
	await expect(deadlines.getByText('Lab report 1')).toBeVisible();
});

test('a session can be pinned to another day from the calendar, and stays pinned', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Essay draft');
	await page.getByRole('link', { name: 'Calendar' }).first().click();

	const panel = page.getByRole('complementary', { name: /.+/ }).getByRole('list', { name: 'Work sessions' });
	const session = panel.getByRole('listitem').filter({ hasText: 'Essay draft' });
	await expect(session).toBeVisible();

	// move today's session to the day after tomorrow
	const target = dayFromToday(2);
	const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/pins') && r.request().method() === 'POST');
	await session.getByLabel('Move to').fill(target);
	await expect(panel.getByRole('listitem').filter({ hasText: 'Essay draft' }).getByText('Pinned')).toBeVisible();
	expect((await saved).ok()).toBe(true); // let the save finish before reloading

	await page.reload();
	await page.getByRole('button', { name: new RegExp(`^\\w+ ${new Date(target + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}:`) }).click();
	await expect(panel.getByRole('listitem').filter({ hasText: 'Essay draft' }).getByText('Pinned')).toBeVisible();
});

test('a focus run on the study timer logs itself when it ends, and survives a reload', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Problem set 3');
	await page.clock.install(); // fake time from here, so 25 minutes pass in an instant
	await page.reload();

	await page.getByRole('link', { name: 'Work on Problem set 3' }).click();
	await expect(page.getByRole('heading', { name: 'Git On It', level: 1 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Working on' })).toContainText(/.+/);
	await page.getByRole('button', { name: 'Start focus' }).click();
	await expect(page.getByRole('timer')).toHaveText('25:00');

	// the running timer is saved, so a reload picks it up
	await page.clock.fastForward('10:00');
	await page.reload();
	await expect(page.getByRole('timer')).toHaveText(/^1[45]:\d\d$/);

	// the run ends: 25 minutes are logged and the break starts
	const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/logs') && r.request().method() === 'POST');
	await page.clock.fastForward('15:05');
	expect((await saved).ok()).toBe(true);
	await expect(page.getByText('Break', { exact: true })).toBeVisible();
	await expect(page.getByText(/25m done/)).toBeVisible();

	await page.getByRole('link', { name: 'Today' }).first().click();
	await expect(page.getByRole('list', { name: 'Done today' }).getByText('Problem set 3')).toBeVisible();
});

test('a class schedule pasted from an AI becomes busy time and adds its projects', async ({ signedIn: page }) => {
	await page.getByRole('link', { name: 'Settings' }).first().click();
	await page.getByText('Import a schedule from a screenshot').click();
	const reply = JSON.stringify({
		term_start: dayFromToday(0),
		term_end: dayFromToday(27),
		classes: [
			{ code: 'SOEN 384', type: 'LEC', day: 'Mon', start: '08:45', end: '10:00' },
			{ code: 'SOEN 384', type: 'LEC', day: 'Wed', start: '08:45', end: '10:00' },
			{ code: 'ENGR 371', type: 'TUT', day: 'Wed', start: '19:15', end: '20:15', every_weeks: 2 }
		]
	});
	await page.getByLabel("Paste the AI's reply").fill('```json\n' + reply + '\n```');
	const found = page.getByRole('list', { name: 'Classes found' });
	await expect(found.getByRole('listitem')).toHaveCount(3);
	await expect(found.getByText('ENGR 371 TUT · every other week')).toBeVisible();
	await expect(page.getByText('3h of classes a week · busy time on 8 days')).toBeVisible(); // 4 Mondays + 4 Wednesdays

	await page.getByRole('button', { name: 'Save schedule' }).click();
	await expect(page.locator('#set-cal').getByText('Schedule', { exact: true })).toBeVisible();
	await expect(page.getByText('8 busy days')).toBeVisible();
	await page.goto('/organize/projects'); // the projects list lives under Organize
	await expect(page.getByRole('link', { name: /^SOEN 384\b/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^ENGR 371\b/ })).toBeVisible();
});

test('the privacy policy is public, and deleting your account removes it and signs you out', async ({ account: { page, db } }) => {
	await addFirstItem(page, 'Soon to be gone');
	// A real account: an item with a sub-item, and encryption on. Their triggers run while the auth server deletes the user.
	const parent = (await db.from('items').select('id').single()).data!;
	expect((await db.from('items').insert({ parent_id: parent.id, title: 'Step 1', est_minutes: 15, difficulty: 2 })).error).toBeNull();
	const sealed = { kdf: 'argon2id', kdf_params: { m: 1 }, kdf_salt: 's', wrapped_by_passphrase: 'p', wrapped_by_recovery: 'r' };
	expect((await db.from('vault').update(sealed).not('user_id', 'is', null)).error).toBeNull();
	await page.getByRole('link', { name: 'Settings' }).first().click();
	page.once('dialog', (d) => d.accept());
	await page.getByRole('button', { name: 'Delete my account' }).click();
	await expect(page).toHaveURL(/\/login\?deleted/);
	await expect(page.getByText('Your account and all of its data were deleted.')).toBeVisible();

	// gone on the server too: the app no longer lets you in
	await page.goto('/');
	await expect(page).toHaveURL(/\/welcome/);

	await page.getByRole('link', { name: 'Privacy policy', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Privacy policy', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: 'privacy@gityouracttogether.com' }).first()).toBeVisible();

	await page.goto('/login');
	await page.getByRole('link', { name: 'Terms' }).click();
	await expect(page.getByRole('heading', { name: 'Terms of service', level: 1 })).toBeVisible();
});

test('Settings → Your data downloads everything, without account ids or calendar addresses', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Lab 1: Linked lists', 'CHEM 121');
	await page.goto('/settings');
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).click()]);
	expect(download.suggestedFilename()).toMatch(/^git-your-act-together-data-\d{4}-\d{2}-\d{2}\.json$/);
	const file = JSON.parse(readFileSync((await download.path())!, 'utf8'));
	expect(file.data.items.map((i: { title: string }) => i.title)).toContain('Lab 1: Linked lists');
	expect(file.data.projects.map((c: { code: string }) => c.code)).toContain('CHEM 121');
	expect(JSON.stringify(file)).not.toContain('"user_id"');
});

test('security.txt is published, as plain text, with a contact', async ({ request }) => {
	const res = await request.get('/.well-known/security.txt');
	expect(res.ok()).toBe(true);
	expect(await res.text()).toMatch(/^Contact: mailto:/m);
});

// A long title used to print over its project tag in the day panel (the tag shrank and overflowed).
test('long deadline names wrap in the calendar panel without covering the project tag', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const line = page.getByRole('combobox', { name: /Commit a deadline/ });
	await line.fill(`"Ch. 8.1-8.3, 8.5, 8.7: Confidence intervals (mean, variance, std dev), tolerance and prediction intervals" exam ${dayFromToday(3)}`);
	await line.press('Enter');
	await expect(line).toHaveValue('');
	await page.goto('/calendar');
	const day = new Date(dayFromToday(3) + 'T12:00').getDate();
	await page.getByRole('button', { name: new RegExp(`\\b${day}\\b`) }).first().click();
	const due = page.locator('.panel .list li').first();
	const [tag, title] = await Promise.all([due.locator('.tag').boundingBox(), due.locator('.t').boundingBox()]);
	expect(tag && title && tag.x + tag.width <= title.x + 1).toBe(true);
});

test('a calendar day with many deadlines shows two and "+N more"; the day panel lists them all', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const line = page.getByRole('combobox', { name: /Commit a deadline/ });
	for (const n of [1, 2, 3, 4]) {
		await line.fill(`Quiz ${n} ${dayFromToday(3)}`);
		await line.press('Enter');
		await expect(line).toHaveValue('');
	}
	await page.goto('/calendar');
	const day = new Date(dayFromToday(3) + 'T12:00').getDate();
	const cell = page.locator('.cell:not(.out)').filter({ has: page.locator('.dn', { hasText: new RegExp(`^${day}$`) }) });
	await expect(cell.locator('.flag')).toHaveCount(2);
	await expect(cell.locator('.more .long').first()).toBeVisible();
	await expect(cell.locator('.more .long').first()).toHaveText('+2 more');
	await cell.click();
	await expect(page.locator('.panel .list li').filter({ hasText: /Quiz \d/ })).toHaveCount(4);
});

test('the calendars card grows smoothly when the schedule importer opens inside it', async ({ signedIn: page }) => {
	await page.goto('/settings');
	const card = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Your calendars' }) });
	await expect(card.getByText('Import a schedule from a screenshot')).toBeVisible();
	await page.waitForTimeout(1800); // the entrance motion is over
	const heights = card.evaluate(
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
	await card.getByText('Import a schedule from a screenshot').click();
	const h = await heights;
	expect(new Set(h).size).toBeGreaterThan(3); // it passed through in-between heights
	expect(h[h.length - 1]).toBeGreaterThan(h[0]);
});

test('on a phone, changing tab is instant (no view transition) and the tab bar stays in view', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.evaluate(() => {
		(window as unknown as { vt: number }).vt = 0;
		document.startViewTransition = () => {
			(window as unknown as { vt: number }).vt++;
			return undefined as never;
		};
	});
	const tabs = page.getByRole('navigation', { name: 'Main' });
	for (const name of ['Calendar', 'Timeline', 'Settings', 'Today']) {
		await tabs.getByRole('link', { name }).click();
		await expect(tabs).toBeInViewport();
	}
	expect(await page.evaluate(() => (window as unknown as { vt: number }).vt)).toBe(0);
});

test('Settings: the date and "that day" fields fit a phone screen', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto('/settings');
	const card = page.locator('#set-off');
	const date = card.locator('input[type=date]');
	const sel = card.getByRole('button', { name: 'That day' }).or(card.getByRole('combobox', { name: 'That day' })).first();
	await date.scrollIntoViewIfNeeded();
	const a = (await date.boundingBox())!;
	const b = (await sel.boundingBox())!;
	expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1); // stacked, never overlapping
	expect(a.x + a.width).toBeLessThanOrEqual(390);
});

test('a project counts its own items and those of the projects inside it', async ({ account: { page, db } }) => {
	const top = { id: crypto.randomUUID(), code: 'TOP 1', name: 'Top' };
	const sub = { id: crypto.randomUUID(), code: 'SUB 1', name: 'Sub', parent_id: top.id };
	expect((await db.from('projects').insert([top, sub])).error).toBeNull();
	const item = (project_id: string, title: string) => ({ project_id, title, est_minutes: 30, difficulty: 2 });
	expect((await db.from('items').insert([item(top.id, 'A'), item(top.id, 'B'), item(sub.id, 'C')])).error).toBeNull();
	await page.goto('/organize/projects');
	await expect(page.getByRole('listitem').filter({ has: page.getByRole('link', { name: /^TOP 1\b/ }) })).toContainText('0/3 done');
	await page.goto('/organize/projects/top-1/sub-1');
	await expect(page.getByRole('definition').nth(2)).toHaveText(/0\s\/\s1/);
});

test('a closed project sheet builds nothing, and opens with its fields filled', async ({ account: { page, db } }) => {
	expect((await db.from('projects').insert({ id: crypto.randomUUID(), code: 'SHEET 1', name: 'Sheet' })).error).toBeNull();
	await page.goto('/organize/projects/sheet-1');
	await expect(page.getByRole('button', { name: 'Edit project' })).toBeVisible();
	await expect(page.locator('dialog.sheet form')).toHaveCount(0); // nothing inside it until it opens
	await page.getByRole('button', { name: 'Edit project' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue('SHEET 1');
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('dialog.sheet form')).toHaveCount(0);
});
