import type { Page, Request } from '@playwright/test';

/**
 * Call at the start of a test; the returned function waits until every write to the API has
 * finished. Changes show on screen at once and save in the background, one after another, so a
 * test that reloads right after a click has to wait for the saves a person's pause would allow.
 */
export function watchSaves(page: Page) {
	let open = 0;
	const isWrite = (r: Request) => r.url().includes('/rest/v1/') && r.method() !== 'GET';
	page.on('request', (r) => isWrite(r) && open++);
	page.on('requestfinished', (r) => isWrite(r) && open--);
	page.on('requestfailed', (r) => isWrite(r) && open--);
	return async () => {
		// quiet for a moment, since a queued save may not have been sent yet
		for (let quiet = 0; quiet < 3; ) {
			await page.waitForTimeout(150);
			quiet = open === 0 ? quiet + 1 : 0;
		}
	};
}
