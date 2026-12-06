import { test, expect, addFirstItem } from './fixtures.js';
import type { Page } from '@playwright/test';
import { CARD_IDS, shape } from '../src/lib/components/dashboard/cards.js';

// Every card, at the smallest, the usual and the largest size it allows, has to hold what it shows: no
// scrollbar, nothing cut (a list folds behind "View more" instead), and a fresh page fits one screen.

const clipped = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll<HTMLElement>('[data-card]')]
			.map((t) => {
				const card = t.querySelector<HTMLElement>('.body > *')!;
				const own = card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1;
				const bars = [t, ...t.querySelectorAll<HTMLElement>('*')].filter((e) => {
					if (!e.checkVisibility()) return false; // a closed panel (the formats guide) is not on the page
					const o = getComputedStyle(e).overflowY;
					return (o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1;
				});
				return own || bars.length ? t.dataset.card : '';
			})
			.filter(Boolean)
	);

test('a fresh Today fits one screen, with no scrollbar in any card', async ({ account: { page, db } }) => {
	await addFirstItem(page, 'Warm-up');
	// the fixture starts accounts with every card on; this is about the layout a real new account gets
	const { data } = await db.auth.getUser();
	await db.from('layouts').delete().eq('user_id', data.user!.id);
	await page.reload();
	await expect(page.locator('[data-card="today"]')).toBeVisible();
	for (const [width, height] of [
		[1280, 900],
		[1440, 900],
		[1920, 1080]
	]) {
		await page.setViewportSize({ width, height });
		await page.waitForTimeout(400);
		const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
		expect(over, `${width}x${height}: page taller than the window by`).toBeLessThanOrEqual(0);
		expect(await clipped(page), `${width}x${height}`).toEqual([]);
	}
});

for (const which of ['min', 'def', 'max'] as const) {
	test(`every card at its ${which} size holds its content`, async ({ account: { page, db } }) => {
		await addFirstItem(page, 'Warm-up');
		const { data } = await db.auth.getUser();
		const pick = (r: [number, number], d: number) => (which === 'min' ? r[0] : which === 'max' ? r[1] : d);
		const desktop = CARD_IDS.map((id) => {
			const sh = shape(id, 'desktop');
			return { id, w: pick(sh.w, sh.def.w), h: pick(sh.h, sh.def.h) };
		});
		const saved = await db.from('layouts').upsert({ user_id: data.user!.id, desktop });
		expect(saved.error?.message ?? '').toBe('');
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.reload();
		await expect(page.locator('[data-card]')).toHaveCount(CARD_IDS.length);
		await page.waitForTimeout(500);
		expect(await clipped(page)).toEqual([]);
	});
}

test('a long list folds behind View more, which keeps the tile its size and scrolls the rest in it, and View less cuts it again', async ({ account: { page, db } }) => {
	const p = { id: crypto.randomUUID(), code: 'LONG', name: 'Long' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
	const items = Array.from({ length: 12 }, (_, i) => ({ project_id: p.id, title: `Card ${i + 1}`, due_at: due, est_minutes: 30, difficulty: 2 }));
	expect((await db.from('items').insert(items)).error).toBeNull();
	const { data } = await db.auth.getUser();
	await db.from('layouts').delete().eq('user_id', data.user!.id);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.reload();
	const tile = page.locator('[data-card="track"]');
	await expect(tile.getByRole('listitem').first()).toBeVisible();
	const height = () => tile.evaluate((e) => e.getBoundingClientRect().height);
	const closed = await height();
	expect(await clipped(page)).toEqual([]); // cut, not scrolling
	const scrolls = () => tile.locator('.clip').evaluate((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY === 'auto');
	expect(await scrolls()).toBe(false);
	await tile.getByRole('button', { name: 'View more' }).click();
	expect(await scrolls()).toBe(true);
	await expect(tile.getByRole('listitem')).toHaveCount(12);
	expect(await height()).toBe(closed); // the tile does not grow, and nothing around it moves
	await tile.locator('.clip').evaluate((e) => e.scrollTo(0, e.scrollHeight));
	await expect(tile.getByRole('listitem').last()).toBeInViewport();
	await tile.getByRole('button', { name: 'View less' }).click();
	expect(await scrolls()).toBe(false);
	expect(await height()).toBe(closed);
});
