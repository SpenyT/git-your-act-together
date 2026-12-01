import type { Browser, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addFirstItem, expect, test } from './fixtures';

const PASS = 'correct horse battery staple';
const today = (page: Page) => page.getByRole('heading', { name: 'Today', level: 1 });
const titles = async (db: SupabaseClient) => (await db.from('items').select('title')).data?.map((r) => r.title);

/** Turn encryption on from the first-sign-in question. Returns the recovery key. */
async function turnOn(page: Page) {
	await page.getByRole('button', { name: 'Add a passphrase' }).click();
	await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
	await page.getByLabel('Type it again').fill(PASS);
	await page.getByRole('button', { name: 'Create' }).click();
	const key = (await page.getByTestId('recovery-key').textContent())!.trim();
	await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled(); // not until they say they saved it
	await page.getByLabel("I've saved my recovery key").check();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(today(page)).toBeVisible();
	return key;
}

/** The same signed-in user in a browser that has no key: the session is copied, the unlocked key (IndexedDB) isn't. */
async function elsewhere(page: Page, browser: Browser) {
	const ctx = await browser.newContext({ storageState: await page.context().storageState() });
	const other = await ctx.newPage();
	await other.goto('/');
	return other;
}

test('skipping leaves the app working with plain text', async ({ unasked: { page, db } }) => {
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await expect(today(page)).toBeVisible();
	await addFirstItem(page, 'Plain essay');
	await expect.poll(() => titles(db)).toEqual(['Plain essay']);
});

test('turning it on stores text encrypted, and another browser needs the passphrase or the recovery key', async ({ unasked: { page, db }, browser }) => {
	const key = await turnOn(page);
	expect(key).toMatch(/^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/);
	await addFirstItem(page, 'Secret essay', 'SEC 101');
	await expect(page.getByText('Secret essay').first()).toBeVisible(); // it still reads normally here
	await expect.poll(() => titles(db)).toEqual([expect.stringMatching(/^e1\./)]); // but the server holds ciphertext
	expect((await db.from('courses').select('code, name')).data?.[0].code).toMatch(/^e1\./);

	// a browser without the key is asked for the passphrase
	const other = await elsewhere(page, browser);
	await expect(other.getByRole('heading', { name: 'Unlock your data' })).toBeVisible();
	await other.getByLabel('Passphrase').fill('definitely not the passphrase');
	await other.getByRole('button', { name: 'Unlock' }).click();
	await expect(other.getByText("That passphrase didn't work.")).toBeVisible();
	await other.getByLabel('Passphrase').fill(PASS);
	await other.getByRole('button', { name: 'Unlock' }).click();
	await expect(today(other)).toBeVisible();
	await expect(other.getByText('Secret essay').first()).toBeVisible();

	// and the recovery key opens it too, then offers a new passphrase
	const third = await elsewhere(page, browser);
	await third.getByRole('button', { name: 'Use my recovery key instead' }).click();
	await third.getByLabel('Recovery key').fill(key.toLowerCase().replaceAll('-', ' '));
	await third.getByRole('button', { name: 'Unlock' }).click();
	await expect(third.getByRole('heading', { name: 'Set a new passphrase' })).toBeVisible();
	await third.getByRole('button', { name: 'Not now' }).click();
	await expect(third.getByText('Secret essay').first()).toBeVisible();
});

test('turning it off decrypts everything back to plain text', async ({ unasked: { page, db } }) => {
	await turnOn(page);
	await addFirstItem(page, 'Secret essay');
	await expect.poll(() => titles(db)).toEqual([expect.stringMatching(/^e1\./)]);

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Turn off' }).click();
	// it asks for the passphrase (or the recovery key) first, and a wrong one changes nothing
	await page.getByLabel('Passphrase').fill('not the passphrase');
	await page.getByRole('button', { name: 'Turn off' }).click();
	await expect(page.getByRole('alert')).toContainText("That passphrase didn't work.");
	await expect.poll(() => titles(db)).toEqual([expect.stringMatching(/^e1\./)]);
	await page.getByLabel('Passphrase').fill(PASS);
	await page.getByRole('button', { name: 'Turn off' }).click();
	await expect(page.getByRole('button', { name: 'Turn on' })).toBeVisible();
	await expect.poll(() => titles(db)).toEqual(['Secret essay']);
});

test('turning it on later from Settings encrypts what is already saved', async ({ unasked: { page, db } }) => {
	await page.getByRole('button', { name: 'Skip for now' }).click();
	await addFirstItem(page, 'Written before');
	await expect.poll(() => titles(db)).toEqual(['Written before']);

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Turn on' }).click();
	await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
	await page.getByLabel('Type it again').fill(PASS);
	await page.getByRole('button', { name: 'Create' }).click();
	await page.getByLabel("I've saved my recovery key").check();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect.poll(() => titles(db)).toEqual([expect.stringMatching(/^e1\./)]);
});

