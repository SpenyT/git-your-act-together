import { test, expect, addFirstItem } from './fixtures.js';
import type { Page } from '@playwright/test';
import { CARD_IDS, shape } from '../src/lib/components/dashboard/cards.js';

const order = (page: Page) => page.locator('[data-card]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.card));
// [columns, rows] as "span N". The grid's rows are 8px, and a card row is 7 of them (a 40px row and a 16px gap).
const span = (page: Page, id: string) =>
	page.locator(`[data-card="${id}"]`).evaluate((e) => {
		const el = e as HTMLElement;
		const rows = Number(el.style.gridRowStart.replace('span ', '')) / 7;
		return [el.style.gridColumnStart, `span ${Number.isInteger(rows) ? rows : Math.ceil(rows)}`];
	});
const edit = async (page: Page) => {
	await page.getByRole('button', { name: 'Edit layout' }).click();
	// the editing tools are a lazy chunk: the first time, the dev server has to compile it
	await expect(page.getByRole('region', { name: 'Arranging Today' })).toBeVisible({ timeout: 20_000 });
};
const done = (page: Page) => page.getByRole('region', { name: 'Arranging Today' }).getByRole('button', { name: 'Done' }).click();

test('a card can be removed, stays removed after a reload, and comes back from the tray', async ({ signedIn: page }) => {
	await expect(page.getByRole('region', { name: 'Study year' })).toBeVisible();
	await edit(page);
	await page.getByRole('button', { name: 'Remove Study year' }).click();
	await expect(page.locator('[data-card="year"]')).toHaveCount(0);
	await done(page);
	await expect(page.getByRole('region', { name: 'Study year' })).toHaveCount(0);

	await page.waitForTimeout(500);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await expect(page.locator('[data-card="today"]')).toBeVisible();
	await expect(page.locator('[data-card="year"]')).toHaveCount(0);

	await edit(page);
	await page.getByRole('group', { name: 'Add a card' }).getByRole('button', { name: 'Study year' }).click();
	await expect(page.locator('[data-card="year"]')).toBeVisible();
	await done(page);
	await expect(page.getByRole('region', { name: 'Study year' })).toBeVisible();
});

test('arrow keys move a card and Shift with the arrows resizes it, inside its limits, and it is saved', async ({ signedIn: page }) => {
	await edit(page);
	const week = page.getByRole('group', { name: /^This week, 5 columns wide/ });
	await week.focus();
	await page.keyboard.press('Shift+ArrowRight');
	await expect(page.getByRole('group', { name: /^This week, 6 columns wide/ })).toBeFocused();
	for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight'); // the card stops at 8
	await expect(page.getByRole('group', { name: /^This week, 8 columns wide/ })).toBeFocused();
	expect(await span(page, 'week')).toEqual(['span 8', 'span 6']);

	const before = await order(page);
	await page.keyboard.press('ArrowLeft');
	const after = await order(page);
	expect(after.indexOf('week')).toBe(before.indexOf('week') - 1);
	await expect(page.getByRole('group', { name: /^This week/ })).toBeFocused(); // focus survives the move

	await done(page);
	await page.waitForTimeout(500);
	await page.reload();
	await expect(page.locator('[data-card="week"]')).toBeVisible();
	expect(await span(page, 'week')).toEqual(['span 8', 'span 6']);
	expect(await order(page)).toEqual(after);
});

test('dragging a card by its handle reorders the page, and Ctrl+Z puts it back', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 2000 }); // every card on screen, so the mouse can reach them all
	await page.setViewportSize({ width: 1280, height: 1000 });
	await edit(page);
	const start = await order(page);
	const grip = page.locator('[data-card="week"] .grip');
	const target = (await page.locator('[data-card="log"]').boundingBox())!;
	const from = (await grip.boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + 40, from.y - 40, { steps: 4 });
	await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
	await page.waitForTimeout(250);
	await page.mouse.up();
	const moved = await order(page);
	expect(moved.indexOf('week')).toBeLessThan(start.indexOf('week'));

	await page.keyboard.press('Control+z');
	await expect.poll(() => order(page)).toEqual(start);
});

