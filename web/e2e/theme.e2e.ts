import { test, expect } from './fixtures.js';

// Both switches use the bubble at the bottom-left corner: to light it grows out of the corner (the new
// page is clipped), to dark it is the same bubble played backwards (the old page shrinks into it).
test('switching theme: to light the bubble grows from the bottom-left corner, to dark it shrinks back into it', async ({ signedIn: page }) => {
	const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
	const toggle = async () => {
		await page.evaluate(() => {
			const w = window as unknown as { __seen: { pseudo: string; from: string; to: string }[]; __t: number };
			w.__seen = [];
			w.__t = window.setInterval(() => {
				for (const a of document.getAnimations()) {
					const e = a.effect as KeyframeEffect | null;
					const pseudo = e?.pseudoElement;
					if (!pseudo?.includes('(root)')) continue;
					const k = e!.getKeyframes().filter((f) => f.clipPath);
					if (k.length >= 2 && !w.__seen.some((s) => s.pseudo === pseudo)) w.__seen.push({ pseudo, from: String(k[0].clipPath), to: String(k[k.length - 1].clipPath) });
				}
			}, 10);
		});
		// the menu stays open after a choice, and its button would close it again
		if (!(await page.locator('#account:popover-open').count())) await page.locator('[popovertarget="account"]:visible').click();
		await page.locator('#account').getByRole('button', { name: /(Light|Dark) mode/ }).click();
		await page.waitForTimeout(800);
		return page.evaluate(() => {
			const w = window as unknown as { __seen: { pseudo: string; from: string; to: string }[]; __t: number };
			clearInterval(w.__t);
			return w.__seen;
		});
	};

	if ((await theme()) === 'light') await toggle(); // start from dark
	await expect.poll(theme).toBe('dark');
	const grow = await toggle();
	await expect.poll(theme).toBe('light');
	expect(grow).toHaveLength(1);
	expect(grow[0].pseudo).toBe('::view-transition-new(root)');
	expect(grow[0].from).toMatch(/^circle\(0px at 0px \d+px\)$/);
	expect(grow[0].to).toMatch(/^circle\([\d.]+px at 0px \d+px\)$/);

	const shrink = await toggle();
	await expect.poll(theme).toBe('dark');
	expect(shrink).toHaveLength(1);
	expect(shrink[0].pseudo).toBe('::view-transition-old(root)');
	expect(shrink[0].from).toMatch(/^circle\([\d.]+px at 0px \d+px\)$/);
	expect(shrink[0].to).toMatch(/^circle\(0px at 0px \d+px\)$/); // it ends in the bottom-left corner
});
