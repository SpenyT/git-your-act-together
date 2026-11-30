import { test, expect } from './fixtures.js';

// The item sheet must fit the screen: header and footer stay in view, and only the middle scrolls.
for (const [name, size] of [
	['a short desktop window', { width: 1280, height: 640 }],
	['a phone @phone', { width: 390, height: 700 }]
] as const) {
	test(`the item sheet keeps its header and buttons on screen and scrolls its middle, on ${name}`, async ({ signedIn: page }) => {
		await page.setViewportSize(size);
		await page.keyboard.press('n');
		const sheet = page.getByRole('dialog', { name: 'New item' });
		await expect(sheet).toBeVisible();
		// measure once it has finished sliding in
		await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));

		const box = async (sel: string) => (await sheet.locator(sel).boundingBox())!;
		const header = await box('header');
		const footer = await box('footer');
		const dialog = (await sheet.boundingBox())!;
		expect(header.y).toBeGreaterThanOrEqual(0);
		expect(footer.y + footer.height, 'the footer is inside the window').toBeLessThanOrEqual(size.height);
		expect(dialog.y + dialog.height).toBeLessThanOrEqual(size.height);
		await expect(sheet.getByRole('button', { name: 'Add to plan' })).toBeInViewport({ ratio: 1 });

		// the middle is what scrolls, and the last field can be reached
		const body = sheet.locator('.body');
		expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
		await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
		await expect(sheet.getByLabel('Notes')).toBeInViewport({ ratio: 1 });
		// header and footer did not move while the body scrolled
		expect((await box('header')).y).toBe(header.y);
		expect((await box('footer')).y).toBe(footer.y);
	});
}
