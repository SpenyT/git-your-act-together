import { test, expect, addFirstItem } from './fixtures.js';
import { watchSaves } from './saves.js';

const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });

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

// The ticked row used to keep its place in the card while it flew to Done, so the card grew by a
// row and then snapped back. It should only ever move from its old height to its new one.
test('ticking a row does not make the card grow and snap back', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const today = page.getByRole('region', { name: "Today's plan" });
	await expect(today.getByRole('checkbox', { name: /Mark Warm-up done/ })).toBeVisible();
	await page.waitForTimeout(1800); // the entrance motion is over
	const card = today.locator('xpath=..');
	const samples = card.evaluate(
		(el) =>
			new Promise<number[]>((done) => {
				const out: number[] = [];
				const t0 = performance.now();
				const tick = () => {
					out.push(el.getBoundingClientRect().height);
					if (performance.now() - t0 < 1000) requestAnimationFrame(tick);
					else done(out);
				};
				tick();
			})
	);
	await today.getByRole('checkbox', { name: /Mark Warm-up done/ }).click();
	const h = await samples;
	expect(Math.max(...h)).toBeLessThanOrEqual(Math.max(h[0], h[h.length - 1]) + 2);
	expect(h[0]).not.toBeCloseTo(h[h.length - 1], 0); // it did change, and by gliding
});

test('the study year shows the time logged today', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const today = page.getByRole('region', { name: "Today's plan" });
	const year = page.getByRole('region', { name: 'Study year' });
	await expect(year.getByRole('img', { name: /^Study time per day in \d{4}$/ })).toBeVisible();
	await expect(year.getByText(/^0m on 0 days/)).toBeVisible();
	await today.getByRole('checkbox', { name: /Mark Warm-up done/ }).click();
	await expect(year).toContainText('on 1 day');
	await expect(year).toContainText('1-day streak');
	await expect(year.getByRole('button', { name: 'Next year' })).toBeDisabled();
});
