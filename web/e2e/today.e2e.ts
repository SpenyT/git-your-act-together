import { test, expect, addFirstItem } from './fixtures.js';
import { watchSaves } from './saves.js';

const line = (page: import('@playwright/test').Page) => page.getByRole('textbox', { name: /Commit a deadline/ });

test('work that waits on something is held back until you start it anyway', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Next" 1h after "Warm-up"');
	await line(page).press('Enter');

	// Warm-up is today's work; Next waits for it, so it isn't planned yet
	const today = page.getByRole('region', { name: "Today's plan" });
	await expect(today.getByRole('checkbox', { name: /Mark Warm-up done/ })).toBeVisible();
	await expect(today.getByRole('checkbox', { name: /Mark Next done/ })).toHaveCount(0);
	const waiting = today.getByRole('list', { name: 'Waiting on others' });
	await expect(waiting.getByText('Next')).toBeVisible();
	await expect(waiting.getByText('after Warm-up')).toBeVisible();

	// start it anyway: it joins today's plan and leaves the waiting list
	await waiting.getByRole('button', { name: 'Start anyway' }).click();
	await expect(today.getByRole('checkbox', { name: /Mark Next done/ })).toBeVisible();
	await expect(today.getByRole('list', { name: 'Waiting on others' })).toHaveCount(0);

	// and that survives a reload
	await saved();
	await page.reload();
	await expect(today.getByRole('checkbox', { name: /Mark Next done/ })).toBeVisible();
});

test('an item can be skipped for today, and put back', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');
	const today = page.getByRole('region', { name: "Today's plan" });
	await expect(today.getByRole('checkbox', { name: /Mark Warm-up done/ })).toBeVisible();

	await today.getByRole('button', { name: 'Skip Warm-up for today' }).click();
	await expect(today.getByRole('checkbox', { name: /Mark Warm-up done/ })).toHaveCount(0);
	const skipped = today.getByRole('list', { name: 'Skipped for today' });
	await expect(skipped.getByText('Warm-up')).toBeVisible();

	await saved();
	await page.reload();
	await expect(page.getByRole('region', { name: "Today's plan" }).getByRole('list', { name: 'Skipped for today' }).getByText('Warm-up')).toBeVisible();

	await page.getByRole('button', { name: 'Put back' }).click();
	await expect(page.getByRole('region', { name: "Today's plan" }).getByRole('checkbox', { name: /Mark Warm-up done/ })).toBeVisible();
});

// Ticking a row logs it. The item used to come straight back as today's first open row (it had
// minutes left and today had room), so it showed twice: under Done and still to do.
test('ticking a row moves it to Done and it does not come back today', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up'); // more work than one session, so it has minutes left after the tick
	const today = page.getByRole('region', { name: "Today's plan" });
	await today.getByRole('checkbox', { name: /Mark Warm-up done/ }).click();
	await expect(today.getByRole('list', { name: 'Done today' }).getByText('Warm-up')).toBeVisible();
	await expect(today.getByRole('checkbox', { name: /Mark Warm-up done/ })).toHaveCount(0);
});