test('Reset puts the default layout back, and Esc leaves edit mode', async ({ signedIn: page }) => {
	const start = await order(page);
	await edit(page);
	await page.getByRole('button', { name: 'Remove Courses' }).click();
	await page.getByRole('group', { name: /^Study year/ }).focus();
	await page.keyboard.press('Shift+ArrowDown'); // year can only be 4-6 rows
	await page.getByRole('region', { name: 'Arranging Today' }).getByRole('button', { name: 'Reset' }).click();
	expect(await order(page)).toEqual(start);
	expect(await span(page, 'year')).toEqual(['span 5', 'span 4']);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('region', { name: 'Arranging Today' })).toHaveCount(0);
});

test('a phone keeps its own layout, apart from the computer one', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(page.locator('[data-card="year"]')).toBeVisible();
	await edit(page);
	await page.getByRole('button', { name: 'Remove Study year' }).click();
	await done(page);
	await expect(page.locator('[data-card="year"]')).toHaveCount(0);
	await page.waitForTimeout(500);

	await page.setViewportSize({ width: 1280, height: 900 });
	await expect(page.locator('[data-card="year"]')).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(page.locator('[data-card="year"]')).toHaveCount(0);
});

test('E opens edit mode on Today, and Ctrl+K finds it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.locator('main').click({ position: { x: 4, y: 4 } });
	await page.keyboard.press('e');
	await expect(page.getByRole('region', { name: 'Arranging Today' })).toBeVisible({ timeout: 20_000 });
	await page.keyboard.press('Escape');
	await expect(page.getByRole('region', { name: 'Arranging Today' })).toHaveCount(0);

	await page.keyboard.press('Control+k');
	await page.getByRole('combobox', { name: /Search items/ }).fill('layout');
	await expect(page.getByRole('option', { name: /Edit layout/ })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('region', { name: 'Arranging Today' })).toBeVisible({ timeout: 20_000 });
});

test('with every card removed Today says so, and "git back to it" brings them all back', async ({ signedIn: page }) => {
	await edit(page);
	for (const name of ['Commit line', 'Git log', "Today's plan", 'This week', 'Deadlines', 'Courses', 'Next 4 weeks', 'Study year']) {
		await page.getByRole('button', { name: `Remove ${name}` }).click();
	}
	await expect(page.locator('[data-card]')).toHaveCount(0);
	await done(page);
	await expect(page.getByText("I see you're running away from your problems.")).toBeVisible();
	await page.getByRole('button', { name: 'git back to it' }).click();
	await expect(page.locator('[data-card]')).toHaveCount(8);
	await expect(page.getByText('running away')).toHaveCount(0);
});

test('opening the format guide pushes the cards under the commit line down, and editing the layout folds it', async ({ signedIn: page }) => {
	const card = page.locator('[data-card="commit"] .body > *');
	const below = page.locator('[data-card="today"]');
	const gap = async () => (await below.boundingBox())!.y - (await card.boundingBox())!.y - (await card.boundingBox())!.height;
	await expect(card).toBeVisible();
	await page.locator('details.formats summary').click();
	await expect.poll(gap).toBeGreaterThanOrEqual(0); // nothing sits under the open guide
	expect((await card.boundingBox())!.height).toBeGreaterThan(200);
	// ...and the gap is the grid's own 16px, not up to a whole row more
	const term = page.locator('[data-card="commit"] .term');
	const space = async () => (await below.boundingBox())!.y - (await term.boundingBox())!.y - (await term.boundingBox())!.height;
	await expect.poll(space).toBeGreaterThan(14);
	await expect.poll(space).toBeLessThan(18);

	await page.getByRole('button', { name: 'Edit layout' }).click();
	await expect(page.locator('details.formats')).not.toHaveAttribute('open', '');
	await expect.poll(async () => (await card.boundingBox())!.height).toBeLessThan(200);
	await expect.poll(space).toBeGreaterThan(14);
	await expect.poll(space).toBeLessThan(18);
});

