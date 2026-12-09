import { test, expect } from './fixtures.js';

const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

test('the calendar shows the month, its load as bars, or an agenda, and remembers the choice', async ({ account: { page, db } }) => {
	const p = { id: crypto.randomUUID(), code: 'CAL', name: 'Calendar' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	expect((await db.from('items').insert({ project_id: p.id, title: 'Lab report', due_at: at(3), est_minutes: 120, difficulty: 2 })).error).toBeNull();
	await page.goto('/calendar');

	const views = page.getByRole('group', { name: 'View' });
	await expect(views.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('.cell .flag', { hasText: 'Lab report' })).toBeVisible();

	// load: the deadline sits in its week's lane, each day draws its sessions as bars
	await views.getByRole('button', { name: 'Load' }).click();
	await expect(page.locator('.lane .flag', { hasText: 'Lab report' })).toBeVisible();
	await expect(page.locator('.cell .bar').first()).toBeVisible();

	// agenda: a row per day, the deadline as a DUE row
	await views.getByRole('button', { name: 'Agenda' }).click();
	await expect(page.locator('.agenda .due-row', { hasText: 'Lab report' })).toBeVisible();

	await page.reload();
	await expect(views.getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true');
	await views.getByRole('button', { name: 'Load' }).click();
	await page.reload();
	await expect(views.getByRole('button', { name: 'Load' })).toHaveAttribute('aria-pressed', 'true');

	// someone who had picked "Detailed" before Load was a view of its own lands on Load
	await page.evaluate(() => localStorage.setItem('calendar', JSON.stringify({ view: 'month', detailed: true })));
	await page.reload();
	await expect(views.getByRole('button', { name: 'Load' })).toHaveAttribute('aria-pressed', 'true');
});

// On a laptop the month and its day rail fill the screen as one block: same height, centred, nothing spilling past the page.
test('the month and the day rail fill the screen together, and "Coming up" scrolls inside the rail', async ({ account: { page, db } }) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	const p = { id: crypto.randomUUID(), code: 'FIT', name: 'Fit' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	// four days with five deadlines each: more than the rail can list without scrolling
	const items = [2, 3, 4, 5].flatMap((d) => Array.from({ length: 5 }, (_, i) => ({ project_id: p.id, title: `Task ${d}-${i}`, due_at: at(d), est_minutes: 30, difficulty: 2 })));
	expect((await db.from('items').insert(items)).error).toBeNull();
	await page.goto('/calendar');
	await expect(page.locator('.coming .flag').first()).toBeVisible();

	const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
	const card = await box('.card.cal');
	const rail = await box('.card.panel');
	expect(Math.abs(card.y + card.height - (rail.y + rail.height))).toBeLessThanOrEqual(1);
	expect(Math.abs(card.y - rail.y)).toBeLessThanOrEqual(1);

	// centred: the gap above the page head equals the gap under the cards
	const head = await box('.page-head');
	expect(Math.abs(head.y - (1080 - (card.y + card.height)))).toBeLessThanOrEqual(2);

	// the page itself doesn't scroll; the list of coming days does
	expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= innerHeight)).toBe(true);
	expect(await page.locator('.coming').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);

	// switching to the load view keeps the card exactly where and as big as it was
	await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Load' }).click();
	await expect(page.locator('.cell .bar').first()).toBeVisible();
	const after = await box('.card.cal');
	for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(after[k] - card[k])).toBeLessThanOrEqual(1);
});

// The head: the title alone on its line, the view switch and filter under it on the left, Import and Export on the right.
test('the calendar head: the switches under the title on the left, Import and Export on the right', async ({ account: { page } }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/calendar');
	const box = async (l: import('@playwright/test').Locator) => (await l.boundingBox())!;
	const title = await box(page.getByRole('heading', { level: 1, name: 'Calendar' }));
	const views = await box(page.getByRole('group', { name: 'View' }));
	const filter = await box(page.getByRole('group', { name: 'Show projects' }));
	const exp = await box(page.getByRole('button', { name: 'Export .ics' }));
	const card = await box(page.locator('.card.cal'));
	const rail = await box(page.locator('.card.panel'));

	expect(views.y).toBeGreaterThanOrEqual(title.y + title.height);
	expect(Math.abs(views.x - title.x)).toBeLessThanOrEqual(1);
	expect(Math.abs(filter.y - views.y)).toBeLessThanOrEqual(4);
	expect(Math.abs(exp.x + exp.width - (rail.x + rail.width))).toBeLessThanOrEqual(1);
	expect(card.x).toBeLessThan(views.x + 1);
	await expect(page.locator('.page-head .sub')).toHaveCount(0);
});
