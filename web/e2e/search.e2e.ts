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
	await expect(find).toBeFocused(); // the first Esc only clears
	await find.press('Escape'); // the second lets go of the box
	await expect(find).not.toBeFocused();
});

const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });
const box = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Search items/ });

test('Ctrl+K finds an item and opens it, goes to a page, and goes to a settings card', async ({ signedIn: page }) => {
	await page.keyboard.press('n');
	const dialog = page.getByRole('dialog', { name: 'New item' });
	await dialog.getByLabel('Title').fill('Organic chemistry lab');
	await dialog.getByLabel('Course code').fill('CHEM 201');
	await dialog.getByRole('button', { name: 'Add to plan' }).click();
	await expect(dialog).toBeHidden();

	// from the commit bar too: Ctrl+K means nothing in a text field, so it opens the search
	await line(page).focus();
	await page.keyboard.press('Control+k');
	await expect(box(page)).toBeFocused();
	await box(page).fill('organic');
	await expect(page.getByRole('option', { name: /Organic chemistry lab/ })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('dialog', { name: 'Edit item' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Edit item' })).toBeHidden(); // Ctrl+K means nothing inside a dialog

	// pages
	await page.keyboard.press('Control+k');
	await box(page).fill('timel');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'Timeline', level: 1 })).toBeVisible();

	// a settings card by something it is about, not its title
	await page.keyboard.press('Control+k');
	await box(page).fill('passphrase');
	await expect(page.getByRole('option', { name: 'Encryption' })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/settings#set-vault/);
	await expect(page.locator('#set-vault')).toBeInViewport();

	// courses filter the day, and nothing matching says so; Ctrl+K again closes it
	await page.keyboard.press('Control+k');
	await box(page).fill('chem');
	await page.getByRole('group', { name: 'Courses' }).getByRole('option').click();
	await expect(page).toHaveURL(/\?c=/);
	await page.keyboard.press('Control+k');
	await box(page).fill('zzzz nothing');
	await expect(page.getByRole('status')).toContainText('Nothing matches');
	await page.keyboard.press('Control+k');
	await expect(box(page)).toBeHidden();
});

test('the search code is not downloaded until it is asked for', async ({ signedIn: page }) => {
	// Chunk names are hashed in a build, so count scripts instead of looking for Search.svelte by name.
	let scripts = 0;
	page.on('request', (r) => r.resourceType() === 'script' && scripts++);
	await page.getByRole('link', { name: 'Timeline' }).first().click();
	await expect(page.getByRole('heading', { name: 'Timeline', level: 1 })).toBeVisible();
	await page.waitForLoadState('networkidle');
	const before = scripts;
	await page.keyboard.press('Control+k');
	await expect(box(page)).toBeVisible();
	expect(scripts, 'the first use fetches the search code').toBeGreaterThan(before);
});
