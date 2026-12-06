import { test, expect } from './fixtures.js';

// A refused field says so in the app's own words, drawn by the app (validity.ts), not by the browser.

test('a blank required field is explained under the field, in the app language', async ({ signedIn: page }) => {
	await page.goto('/settings');
	const url = page.getByLabel('Or subscribe by address');
	await page.getByRole('button', { name: 'Subscribe' }).click();
	const say = page.getByRole('alert').filter({ hasText: 'Fill in this field.' });
	await expect(say).toBeVisible();
	await expect(url).toBeFocused();
	await expect(url).toHaveAttribute('aria-invalid', 'true');
	await expect(url).toHaveAttribute('aria-describedby', /field-problem/);

	await url.fill('not a web address');
	await page.getByRole('button', { name: 'Subscribe' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'starting with https://' })).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(page.locator('#field-problem')).toBeHidden();
	await expect(url).not.toHaveAttribute('aria-invalid', 'true');
});

test('in French the same refusal reads in French', async ({ signedIn: page }) => {
	await page.goto('/settings');
	await page.evaluate(() => localStorage.setItem('PARAGLIDE_LOCALE', 'fr'));
	await page.reload();
	await page.locator('form.subscribe button').click();
	await expect(page.locator('#field-problem')).toHaveText('Renseignez ce champ.');
});

test('a form is novalidate once the pointer reaches it, so the browser has no hover tip of its own for an invalid field', async ({ signedIn: page }) => {
	await page.goto('/settings');
	const form = page.locator('form.subscribe');
	await form.locator('input').hover();
	expect(await form.evaluate((f: HTMLFormElement) => f.noValidate)).toBe(true);
	await form.locator('button').click(); // still refused, by us
	await expect(page.locator('#field-problem')).toBeVisible();
});
