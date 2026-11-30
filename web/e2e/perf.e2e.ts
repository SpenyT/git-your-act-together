import { test, expect } from './fixtures.js';

// The WASM engine is a 300 KB download that only signed-in pages use. Public pages must not
// fetch it: it would block the one page that has to load fast for people who haven't signed in.
for (const path of ['/welcome', '/login']) {
	test(`${path} does not download the WASM engine`, async ({ page }) => {
		const wasm: string[] = [];
		page.on('request', (r) => r.url().endsWith('.wasm') && wasm.push(r.url()));
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await page.waitForLoadState('networkidle');
		expect(wasm, 'no WASM request on a public page').toEqual([]);
	});
}

test('signed-in pages still get the engine (the plan appears)', async ({ signedIn: page }) => {
	// signedIn waits for Today, which renders from the planner: it only works if the engine started
	await expect(page.getByRole('region', { name: "Today's plan" })).toBeVisible();
});
