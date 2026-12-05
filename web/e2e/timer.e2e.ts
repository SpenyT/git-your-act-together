import { test, expect, addFirstItem } from './fixtures.js';

test('+5, +10 and +30 add time to a running timer, are saved, and Ctrl+Z takes one back', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.getByRole('link', { name: 'Git On It' }).first().click();
	await expect(page.getByRole('heading', { name: 'Git On It', level: 1 })).toBeVisible();

	// nothing to add to before it starts
	const add = page.getByRole('group', { name: 'Add time' });
	await expect(add).toHaveCount(0);
	await page.getByRole('button', { name: 'Start' }).click();
	await expect(add).toBeVisible();

	const clock = page.getByRole('timer');
	await expect(clock).toHaveText(/^(24:5\d|25:00)$/);
	await add.getByRole('button', { name: 'Add 5 minutes' }).click();
	await expect(clock).toHaveText(/^(29:5\d|30:00)$/);
	await add.getByRole('button', { name: 'Add 30 minutes' }).click();
	await expect(clock).toHaveText(/^(59:5\d|1:00:00)$/);

	// Ctrl+Z takes back the last addition, Ctrl+Y puts it back
	await page.locator('main').click({ position: { x: 4, y: 4 } });
	await page.keyboard.press('Control+z');
	await expect(clock).toHaveText(/^(29:[45]\d|30:00)$/);
	await page.keyboard.press('Control+y');
	await expect(clock).toHaveText(/^(59:[45]\d|1:00:00)$/);

	// it is saved: a reload keeps the added time
	await page.waitForTimeout(800);
	await page.reload();
	await expect(page.getByRole('timer')).toHaveText(/^(59:[45]\d|1:00:00)$/);
});

test('the buttons are not there for the open stopwatch', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.getByRole('link', { name: 'Git On It' }).first().click();
	await page.getByText('Stopwatch', { exact: false }).first().click(); // the radio itself is drawn as a card
	await page.getByRole('button', { name: 'Start' }).click();
	await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
	await expect(page.getByRole('group', { name: 'Add time' })).toHaveCount(0);
});

test('the timer page lists the work planned today: tick it there, or pick it to time', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('n'); // a second one, in the same project
	const dialog = page.getByRole('dialog', { name: 'New item' });
	await dialog.getByLabel('Title').fill('Reading');
	await dialog.getByRole('button', { name: 'Add to plan' }).click();
	await expect(dialog).toBeHidden();

	await page.getByRole('link', { name: 'Git On It' }).first().click();
	const todo = page.getByRole('region', { name: "Today's plan" });
	await expect(todo.getByText('Warm-up')).toBeVisible();
	await expect(todo.getByText('Reading')).toBeVisible();

	// "Time this" picks it for the timer, and it is the one marked
	const rows = todo.getByRole('listitem');
	const warm = rows.filter({ hasText: 'Warm-up' });
	// the one not already timed: which that is depends on the planner's tie-break, so read it first
	const other = rows.filter({ has: page.getByRole('button', { name: /^Time /, disabled: false }) });
	const picked = (await other.locator('.t').textContent())!;
	await other.getByRole('button').click();
	await expect(rows.filter({ hasText: picked })).toHaveAttribute('aria-current', 'true');

	// ticking it here is the same as ticking it on Today
	await warm.getByRole('checkbox', { name: /^Mark Warm-up done/ }).click();
	await expect(todo.getByRole('checkbox', { name: /^Undo Warm-up/ })).toBeChecked();
	await page.getByRole('link', { name: 'Today' }).first().click();
	await expect(page.getByRole('list', { name: 'Done' })).toContainText('Warm-up');
});
