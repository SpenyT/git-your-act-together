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

// The bare domain is what most visitors type. The app's own guard would send them to /welcome only
// after downloading the whole app shell, so the saved-session check in theme.js does it up front: a
// second document request for /welcome, rather than a client-side redirect inside the first page.
test('a signed-out visit to / goes to the landing page before the app loads', async ({ page }) => {
	const documents: string[] = [];
	page.on('request', (r) => r.isNavigationRequest() && documents.push(new URL(r.url()).pathname));
	await page.goto('/');
	await expect(page).toHaveURL(/\/welcome$/);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	expect(documents).toEqual(['/', '/welcome']);
});

// The landing demo is a fixed 640px stage scaled to its column. It used to be scaled by JavaScript,
// so it painted at full size and shrank once the app loaded. CSS does it now: it fits, and no script
// sets a size on it.
test('the landing demo is sized by CSS and fits its column', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto('/welcome');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	const frame = page.locator('.frame');
	await expect(frame).not.toHaveAttribute('style', /--(s|fit)/);
	const [f, scene] = await Promise.all([frame.boundingBox(), page.locator('.scene').boundingBox()]);
	expect(f && scene && scene.width <= f.width + 1).toBe(true);
});

// The tools for rearranging Today (drag, resize, the add tray) are only needed by people who press
// Edit, so their code is fetched then and not with the page.
test('the layout tools are fetched when Edit is pressed, not before', async ({ signedIn: page }) => {
	const tools: string[] = [];
	page.on('request', (r) => /TileChrome|LayoutBar/.test(r.url()) && tools.push(r.url()));
	await expect(page.locator('[data-card="today"]')).toBeVisible();
	await page.waitForLoadState('networkidle');
	expect(tools, 'not fetched with Today').toEqual([]);
	await page.getByRole('button', { name: 'Edit layout' }).click();
	await expect(page.getByRole('group', { name: /^Today's plan, / })).toBeVisible();
	expect(tools.length).toBeGreaterThan(0);
});

test('dragging a card across Today keeps every frame under a long task (50 ms)', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 2000 });
	await page.getByRole('button', { name: 'Edit layout' }).click();
	await expect(page.getByRole('group', { name: /^Study year, / })).toBeVisible();
	await page.evaluate(() => {
		const w = window as unknown as { long: number[] };
		w.long = [];
		new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push(e.duration))).observe({ type: 'longtask' });
	});
	const g = (await page.locator('[data-card="year"] .grip').boundingBox())!;
	const t = (await page.locator('[data-card="commit"]').boundingBox())!;
	await page.mouse.move(g.x + 20, g.y + 10);
	await page.mouse.down();
	await page.mouse.move(t.x + 100, t.y + 60, { steps: 40 });
	await page.mouse.up();
	await page.waitForTimeout(400);
	const long = await page.evaluate(() => (window as unknown as { long: number[] }).long);
	expect(Math.max(0, ...long), 'longest task while dragging').toBeLessThan(50);
});
