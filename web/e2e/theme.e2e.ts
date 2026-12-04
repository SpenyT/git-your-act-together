import { test, expect } from './fixtures.js';

// Both switches use the bubble at the bottom-left corner: to light it grows out of the corner (the new
// page is clipped), to dark it is the same bubble played backwards (the old page shrinks into it).
test('switching theme: to light the bubble grows from the bottom-left corner, to dark it shrinks back into it', async ({ signedIn: page }) => {
	const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
	const toggle = async () => {
		await page.evaluate(() => {
			const w = window as unknown as { __seen: { pseudo: string; from: string; to: string; easing: string; duration: number; fill: string }[]; __t: number };
			w.__seen = [];
			w.__t = window.setInterval(() => {
				for (const a of document.getAnimations()) {
					const e = a.effect as KeyframeEffect | null;
					const pseudo = e?.pseudoElement;
					if (!pseudo?.includes('(root)')) continue;
					const k = e!.getKeyframes().filter((f) => f.clipPath);
					if (k.length >= 2 && !w.__seen.some((s) => s.pseudo === pseudo)) w.__seen.push({ pseudo, from: String(k[0].clipPath), to: String(k[k.length - 1].clipPath), easing: String(e!.getTiming().easing), duration: Number(e!.getTiming().duration), fill: String(e!.getTiming().fill) });
				}
			}, 10);
		});
		// the menu stays open after a choice, and its button would close it again
		if (!(await page.locator('#account:popover-open').count())) await page.locator('[popovertarget="account"]:visible').click();
		await page.locator('#account').getByRole('button', { name: /(Light|Dark) mode/ }).click();
		await page.waitForTimeout(800);
		return page.evaluate(() => {
			const w = window as unknown as { __seen: { pseudo: string; from: string; to: string; easing: string; duration: number; fill: string }[]; __t: number };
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
	// it ends just past the bottom-left corner, off screen, so its slow ending is never a dot left in the corner
	const end = /^circle\(0px at (-\d+)px (\d+)px\)$/.exec(shrink[0].to);
	expect(end, shrink[0].to).toBeTruthy();
	const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
	const [x, y] = [Number(end![1]), Number(end![2])];
	expect(-x).toBeGreaterThan(Math.hypot(w, h) * 0.01); // off screen (it ends 1.5% of the diagonal past the corner)
	expect(y - h).toBe(-x); // as far below the corner as left of it
	// and it starts from the same centre, big enough to cover the whole page (out to the top-right corner)
	const start = /^circle\(([\d.]+)px at (-\d+)px (\d+)px\)$/.exec(shrink[0].from);
	expect(start, shrink[0].from).toBeTruthy();
	expect([Number(start![2]), Number(start![3])]).toEqual([x, y]);
	expect(Number(start![1])).toBeGreaterThanOrEqual(Math.hypot(w - x, y) - 1);
	// both ways take the same time and the same curve: quick at first, then slowing down
	expect([shrink[0].duration, shrink[0].easing]).toEqual([grow[0].duration, grow[0].easing]);
	expect(grow[0].easing).toBe('cubic-bezier(0.16, 1, 0.3, 1)');
	// the shrinking light page stays shrunk to the end, or it flashes back in whole for a frame
	expect(shrink[0].fill).toBe('forwards');
});

// The language row in the account menu is not highlighted like a chosen item; it looks like the rows around it.
test('the language row in the account menu is as plain as Settings and Sign out', async ({ signedIn: page }) => {
	await page.locator('[popovertarget="account"]:visible').click();
	const row = page.locator('#account').getByRole('button', { name: /English/ });
	const plain = page.locator('#account').getByRole('button', { name: 'Sign out' });
	const bg = (l: typeof row) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
	await expect.poll(() => bg(row)).toBe(await bg(plain));
	await row.hover();
	await expect.poll(() => bg(row)).not.toBe('rgba(0, 0, 0, 0)'); // it still shows hover
});