// Sample a tile's width every frame while it is resized: a smooth resize has frames between the old
// and the new width, a snap has none.
test('a tile glides to its new width instead of jumping', async ({ signedIn: page }) => {
	await edit(page);
	await page.waitForTimeout(2000); // the first screen's own entrance (1.6 s) does not animate layout changes
	const week = page.getByRole('group', { name: /^This week, 5 columns wide/ });
	await week.focus();
	const samples = page.evaluate(
		() =>
			new Promise<number[]>((done) => {
				const el = document.querySelector('[data-card="week"]')!;
				const out: number[] = [];
				const t0 = performance.now();
				const tick = () => {
					out.push(el.getBoundingClientRect().width);
					if (performance.now() - t0 < 700) requestAnimationFrame(tick);
					else done(out);
				};
				tick();
			})
	);
	await page.waitForTimeout(100);
	await page.keyboard.press('Shift+ArrowRight');
	const widths = await samples;
	const [from, to] = [widths[0], widths.at(-1)!];
	expect(to).toBeGreaterThan(from + 20);
	expect(widths.some((w) => w > from + 5 && w < to - 5), 'a frame between the old and the new width').toBe(true);
});

test('clicking Formats quickly leaves the tile the size of what is shown, and selects no text', async ({ signedIn: page }) => {
	const summary = page.locator('details.formats summary');
	const card = page.locator('[data-card="commit"] .term');
	const below = page.locator('[data-card="today"]');
	await expect(summary).toBeVisible();
	await page.waitForTimeout(500);
	const folded = (await card.boundingBox())!.height;
	// Clicks that land while the previous open/fold animation is still running (the tile used to keep the
	// open height when the last one was missed), then a double click, which would select the word.
	let open = false;
	for (const wait of [30, 90, 150, 220, 300, 380, 60, 10, 250, 120, 40, 330, 180, 20]) {
		await summary.click();
		open = !open;
		await page.waitForTimeout(wait);
	}
	if (open) await summary.click();
	await summary.dblclick();
	await summary.dblclick();
	await expect(page.locator('details.formats')).not.toHaveAttribute('open', '');
	await expect.poll(async () => (await card.boundingBox())!.height).toBeLessThan(folded + 4);
	const space = async () => (await below.boundingBox())!.y - (await card.boundingBox())!.y - (await card.boundingBox())!.height;
	await expect.poll(space, { timeout: 3000 }).toBeLessThan(18);
	expect(await page.evaluate(() => String(getSelection()))).toBe('');
});

test('dragging the corner handle resizes a card with the mouse, in steps, and a short commit line cannot be made taller', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1400, height: 1400 });
	await edit(page);
	await page.waitForTimeout(500);
	const grid = (await page.locator('.tiles').boundingBox())!;
	const col = (grid.width - 16 * 11) / 12 + 16;
	const handle = (await page.locator('[data-card="week"] .resize').boundingBox())!;
	const x = handle.x + handle.width / 2;
	const y = handle.y + handle.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + col * 1.1, y, { steps: 6 });
	await page.mouse.move(x + col * 2.1, y, { steps: 6 });
	await page.mouse.up();
	// two columns wider (the tile also reflows upward as it widens, so its row count may shift a little)
	const [cols] = await span(page, 'week');
	expect(['span 7', 'span 8']).toContain(cols);

	// the commit line is two rows, and that is all it can be
	await page.getByRole('group', { name: /^Commit line/ }).focus();
	await page.keyboard.press('Shift+ArrowDown');
	await page.keyboard.press('Shift+ArrowDown');
	expect((await span(page, 'commit'))[1]).toBe('span 2');
});

// ---- Driven by the card list, so a new card or a new page using the same layout gets these for free ----

for (const id of CARD_IDS) {
	test(`${id}: it can be removed and put back, and Shift with the arrows stops at its limits`, async ({ signedIn: page }) => {
		await edit(page);
		const tile = page.locator(`[data-card="${id}"]`);
		const chrome = tile.locator('.chrome');
		const sh = shape(id, 'desktop');
		const size = async () => (await span(page, id)).map((s) => Number(s.replace('span ', '')));

		await chrome.focus();
		for (let i = 0; i < sh.w[1] + 2; i++) await page.keyboard.press('Shift+ArrowRight');
		expect((await size())[0]).toBe(sh.w[1]);
		for (let i = 0; i < sh.w[1] + 2; i++) await page.keyboard.press('Shift+ArrowLeft');
		expect((await size())[0]).toBe(sh.w[0]);
		for (let i = 0; i < sh.h[1] + 2; i++) await page.keyboard.press('Shift+ArrowDown');
		expect((await size())[1]).toBeGreaterThanOrEqual(sh.h[1]); // the commit line may be taller: it grows with its text
		for (let i = 0; i < sh.h[1] + 2; i++) await page.keyboard.press('Shift+ArrowUp');
		expect((await size())[1]).toBeGreaterThanOrEqual(sh.h[0]);

		await tile.getByRole('button', { name: /^Remove / }).click();
		await expect(tile).toHaveCount(0);
		await page.getByRole('group', { name: 'Add a card' }).getByRole('button').first().click();
		await expect(page.locator('[data-card]')).toHaveCount(CARD_IDS.length);
	});
}

