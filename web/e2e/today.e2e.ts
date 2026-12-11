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

// The card is a tile of a fixed height, so ticking a row moves rows inside it and never makes the
// card (or what is under it) grow, snap back or jump.
test('ticking a row does not change the size of the card', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const today = page.getByRole('region', { name: "Today's plan" });
	await expect(today.getByRole('checkbox', { name: /Mark Warm-up done/ })).toBeVisible();
	await page.waitForTimeout(1800); // the entrance motion is over
	const samples = today.evaluate(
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
	expect(Math.max(...h) - Math.min(...h)).toBeLessThanOrEqual(1);
});

test('the study year shows the time logged today', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const today = page.getByRole('region', { name: "Today's plan" });
	const year = page.getByRole('region', { name: 'Study year' });
	await expect(year.getByRole('group', { name: /^Study time per day in \d{4}$/ })).toBeVisible();
	await expect(year.getByText(/^0m on 0 days/)).toBeVisible();
	await today.getByRole('checkbox', { name: /Mark Warm-up done/ }).click();
	await expect(year).toContainText('on 1 day');
	await expect(year).toContainText('1-day streak');
	await expect(year.getByRole('button', { name: 'Next year' })).toBeDisabled();
});

// A tab left open and visible over midnight kept planning for yesterday: the day was only read when data loaded.
test('the page moves to the next day at midnight without a reload', async ({ signedIn: page }) => {
	const now = new Date();
	await page.clock.install({ time: now });
	// live sync stays silent: under a fake clock its heartbeat would time out and the reconnect reload the data, which a
	// steady connection never does
	await page.routeWebSocket(/realtime/, () => {});
	await page.reload();
	const fmt = (d: Date) => d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' });
	await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false'); // the server's answer is in, not only the last visit's copy
	await expect(page.locator('.date')).toHaveText(fmt(now));
	const midnight = new Date(now);
	midnight.setHours(24, 0, 0, 0);
	// the clock jumps to a second before midnight without running the timers in between, then runs one minute
	await page.clock.setSystemTime(midnight.getTime() - 1000);
	await page.clock.runFor(61_000);
	await expect(page.locator('.date')).toHaveText(fmt(midnight));
});
