import { test, expect, addFirstItem, dayFromToday } from './fixtures.js';
import { watchSaves } from './saves.js';

test.use({ viewport: { width: 1600, height: 900 } });

const deadlines = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Deadlines' });

test('the board: a ticket with no date stays out of the planner, and moves by key and by drag', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');

	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();
	const todo = page.getByRole('region', { name: 'To do' });
	const doing = page.getByRole('region', { name: 'Doing' });
	const done = page.getByRole('region', { name: 'Done' });
	// a planner item is a ticket, above the line
	await expect(todo.locator('.zone.up').getByText('Warm-up')).toBeVisible();

	// C opens a blank ticket in the panel; with no date it lands below the line
	await page.keyboard.press('c');
	const draft = page.getByRole('complementary', { name: 'New ticket' });
	await draft.getByLabel('Title').fill('Ask the TA');
	await draft.getByRole('button', { name: 'Create ticket' }).click();
	await expect(todo.locator('.zone:not(.up)').getByText('Ask the TA')).toBeVisible();
	await expect(page.getByRole('complementary', { name: 'Ask the TA' })).toBeVisible();

	// it is not in the planner
	await page.keyboard.press('Escape');
	await page.keyboard.press('g');
	await page.keyboard.press('h');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await expect(deadlines(page).getByText('Warm-up')).toBeVisible();
	await expect(deadlines(page).getByText('Ask the TA')).toHaveCount(0);

	// keys: select it, then 2 sends it to Doing
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await todo.getByText('Ask the TA').click();
	await expect(page.getByRole('complementary', { name: 'Ask the TA' })).toBeVisible();
	await page.keyboard.press('2');
	await expect(doing.getByText('Ask the TA')).toBeVisible();
	// a date puts it in the planner
	await page.getByRole('complementary', { name: 'Ask the TA' }).getByLabel('Due').fill(dayFromToday(3));
	await expect(doing.locator('.zone.up').getByText('Ask the TA')).toBeVisible();

	// dragging a dated ticket below the line takes its date away; across a column sets its status
	await doing.locator('.zone.up').getByText('Ask the TA').dragTo(done.locator('.zone:not(.up)'));
	await expect(done.locator('.zone:not(.up)').getByText('Ask the TA')).toBeVisible();

	await saved();
	await page.reload();
	await expect(page.getByRole('region', { name: 'Done' }).locator('.zone:not(.up)').getByText('Ask the TA')).toBeVisible();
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
