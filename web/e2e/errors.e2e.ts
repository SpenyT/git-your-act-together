import { test, expect, FIRST_PAGE } from './fixtures.js';

// An unknown address gets our own page (not SvelteKit's bare "404 Not Found"), in the visitor's language.
test('an address that matches no page shows the not-found page, with a way home', async ({ page }) => {
	await page.goto('/no-such-page');
	await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible();
	await expect(page.getByText('Error 404')).toBeVisible();
	await expect(page).toHaveTitle('Page not found · Git your act together');
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
	await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0); // reloading can't help here
	await page.getByRole('link', { name: 'Back to the start' }).click();
	await expect(page).toHaveURL(/\/welcome$/); // signed out: the start is the landing page
});

test('the not-found page follows the saved language', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('PARAGLIDE_LOCALE', 'fr'));
	await page.goto('/no-such-page');
	await expect(page.getByRole('heading', { name: 'Page introuvable', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Retour à l’accueil' })).toBeVisible();
});

// The planner is a separate download; if it can't load, the app must say so and offer a retry, not sit blank.
// The app's frame (nav) is already drawn by then, so it says so in place of the page instead of on a page of its own.
test('a signed-in visit whose planner fails to load says so in the page, and Reload recovers', async ({ signedIn: page }) => {
	let block = true;
	await page.route('**/*.wasm', (r) => (block ? r.abort() : r.continue()));
	await page.reload();
	// a reload starts the app again from cold (its modules, then the splash), so it gets the first page's time
	await expect(page.getByRole('main').getByText("This page couldn't load.")).toBeVisible(FIRST_PAGE);
	await expect(page.getByRole('navigation').first()).toBeVisible(); // the frame stays, so the visitor can still go elsewhere
	block = false;
	await page.getByRole('button', { name: 'Reload' }).click();
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible(FIRST_PAGE);
});
