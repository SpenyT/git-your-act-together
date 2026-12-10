import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures.js';

// The browser keeps the server's last answer (IndexedDB, as sent: sealed text stays sealed), so a visit shows the
// last data at once and swaps in the server's when it comes.

/** Everything in this browser's copy, as one string ('' when there is none). */
const stored = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<string>((done) => {
				const open = indexedDB.open('gyat-copy');
				open.onsuccess = () => {
					const db = open.result;
					if (!db.objectStoreNames.contains('copy')) return done('');
					const req = db.transaction('copy').objectStore('copy').getAll();
					req.onsuccess = () => done(req.result.length ? JSON.stringify(req.result) : '');
				};
			})
	);

test('a second visit shows the last data before the server answers, marked as updating, then the fresh data', async ({ account: { page, db } }) => {
	const id = crypto.randomUUID();
	expect((await db.from('projects').insert({ id, code: 'COPY 1', name: 'Kept course' })).error).toBeNull();
	await page.goto('/organize/projects');
	await expect(page.getByText('Kept course')).toBeVisible();
	const updating = page.locator('.side').getByText('Updating…');
	await expect(updating).toBeHidden();
	await expect.poll(() => stored(page)).toContain('Kept course'); // kept once the page is idle

	// the server's data answers are held back; meanwhile the project is renamed on the server
	const held: Route[] = [];
	let hold = true;
	await page.route('**/rest/v1/**', (r) => (hold ? void held.push(r) : r.continue()));
	expect((await db.from('projects').update({ name: 'Renamed course' }).eq('id', id)).error).toBeNull();
	await page.reload();
	await expect(page.getByText('Kept course')).toBeVisible();
	await expect(updating).toBeVisible();

	hold = false;
	for (const r of held) await r.continue();
	await expect(page.getByText('Renamed course')).toBeVisible();
	await expect(updating).toBeHidden();
});

test('signing out forgets the copy', async ({ account: { page, db } }) => {
	expect((await db.from('projects').insert({ id: crypto.randomUUID(), code: 'COPY 2', name: 'Forgotten course' })).error).toBeNull();
	await page.goto('/organize/projects');
	await expect(page.getByText('Forgotten course')).toBeVisible();
	await expect.poll(() => stored(page)).toContain('Forgotten course');
	await page.locator('[popovertarget="account"]:visible').click();
	await page.locator('#account').getByRole('button', { name: 'Sign out' }).click();
	await page.waitForURL('**/login');
	expect(await stored(page)).toBe('');
});
