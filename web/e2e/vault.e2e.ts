import type { Browser, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addFirstItem, expect, signInAnother, test } from './fixtures';

// Every unlock stretches the passphrase with Argon2id: about a second on purpose (vault.ts). In CI four tests run at once on
// four cores, so one takes 3-5 s, and a flow that turns encryption on, unlocks other browsers and rotates the key does five
// or six: 20-30 s of key stretching alone, past the default 30 s, which is sized for page work.
test.describe.configure({ timeout: 60_000 });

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
	expect((await db.from('projects').select('code, name')).data?.[0].code).toMatch(/^e1\./);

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
	await expect(card.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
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
	for (const [open, grows] of [['Change', false], ['Back', true]] as const) {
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

// --- devices, passkeys and key rotation ------------------------------------------------------------

const NEXT = 'a brand new passphrase for rotation';

/** A virtual authenticator that does passkeys with PRF, standing in for Windows Hello, iCloud and the like. */
async function virtualAuthenticator(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('WebAuthn.enable');
	const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
		options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true }
	});
	return { cdp, authenticatorId };
}

async function unlockWith(page: Page, pass: string) {
	await page.getByLabel('Passphrase').fill(pass);
	await page.getByRole('button', { name: 'Unlock' }).click();
	await expect(today(page)).toBeVisible();
}

/** How many keys this browser has cached for unlocking (the IndexedDB the vault uses). */
const cachedKeys = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<number>((resolve) => {
				const open = indexedDB.open('gyat-vault', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('keys');
				open.onsuccess = () => {
					const req = open.result.transaction('keys').objectStore('keys').count();
					req.onsuccess = () => resolve(req.result);
				};
			})
	);

/** Settings â†’ Encryption â†’ Lost a device?, up to the point where the new recovery key is shown. */
async function startRotation(page: Page, current: string, next: string) {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Reset keys' }).click();
	await page.getByLabel('Current passphrase').fill(current);
	await page.getByLabel('New passphrase', { exact: true }).fill(next);
	await page.getByLabel('Type it again').fill(next);
	await page.getByRole('button', { name: 'Replace the key' }).click();
	await page.getByLabel("I've saved my recovery key").check();
}

test('a passkey unlocks with one click, and removing it brings the passphrase back', async ({ unasked: { page, db, creds }, browser }) => {
	await virtualAuthenticator(page);
	await turnOn(page);
	await addFirstItem(page, 'Passkey essay');
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Add a passkey' }).click();
	await page.getByLabel('Passphrase').fill(PASS);
	await page.getByRole('button', { name: 'Add a passkey' }).click();
	await expect(page.getByRole('heading', { name: 'Passkeys' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible();
	expect((await db.from('vault_passkeys').select('wrapped_key')).data).toHaveLength(1);

	// "Lock this browser" forgets the key, so the next visit looks like a browser that never had it.
	// (Chromium's virtual authenticator can't hand its PRF secret to another browser, so the same one is used.)
	await page.getByRole('button', { name: 'Lock', exact: true }).click();
	await page.getByRole('button', { name: 'Unlock with a passkey' }).click();
	await expect(page.getByRole('dialog', { name: 'Unlock your data' })).toHaveCount(0);
	await page.goto('/');
	await expect(page.getByText('Passkey essay').first()).toBeVisible();
	await page.goto('/settings');

	await page.getByRole('button', { name: 'Remove' }).click();
	await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
	const third = await signInAnother(browser, creds);
	await expect(third.getByRole('heading', { name: 'Unlock your data' })).toBeVisible();
	await expect(third.getByRole('button', { name: 'Unlock with a passkey' })).toHaveCount(0);
});

test('revoking a device signs it out and clears its key', async ({ unasked: { page, creds }, browser }) => {
	await turnOn(page);
	const other = await signInAnother(browser, creds);
	await unlockWith(other, PASS);
	expect(await cachedKeys(other)).toBe(1);

	await page.goto('/settings');
	const card = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Devices' }) });
	await expect(card.getByText('This device')).toBeVisible();
	page.once('dialog', (d) => d.accept());
	await card.getByRole('button', { name: 'Revoke' }).click();
	await expect(card.getByRole('button', { name: 'Revoke' })).toHaveCount(0);

	await other.reload();
	await expect(other).toHaveURL(/\/(login\?revoked|welcome)/); // the ended session is usually noticed before the device row
	expect(await cachedKeys(other)).toBe(0);
});

test('signing out everywhere ends every session', async ({ unasked: { page, creds }, browser }) => {
	await turnOn(page);
	const other = await signInAnother(browser, creds);
	await unlockWith(other, PASS);

	await page.goto('/settings');
	page.once('dialog', (d) => d.accept());
	await page.getByRole('button', { name: 'Sign out everywhere' }).click();
	await expect(page).toHaveURL(/\/(login|welcome)/);
	await other.reload();
	await expect(other).toHaveURL(/\/(login|welcome)/);
	expect(await cachedKeys(other)).toBe(0);
});

test('rotating the key signs other devices out, retires the old passphrase, and keeps every title readable', async ({ unasked: { page, db, creds }, browser }) => {
	await turnOn(page);
	await addFirstItem(page, 'Secret essay');
	const other = await signInAnother(browser, creds);
	await unlockWith(other, PASS);

	await startRotation(page, PASS, NEXT);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Encryption key replaced.')).toBeVisible();
	await expect.poll(async () => (await db.from('vault').select('wrapped_previous')).data?.[0].wrapped_previous).toBeNull();

	await other.reload();
	await expect(other).toHaveURL(/\/(login|welcome)/);

	const third = await signInAnother(browser, creds);
	await third.getByLabel('Passphrase').fill(PASS);
	await third.getByRole('button', { name: 'Unlock' }).click();
	await expect(third.getByText("That passphrase didn't work.")).toBeVisible();
	await unlockWith(third, NEXT);
	await expect(third.getByText('Secret essay').first()).toBeVisible();
});

test('a rotation cut short resumes on the next load', async ({ unasked: { page, db, creds }, browser }) => {
	await turnOn(page);
	await addFirstItem(page, 'Secret essay');
	await startRotation(page, PASS, NEXT);
	// the projects are done, then the connection drops before the items are written
	await page.route('**/rest/v1/items*', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Something went wrong. Try again.')).toBeVisible();
	expect((await db.from('vault').select('wrapped_previous')).data?.[0].wrapped_previous).not.toBeNull();

	await page.unroute('**/rest/v1/items*');
	await page.goto('/');
	await expect(page.getByText('Secret essay').first()).toBeVisible();
	await expect.poll(async () => (await db.from('vault').select('wrapped_previous')).data?.[0].wrapped_previous).toBeNull();

	const other = await signInAnother(browser, creds);
	await unlockWith(other, NEXT);
	await expect(other.getByText('Secret essay').first()).toBeVisible();
});
