import { test, expect, addFirstItem, dayFromToday } from './fixtures.js';
import { watchSaves } from './saves.js';

test.use({ viewport: { width: 1600, height: 900 } });

const deadlines = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Deadlines' });

test('the board: My board holds the planner, the Backlog what is not picked up, and a ticket moves by key and by drag', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');

	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();
	const todo = page.getByRole('region', { name: 'To do' });
	const doing = page.getByRole('region', { name: 'Doing' });
	const done = page.getByRole('region', { name: 'Done' });
	// a planner item is a ticket on My board
	await expect(todo.getByText('Warm-up')).toBeVisible();

	// C opens a blank ticket in the panel; clear its date and it is not on My board
	await page.keyboard.press('c');
	const draft = page.getByRole('complementary', { name: 'New ticket' });
	await draft.getByLabel('Title').fill('Ask the TA');
	await draft.getByRole('button', { name: 'Clear' }).click();
	await draft.getByRole('button', { name: 'Create ticket' }).click();
	await expect(page.getByRole('complementary', { name: 'Ask the TA' })).toBeVisible();
	await expect(todo.getByText('Ask the TA')).toHaveCount(0);

	// it waits in the Backlog, and is not in the planner
	await page.keyboard.press('Escape');
	await page.getByRole('link', { name: 'Backlog' }).click();
	const backlog = page.getByRole('region', { name: 'Backlog' });
	await expect(backlog.getByText('Ask the TA')).toBeVisible();
	await expect(backlog.getByText('Warm-up')).toHaveCount(0);
	await page.keyboard.press('g');
	await page.keyboard.press('h');
	await expect(deadlines(page).getByText('Ask the TA')).toHaveCount(0);

	// picking it up asks for a date, and then it is on My board
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await page.getByRole('link', { name: 'Backlog' }).click();
	await page.getByRole('button', { name: 'Pick up', exact: true }).click();
	const panel = page.getByRole('complementary', { name: 'Ask the TA' });
	await panel.getByLabel('Due').fill(dayFromToday(3));
	await expect(backlog.getByText('Ask the TA')).toHaveCount(0);
	await page.getByRole('link', { name: 'My board' }).click();
	await expect(todo.getByText('Ask the TA')).toBeVisible();

	// keys: select it, then 2 sends it to Doing (a click on the ticket that is already open would unselect it, so close it first)
	await page.keyboard.press('Escape');
	await todo.getByText('Ask the TA').click();
	await expect(page.getByRole('complementary', { name: 'Ask the TA' })).toBeVisible();
	await page.keyboard.press('2');
	await expect(doing.getByText('Ask the TA')).toBeVisible();

	// dragging across a column sets its status
	await doing.getByText('Ask the TA').dragTo(done.locator('.zone'));
	await expect(done.getByText('Ask the TA')).toBeVisible();

	await saved();
	await page.reload();
	await expect(page.getByRole('region', { name: 'Done' }).getByText('Ask the TA')).toBeVisible();
	await page.keyboard.press('g');
	await page.keyboard.press('h');
	await expect(deadlines(page).getByText('Ask the TA')).toHaveCount(0);

	// the Done column and done_at are one thing: 4 on a planner item takes it out of the plan
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await page.getByRole('region', { name: 'To do' }).getByText('Warm-up').click();
	await expect(page.getByRole('complementary', { name: 'Warm-up' })).toBeVisible(); // selected, so the key has a ticket to act on
	await page.keyboard.press('4');
	await expect(page.getByRole('region', { name: 'Done' }).getByText('Warm-up')).toBeVisible();
	await saved();
	await page.keyboard.press('Escape');
	await page.keyboard.press('g');
	await page.keyboard.press('h');
	await expect(deadlines(page).getByText('Warm-up')).toHaveCount(0);
});

