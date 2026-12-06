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

test('a form that is novalidate in its own markup keeps its own checking', async ({ signedIn: page }) => {
	await page.goto('/settings');
	await page.evaluate(() => {
		document.body.insertAdjacentHTML('beforeend', '<form id="own" novalidate style="position:fixed;top:0;left:0;z-index:99"><input id="ownIn" required><button>go</button></form>');
		document.getElementById('own')!.addEventListener('submit', (e) => (e.preventDefault(), ((window as unknown as { ownSubmit: boolean }).ownSubmit = true)));
	});
	await page.locator('#own button').click();
	expect(await page.evaluate(() => (window as unknown as { ownSubmit: boolean }).ownSubmit)).toBe(true);
	await expect(page.locator('#field-problem')).toBeHidden();
});

test('the login form explains an empty or malformed email under the field, not in a bubble over the button', async ({ page }) => {
	await page.goto('/login');
	const email = page.getByLabel('Email');
	await page.getByRole('button', { name: 'Continue with email' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'Enter your email to get a sign-in link.' })).toBeVisible();
	await expect(email).toBeFocused();
	await expect(email).toHaveAttribute('aria-invalid', 'true');
	await email.fill('spencer@');
	await expect(email).not.toHaveAttribute('aria-invalid', 'true'); // typing clears it
	await page.getByRole('button', { name: 'Continue with email' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'Enter a full address' })).toBeVisible();
	await expect(page.locator('#field-problem')).toBeHidden(); // the shared bubble leaves this form alone
});
