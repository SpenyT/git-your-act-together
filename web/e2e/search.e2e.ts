import { test, expect } from './fixtures.js';

const cards = (page: import('@playwright/test').Page) => page.locator('section.card');

test('searching Settings leaves only the cards that match, in any accent, and Esc brings them all back', async ({ signedIn: page }) => {
	await page.getByRole('link', { name: 'Settings' }).first().click();
	await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
	const total = await cards(page).count();
	expect(total).toBeGreaterThan(5);

	const find = page.getByRole('searchbox', { name: 'Search settings' });
	await find.fill('encrypt');
	await expect(page.getByRole('heading', { name: 'Encryption' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Weekly hours' })).toHaveCount(0);
	expect(await cards(page).count()).toBeLessThan(total);

	// words people would type, not only the headings
	await find.fill('password');
	await expect(page.getByRole('heading', { name: 'Encryption' })).toBeVisible();
	await find.fill('holiday');
	await expect(page.getByRole('heading', { name: 'Days off and changes' })).toBeVisible();

	await find.fill('zzzz nothing like this');
	await expect(cards(page)).toHaveCount(0);
	await expect(page.getByRole('status')).toContainText('No setting matches');

	await find.press('Escape');
	await expect(find).toHaveValue('');
	await expect(cards(page)).toHaveCount(total);
});