test('a layout with junk in it still draws every card, inside its limits', async ({ unasked: { page, db } }) => {
	const { data } = await db.auth.getUser();
	const user_id = data.user!.id;
	await db.from('vault').insert({ user_id });
	const junk = [{ id: 'nope', w: 3, h: 3 }, { id: 'year', w: 999, h: -5 }, { id: 'year', w: 4, h: 4 }, 7, null, { id: 'week', w: 'wide', h: 2.6 }];
	const saved = await db.from('layouts').upsert({ user_id, desktop: junk, phone: [{ id: 'today', w: 50, h: 50 }] });
	expect(saved.error?.message ?? '').toBe(''); // the database accepts a list; the app must cope with what is in it
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await expect(page.locator('[data-card]')).toHaveCount(CARD_IDS.length);
	const [cols] = await span(page, 'year');
	expect(Number(cols.replace('span ', ''))).toBe(shape('year', 'desktop').w[1]);
});

test('the layout follows the account: a change made in one tab shows up in another without a reload', async ({ signedIn: page, context }) => {
	const other = await context.newPage();
	await other.goto(page.url());
	await expect(other.locator('[data-card="year"]')).toBeVisible();

	await edit(page);
	await page.getByRole('button', { name: 'Remove Study year' }).click();
	await done(page);
	await expect(other.locator('[data-card="year"]')).toHaveCount(0, { timeout: 10_000 });
});

test('the page offers no edit tools until asked, and leaving edit mode takes them away', async ({ signedIn: page }) => {
	await expect(page.getByRole('region', { name: 'Arranging Today' })).toHaveCount(0);
	await expect(page.locator('[data-card] .chrome')).toHaveCount(0);
	await edit(page);
	await expect(page.locator('[data-card] .chrome')).toHaveCount(CARD_IDS.length);
	await done(page);
	await expect(page.locator('[data-card] .chrome')).toHaveCount(0);
});

test('folding the format guide never lets the commit card cover the one below, and nothing is left at its bottom', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1500, height: 1200 });
	const summary = page.locator('details.formats summary');
	await expect(summary).toBeVisible();
	await page.waitForTimeout(800);
	await summary.click();
	await page.waitForTimeout(900);
	const gap = () =>
		page.evaluate(() => {
			const a = document.querySelector('[data-card="commit"] .term')!.getBoundingClientRect();
			const b = document.querySelector('[data-card="today"]')!.getBoundingClientRect();
			const d = document.querySelector('details.formats')!.getBoundingClientRect();
			return { between: b.top - a.bottom, inside: a.bottom - d.bottom };
		});
	const open = await gap();
	expect(open.between).toBeGreaterThan(14); // the grid's own 16px
	expect(open.between).toBeLessThan(20);
	expect(open.inside).toBeLessThan(24); // the card's padding, not a hole under the guide

	const frames = page.evaluate(
		() =>
			new Promise<number[]>((done) => {
				const out: number[] = [];
				const t0 = performance.now();
				const tick = () => {
					const a = document.querySelector('[data-card="commit"] .term')!.getBoundingClientRect();
					const b = document.querySelector('[data-card="today"]')!.getBoundingClientRect();
					out.push(b.top - a.bottom);
					if (performance.now() - t0 < 900) requestAnimationFrame(tick);
					else done(out);
				};
				tick();
			})
	);
	await summary.click();
	const between = await frames;
	expect(Math.min(...between), 'the card never overlaps the one below, in any frame').toBeGreaterThan(8);
	expect((await gap()).between).toBeLessThan(20);
});
