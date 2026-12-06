import { test, expect, addFirstItem } from './fixtures.js';
import { watchSaves } from './saves.js';

test.use({ viewport: { width: 1600, height: 900 } });
const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });

test('a project that holds only items is one card on the board, and a waiting item says what it waits on', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h dec 18 @test101/labs');
	await line(page).press('Enter');
	await line(page).fill('"Lab 6" 1h dec 20 after "Lab 5" @test101/labs');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Lab 6')).toBeVisible();
	await saved();

	await page.getByRole('link', { name: 'Board' }).click();
	const card = page.getByRole('region', { name: /labs/ });
	await expect(card).toBeVisible();
	await expect(card.getByText('Lab 5', { exact: true })).toBeVisible();
	// inside its project's card an item does not repeat the project
	await expect(card.locator('.tk .who')).toHaveCount(0);
	// the waiting item names what it waits on, as a chip
	await expect(card.locator('.wait')).toHaveText(/after · Lab 5/);
	await page.getByRole('button', { name: 'Detailed' }).click();
});

test('on the timeline a waiting route is hatched until what it waits on is done, and its lock lights what it is tied to', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h dec 18 @test101/labs');
	await line(page).press('Enter');
	await line(page).fill('"Lab 6" 1h dec 20 after "Lab 5" @test101/labs');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Lab 6')).toBeVisible();
	await saved();

	await page.getByRole('link', { name: 'Timeline' }).click();
	await expect(page.locator('.track.waiting')).toHaveCount(1);
	await expect(page.locator('.track.waiting .wait').first()).toBeVisible();
	await expect(page.locator('.tl .label .br')).toHaveCount(0); // no bare sub-project chip
	const lock = page.getByRole('button', { name: /Waiting on Lab 5/ });
	await lock.hover();
	await expect(page.locator('.label.lit')).toHaveCount(2); // Lab 6 and Lab 5
	// and it shows what Lab 6 waits on, and that it is not done yet
	const reqs = page.getByRole('tooltip');
	await expect(reqs).toContainText('Waits on');
	await expect(reqs.getByRole('listitem')).toHaveText([/Lab 5\s*not done yet/]);
	// the list stays open when the pointer moves from the lock onto it
	const at = (await reqs.boundingBox())!;
	await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 8 });
	await page.waitForTimeout(400);
	await expect(reqs).toBeVisible();
	await page.mouse.move(5, 5);
	await expect(page.locator('.label.lit')).toHaveCount(0);
	await expect(reqs).toBeHidden();
	await lock.click(); // a click keeps what it is tied to lit, after the tip has gone
	await page.mouse.move(5, 5);
	await expect(page.locator('.label.lit')).toHaveCount(2);
	await expect(lock).toHaveAttribute('aria-pressed', 'true');
	await expect(reqs).toBeHidden();
});