test('a new ticket: a click on a column sets its status, "Create another" keeps the locked fields, and After blocks it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	const doing = page.getByRole('region', { name: 'Doing' });

	// the column's + says what it does
	await page.getByRole('button', { name: 'New ticket in Doing' }).focus();
	await expect(page.getByRole('tooltip').filter({ visible: true })).toHaveText('New ticket in Doing');

	await page.keyboard.press('c');
	const draft = page.getByRole('complementary', { name: 'New ticket' });
	// a click on the Doing column starts the ticket there
	await doing.locator('.zone').click();
	await expect(draft.getByRole('button', { name: 'Doing', exact: true })).toHaveAttribute('aria-pressed', 'true');

	await draft.getByLabel('Create another').check();
	// the locks appear with it: priority is kept for the next ticket, status and project already are
	const lock = draft.getByRole('button', { name: /Keep Priority for the next ticket/ });
	await expect(lock).toHaveAttribute('aria-label', /Keep Priority/);
	await lock.click();
	await draft.getByRole('button', { name: 'P1', exact: true }).click();
	await draft.getByLabel('Title').fill('First');
	await draft.getByRole('button', { name: 'Create ticket' }).click();

	// the panel stays open on a fresh ticket: the title is empty, the locked fields carry over, the rest start again
	await expect(draft).toBeVisible();
	await expect(draft.getByLabel('Title')).toHaveValue('');
	await expect(draft.getByRole('button', { name: 'Doing', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await expect(draft.getByRole('button', { name: 'P1', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await expect(doing.getByText('First')).toBeVisible();

	// After: pick Warm-up on the board, and the new ticket is blocked until it is done
	await draft.getByLabel('Title').fill('Second');
	await draft.getByRole('button', { name: /^\+ Add/ }).click(); // After's button, not the label menu
	await page.getByRole('region', { name: 'To do' }).getByText('Warm-up').click();
	await expect(draft.getByText('Warm-up')).toBeVisible();
	await draft.getByRole('button', { name: 'Done picking' }).click();
	await draft.getByRole('button', { name: 'Create ticket' }).click();
	await expect(doing.getByText('Second')).toBeVisible();
	await expect(doing.getByRole('img', { name: 'Waiting on Warm-up' })).toBeVisible();
});

test('waits reach across projects: a project holds back every item in it, and After offers projects', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const line = page.getByRole('combobox', { name: /Commit a deadline/ });
	for (const text of ['"Essay" 2h @PHIL', '"Draft" 1h @PHIL', 'git merge "Warm-up" @PHIL']) {
		await line.fill(text);
		await line.press('Enter');
	}
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('merge: Warm-up into PHIL');
	// PHIL waits on Warm-up, so both of its items do: Today holds them back
	await expect(page.getByRole('list', { name: 'Waiting on others' }).getByText('after Warm-up')).toHaveCount(2);

	await page.getByRole('link', { name: 'Board' }).first().click();
	const todo = page.getByRole('region', { name: 'To do' });
	await expect(todo.getByRole('img', { name: 'Waiting on Warm-up' })).toHaveCount(2);

	// the search under After finds a project as well as tickets
	await todo.getByText('Essay').click();
	const panel = page.getByRole('complementary', { name: 'Essay' });
	// After shows the wait it takes on from its project too, read-only: it is changed on PHIL
	const via = panel.getByRole('group', { name: 'After' }).locator('.via');
	await expect(via).toContainText('Warm-up');
	await via.hover();
	await expect(page.getByRole('tooltip').filter({ visible: true })).toHaveText('Comes from PHIL; change it there');
	await expect(panel.getByRole('button', { name: 'Stop waiting on Warm-up' })).toHaveCount(0);
	await panel.getByRole('combobox', { name: 'Search tickets to wait on' }).fill('TEST');
	await panel.getByRole('option', { name: /project\s*TEST 101/ }).click();
	await expect(panel.getByRole('button', { name: 'Stop waiting on TEST 101' })).toBeVisible();
	await expect(todo.getByRole('img', { name: 'Waiting on TEST 101, Warm-up' })).toBeVisible();
});

test('the detailed card view is remembered', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await page.getByRole('button', { name: 'Detailed' }).click();
	await expect(page.getByRole('region', { name: 'To do' }).getByRole('img', { name: /logged/ })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('button', { name: 'Detailed' })).toHaveAttribute('aria-pressed', 'true');
});

test('a new ticket starts with no project, and a project can be set on it afterwards', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	const todo = page.getByRole('region', { name: 'To do' });
	await expect(todo.getByText('Warm-up')).toBeVisible();

	await page.keyboard.press('c');
	const draft = page.getByRole('complementary', { name: 'New ticket' });
	await expect(draft.getByRole('button', { name: /^Project/ })).toContainText('No project');
	await draft.getByLabel('Title').fill('Loose end');
	await draft.getByRole('button', { name: 'Create ticket' }).click();
	await expect(todo.getByText('Loose end')).toBeVisible();

	// it is now open as a ticket: give it the project
	const panel = page.getByRole('complementary', { name: 'Loose end' });
	await panel.getByRole('button', { name: /^Project/ }).click();
	await page.getByRole('option').filter({ hasNotText: 'No project' }).first().click();
	await expect(panel.getByRole('button', { name: /^Project/ })).not.toContainText('No project');
});

// A long board scrolls inside its columns, never the page, and each column holds its cards: a column
// once stopped at the height of the screen while its cards ran on below it.
test('a long board scrolls in its columns, which hold all their cards, stay one height, keep their names in view and never scroll sideways', async ({ account: { page, db } }) => {
	const p = { id: crypto.randomUUID(), code: 'LONG', name: 'Long' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
	const statuses = ['todo', 'doing', 'review', 'done'] as const;
	const items = Array.from({ length: 80 }, (_, i) => ({ project_id: i % 2 ? p.id : null, title: `Card ${i + 1}`, due_at: due, est_minutes: 30, difficulty: 2, status: statuses[i % 4] }));
	expect((await db.from('items').insert(items)).error).toBeNull();
	await page.goto('/board');
	await expect(page.locator('.tk').first()).toBeVisible();
	await page.locator('.cols').evaluate((e) => e.scrollTo(0, e.scrollHeight));

	const box = await page.evaluate(() => {
		const cols = [...document.querySelectorAll('.col')].map((c) => c.getBoundingClientRect());
		const lowest = Math.max(...[...document.querySelectorAll('.col .tk')].map((t) => t.getBoundingClientRect().bottom));
		return { page: document.scrollingElement!.scrollHeight, screen: innerHeight, heights: cols.map((c) => Math.round(c.height)), bottom: Math.max(...cols.map((c) => c.bottom)), lowest };
	});
	expect(box.page, 'the page itself does not scroll').toBeLessThanOrEqual(box.screen);
	expect(new Set(box.heights).size, 'every column one height').toBe(1);
	expect(box.lowest, 'no card below its column').toBeLessThanOrEqual(box.bottom);
	// and the column names stay in view, scrolled down as they are
	await expect(page.getByRole('heading', { name: /^To do/, level: 2 })).toBeInViewport();

	// beside an open ticket on a smaller screen the four columns still fit: no sideways scroll
	await page.setViewportSize({ width: 1300, height: 900 });
	await page.locator('.tk').first().click();
	await expect(page.locator('.panel')).toBeVisible();
	const cols = page.locator('.cols');
	await expect.poll(() => cols.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});

// A project's header stays under the column names while its cards scroll by, and goes with the last of them.
test('a project card keeps its name in view while its cards scroll by', async ({ account: { page, db } }) => {
	const alpha = { id: crypto.randomUUID(), code: 'ALPHA', name: 'Alpha' };
	const beta = { id: crypto.randomUUID(), code: 'BETA', name: 'Beta' };
	expect((await db.from('projects').insert([alpha, beta])).error).toBeNull();
	const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
	const items = Array.from({ length: 24 }, (_, i) => ({ project_id: i < 12 ? alpha.id : beta.id, title: `Card ${i + 1}`, due_at: due, est_minutes: 30, difficulty: 2, created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() })); // (distinct times: equal ones sort by id)
	expect((await db.from('items').insert(items)).error).toBeNull();
	await page.goto('/board');
	await page.getByRole('button', { name: 'Detailed' }).click();
	const todo = page.getByRole('region', { name: 'To do' });
	const head = (code: string) => todo.locator('.pc header').filter({ hasText: code });
	const under = async (code: string) => {
		const [h, name] = await Promise.all([head(code).boundingBox(), todo.getByRole('heading', { level: 2 }).boundingBox()]);
		return Math.round(h!.y - (name!.y + name!.height));
	};

	await page.locator('.cols').evaluate((e) => e.scrollTo(0, 600));
	await expect.poll(() => under('ALPHA')).toBeLessThanOrEqual(1);
	await expect(head('ALPHA')).toBeInViewport();
	// further down, past Alpha's last card, Beta's name has taken the place
	await page.locator('.cols').evaluate((e) => {
		const beta = [...e.querySelectorAll('.pc')].find((c) => c.textContent?.includes('BETA'))!;
		e.scrollTo(0, e.scrollTop + beta.getBoundingClientRect().top - e.getBoundingClientRect().top + 150);
	});
	await expect.poll(() => under('BETA')).toBeLessThanOrEqual(1);
	// (Alpha's has gone up out of the scroll box: above where the column names end)
	expect(await under('ALPHA')).toBeLessThan(-30);
});

// Editing a ticket's text must not take it off the board: only a removed date or project does that.
for (const [inProject, detailed, width, pinned] of [[false, false, 1600, false], [true, false, 1600, false], [false, true, 1600, false], [true, true, 1600, false], [false, false, 1100, false], [true, true, 1100, false], [false, false, 1600, true], [true, true, 1600, true]] as const) {
	test(`a ticket edited in its panel stays on the board (${inProject ? 'in a project card' : 'loose'}, ${detailed ? 'detailed' : 'simple'}, ${width}px${pinned ? ', pinned' : ''})`, async ({ account: { page, db } }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.addInitScript(([d, pin]) => localStorage.setItem('board', JSON.stringify({ detailed: d, pinned: pin })), [detailed, pinned] as const);
		const p = { id: crypto.randomUUID(), code: 'KEEP', name: 'Keep' };
		expect((await db.from('projects').insert(p)).error).toBeNull();
		const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
		expect((await db.from('items').insert([{ project_id: inProject ? p.id : null, title: 'Stay put', due_at: due, est_minutes: 30, difficulty: 2 }, { project_id: inProject ? p.id : null, title: 'Other one', due_at: due, est_minutes: 30, difficulty: 2 }])).error).toBeNull();
		await page.goto('/board');
		const todo = page.getByRole('region', { name: 'To do' });
		await todo.getByText('Stay put').click();
		const panel = page.getByRole('complementary', { name: 'Stay put' });
		await panel.getByLabel('Notes').fill('A description');
		await panel.getByLabel('Title').click(); // leaving the notes saves them
		await expect(panel.getByLabel('Notes')).toHaveValue('A description');
		await page.waitForTimeout(1500); // the save reaches the server and comes back
		await expect(page.locator('.tk', { hasText: 'Stay put' })).toHaveCount(1);
		await panel.getByLabel('Title').fill('Stay put, renamed');
		await panel.getByLabel('Notes').click();
		await page.waitForTimeout(1500);
		await expect(page.locator('.tk', { hasText: 'Stay put, renamed' })).toHaveCount(1);
		// and it is still there once the panel is closed
		await page.keyboard.press('Escape');
		await expect(page.locator('.tk', { hasText: 'Stay put, renamed' })).toBeVisible();
	});
}

// Picking a label from the panel's menu must not close the panel: it once closed it, and the ticket was lost.
for (const width of [1600, 1100]) {
	test(`adding a label to an edited ticket keeps its panel open (${width}px)`, async ({ account: { page, db } }) => {
		await page.setViewportSize({ width, height: 900 });
		const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
		expect((await db.from('items').insert({ title: 'Label me', due_at: due, est_minutes: 30, difficulty: 2, notes: 'seed' })).error).toBeNull();
		await page.goto('/board');
		await page.getByRole('region', { name: 'To do' }).getByText('Label me').click();
		const panel = page.getByRole('complementary', { name: 'Label me' });
		await panel.getByLabel('Notes').fill('seed and a much longer description that goes on and on');
		await panel.getByRole('button', { name: 'Add a label' }).click();
		await page.getByRole('option', { name: 'Assignment' }).click();
		await expect(panel).toBeVisible();
		await expect(panel.getByLabel('Notes')).toHaveValue('seed and a much longer description that goes on and on');
		await expect(panel.getByText('Assignment')).toBeVisible();
	});
}

// The keys inside an open menu belong to the menu: Esc closes it, the arrows walk it, letters jump to an option.
test('keys in the label menu do not act on the board', async ({ account: { page, db } }) => {
	const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
	const base = { due_at: due, est_minutes: 30, difficulty: 2 };
	expect((await db.from('items').insert([{ ...base, title: 'Label me', priority: 1 }, { ...base, title: 'Another one', priority: 2 }])).error).toBeNull();
	await page.goto('/board');
	await page.getByRole('region', { name: 'To do' }).getByText('Label me').click();
	const panel = page.getByRole('complementary', { name: 'Label me' });
	await panel.getByRole('button', { name: 'Add a label' }).click();
	const menu = page.getByRole('listbox', { name: 'Add a label' });
	await expect(menu).toBeVisible();
	await page.keyboard.press('ArrowDown'); // walks the menu, not the board
	await page.keyboard.press('c'); // jumps to "Assignment", is not "new ticket"
	await expect(panel).toBeVisible();
	await page.keyboard.press('Escape'); // closes the menu only
	await expect(menu).toBeHidden();
	await expect(panel).toBeVisible();
	await expect(page.getByRole('complementary', { name: 'New ticket' })).toHaveCount(0);
});

// The server returns at most 1000 rows a request. An edited row moves to the end of the table, so on a board
// of more than 1000 tickets an edited one dropped out of what loaded, and its panel closed.
test('a ticket edited on a board of more than 1000 tickets stays on it', async ({ account: { page, db } }) => {
	const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
	const later = new Date(Date.now() + 9 * 86_400_000).toISOString();
	const rows = [{ title: 'Edit me', due_at: soon, est_minutes: 30, difficulty: 2, notes: 'seed' }, ...Array.from({ length: 1010 }, (_, i) => ({ title: `Filler ${i}`, due_at: later, est_minutes: 30, difficulty: 2 }))];
	for (let i = 0; i < rows.length; i += 200) expect((await db.from('items').insert(rows.slice(i, i + 200))).error).toBeNull();
	await page.goto('/board');
	await page.getByRole('region', { name: 'To do' }).getByText('Edit me').click();
	const panel = page.getByRole('complementary', { name: 'Edit me' });
	await panel.getByLabel('Notes').fill('seed and a longer description');
	await panel.getByLabel('Title').click(); // leaving the notes saves them
	await page.waitForTimeout(2500); // the save reaches the server and the board reloads
	await expect(panel).toBeVisible();
	await expect(page.getByRole('region', { name: 'To do' }).getByText('Edit me')).toBeVisible();
	// and the next visit still loads it, with every one of the 1011 tickets
	await page.reload();
	await expect(page.getByRole('region', { name: 'To do' }).getByText('Edit me')).toBeVisible();
	expect(await page.evaluate(async () => (await import('/src/lib/state/data.svelte.ts')).data.items.length)).toBe(1011);
});

// The detailed card (D1 on the board-cards decision page): a Description block, one row of tags then +N, and a wait
// as the red lock beside the date; a simple card that is selected opens up the same way.
test('a detailed card: its description, two tags then +N, and a wait as the lock by the date', async ({ account: { page, db } }) => {
	await page.addInitScript(() => localStorage.setItem('board', JSON.stringify({ detailed: true })));
	const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
	const base = { due_at: due, est_minutes: 30, difficulty: 2 };
	const made = await db.from('items').insert([{ ...base, title: 'Written up', notes: 'The whole plan' }, { ...base, title: 'Bare one' }, { ...base, title: 'Held back' }]).select('id, title');
	const id = (t: string) => made.data!.find((r) => r.title === t)!.id;
	const long = 'Reading group, second term';
	// an item's labels load in label id order, so the ids are made to sort as `order` does
	const order = ['Alpha', long, 'Gamma', 'Beta'];
	const labels = await db.from('labels').insert(order.map((name, i) => ({ id: i + crypto.randomUUID().slice(1), name, color: '#6E8BFF' }))).select('id, name');
	expect(labels.error).toBeNull();
	const byName = (n: string) => labels.data!.find((l) => l.name === n)!.id;
	expect((await db.from('item_labels').insert(order.map((n) => ({ item_id: id('Written up'), label_id: byName(n) })))).error).toBeNull();
	expect((await db.from('deps').insert({ item_id: id('Held back'), on_item: id('Bare one') })).error).toBeNull();
	await page.goto('/board');
	const todo = page.getByRole('region', { name: 'To do' });
	const tip = page.getByRole('tooltip').filter({ visible: true });

	const written = todo.locator('.tk', { hasText: 'Written up' });
	await expect(written.getByText('Description')).toBeVisible();
	await expect(written.getByText('The whole plan')).toBeVisible();
	await expect(todo.locator('.tk', { hasText: 'Bare one' }).getByText('No description')).toBeVisible();
	// two tags, then +2 whose tooltip names the rest
	await expect(written.locator('.tags .lb')).toHaveCount(2);
	await written.getByText('+2').hover();
	await expect(tip).toHaveText(/Gamma, Beta/);
	// a long name ends in an ellipsis, and its tooltip has all of it
	await page.mouse.move(5, 5);
	await expect(tip).toHaveCount(0);
	const longChip = written.locator('.lb', { hasText: 'Reading group' });
	expect(await longChip.locator('.nm').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
	await longChip.hover();
	await expect(tip.filter({ hasText: long })).toBeVisible();
	// waiting: the lock sits by the date, and the written wait chip is the simple card's
	const held = todo.locator('.tk', { hasText: 'Held back' });
	await expect(held.locator('.when .lock')).toBeVisible();
	await expect(held.locator('.wait')).toHaveCount(0);
});

test('a simple card opens up to its details while it is selected', async ({ account: { page, db } }) => {
	const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
	expect((await db.from('items').insert([{ title: 'Pick me', notes: 'Inside', due_at: due, est_minutes: 30, difficulty: 2 }, { title: 'Not me', due_at: due, est_minutes: 30, difficulty: 2 }])).error).toBeNull();
	await page.goto('/board');
	const todo = page.getByRole('region', { name: 'To do' });
	await expect(todo.locator('.tk', { hasText: 'Pick me' }).getByText('Description')).toHaveCount(0);
	await todo.getByText('Pick me').click();
	await expect(todo.locator('.tk', { hasText: 'Pick me' }).getByText('Description')).toBeVisible();
	await expect(todo.locator('.tk', { hasText: 'Not me' }).getByText('Description')).toHaveCount(0);
});