test('a generated passphrase is shown, needs no retyping, and opens the data from another browser', async ({ unasked: { page }, browser }) => {
	await page.getByRole('button', { name: 'Add a passphrase' }).click();
	await page.getByRole('button', { name: 'Generate one' }).click();
	// the word list loads on demand, so the passphrase appears a moment after the click
	await expect(page.getByLabel('Passphrase', { exact: true })).toHaveValue(/^[a-z]{3,5}(-[a-z]{3,5}){4}$/); // five words, shown in full
	const pass = await page.getByLabel('Passphrase', { exact: true }).inputValue();
	await expect(page.getByLabel('Type it again')).toHaveCount(0); // it's on screen, so no second typing
	await expect(page.getByText('Strong')).toBeVisible();
	await page.getByRole('button', { name: 'Create' }).click();
	await page.getByLabel("I've saved my recovery key").check();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(today(page)).toBeVisible();
	await addFirstItem(page, 'Generated essay');

	const other = await elsewhere(page, browser);
	await other.getByLabel('Passphrase').fill(pass);
	await other.getByRole('button', { name: 'Unlock' }).click();
	await expect(other.getByText('Generated essay').first()).toBeVisible();
});

test('editing a generated passphrase asks for it twice again, and Generate another replaces it', async ({ unasked: { page } }) => {
	await page.getByRole('button', { name: 'Add a passphrase' }).click();
	await page.getByRole('button', { name: 'Generate one' }).click();
	const field = page.getByLabel('Passphrase', { exact: true });
	const first = await field.inputValue();
	await field.press('End');
	await field.pressSequentially('x');
	await expect(page.getByLabel('Type it again')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Create' })).toBeDisabled(); // not until the two match
	await page.getByRole('button', { name: 'Generate one' }).click();
	expect(await field.inputValue()).not.toBe(first + 'x');
	await expect(page.getByLabel('Type it again')).toHaveCount(0);
});

test('losing both the passphrase and the recovery key can be reset, keeping the account', async ({ unasked: { page, db }, browser }) => {
	await turnOn(page);
	await addFirstItem(page, 'Secret essay');
	const other = await elsewhere(page, browser);
	await other.getByRole('button', { name: 'Forgot both?' }).click();
	await expect(other.getByRole('button', { name: 'Delete my encrypted data' })).toBeDisabled(); // until RESET is typed
	await other.getByLabel('Type RESET to confirm.').fill('RESET');
	await other.getByRole('button', { name: 'Delete my encrypted data' }).click();
	await expect(other.getByRole('heading', { name: 'Add extra protection?' })).toBeVisible();
	expect((await db.from('items').select('id')).data).toEqual([]);
	expect((await db.auth.getUser()).data.user).not.toBeNull(); // the account is still there
});

test('the encryption card grows and shrinks smoothly when a panel opens and closes', async ({ unasked: { page } }) => {
	await turnOn(page);
	await page.goto('/settings');
	const card = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Encryption' }) });
	await expect(card.getByRole('button', { name: 'Change passphrase' })).toBeVisible();
	await page.waitForTimeout(1800); // the entrance motion is over
	const sample = () =>
		card.evaluate(
			(el) =>
				new Promise<number[]>((done) => {
					const out: number[] = [];
					const t0 = performance.now();
					const tick = () => {
						out.push(Math.round(el.getBoundingClientRect().height));
						if (performance.now() - t0 < 700) requestAnimationFrame(tick);
						else done(out);
					};
					tick();
				})
		);
	for (const [open, grows] of [['Change passphrase', true], ['Back', false]] as const) {
		const heights = sample();
		await card.getByRole('button', { name: open, exact: true }).click();
		const h = await heights;
		expect(new Set(h).size, `${open}: it passed through in-between heights`).toBeGreaterThan(3);
		expect(grows ? h[h.length - 1] > h[0] : h[h.length - 1] < h[0]).toBe(true);
	}
});

// Opening the form makes the page taller, and a scrollbar can appear, which makes the card a little
// narrower in the same moment. That is not a window resize, so the card still glides.
test('turn on still animates when the card gets narrower at the same moment (a scrollbar appearing)', async ({ signedIn: page }) => {
	await page.goto('/settings');
	const card = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Encryption' }) });
	await expect(card.getByRole('button', { name: 'Turn on' })).toBeVisible();
	await page.waitForTimeout(1800);
	const heights = card.evaluate(
		(el) =>
			new Promise<number[]>((done) => {
				const out: number[] = [];
				const t0 = performance.now();
				const tick = () => {
					out.push(Math.round(el.getBoundingClientRect().height));
					if (performance.now() - t0 < 700) requestAnimationFrame(tick);
					else done(out);
				};
				tick();
			})
	);
	await page.evaluate(() => {
		document.body.style.paddingRight = '15px'; // what a new scrollbar does to the width
		[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Turn on')?.click();
	});
	const h = await heights;
	expect(new Set(h).size).toBeGreaterThan(3);
	expect(h[h.length - 1]).toBeGreaterThan(h[0]);
});
