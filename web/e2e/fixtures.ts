import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { test as base, expect, type Browser, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CARD_IDS, shape } from '../src/lib/components/dashboard/cards.js';

/** Supabase URL and anon key: from the environment (CI), else web/.env.local. */
function env() {
	const vars = { ...process.env };
	if (!vars.VITE_SUPABASE_URL) {
		for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
			const i = line.indexOf('=');
			if (i > 0 && !line.startsWith('#')) vars[line.slice(0, i).trim()] = line.slice(i + 1).trim();
		}
	}
	return { url: vars.VITE_SUPABASE_URL!, key: vars.VITE_SUPABASE_ANON_KEY! };
}

/**
 * Each test gets its own fresh user (password sign-up; local Supabase has email
 * confirmation off), signed into the browser the same way a magic link would:
 * the session arrives in the URL hash.
 */
// The first page of a test is a cold start on the dev server: in CI, with every core running a test, its ~200
// unbundled modules alone took about 5 s (traces of PR #17), so the sign-in waits allow more than the default 5 s.
// They are setup, not a speed check: frame timing has its own test (perf.e2e.ts).
export const FIRST_PAGE = { timeout: 15_000 };

export const test = base.extend<{ signedIn: Page; account: { page: Page; db: SupabaseClient }; unasked: { page: Page; db: SupabaseClient; creds: Creds } }>({
	// signedIn, plus the same user's API client, to write data the way the app would
	account: async ({ page }, use) => {
		const { db } = await signUp(page, true);
		await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible(FIRST_PAGE);
		await use({ page, db });
	},
	// Already answered the encryption question (skipped), so the app opens straight to Today.
	signedIn: async ({ page }, use) => {
		await signUp(page, true);
		await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible(FIRST_PAGE);
		await use(page);
	},
	// A brand-new account: the first thing it sees is the encryption question. `db` is the same user's API client.
	unasked: async ({ page }, use) => {
		const { db, creds } = await signUp(page, false);
		await expect(page.getByRole('heading', { name: 'Add extra protection?' })).toBeVisible(FIRST_PAGE);
		await use({ page, db, creds });
	}
});

type Creds = { email: string; password: string };

const hashUrl = (s: { access_token: string; refresh_token: string; expires_in: number; expires_at?: number }) =>
	`/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`;

/** The same user signed in from another browser: a session and a device of its own, and no unlocked key. */
export async function signInAnother(browser: Browser, creds: Creds) {
	const { url, key } = env();
	const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
	if (error || !data.session) throw new Error(`sign-in failed: ${error?.message ?? 'no session'}`);
	const page = await (await browser.newContext()).newPage();
	await page.goto(hashUrl(data.session));
	return page;
}

/** A fresh user, signed into the page. `asked`: record that the encryption question was answered. */
async function signUp(page: Page, asked: boolean) {
	const { url, key } = env();
	const db = createClient(url, key, { auth: { persistSession: false } });
	const creds = { email: `e2e-${randomUUID().slice(0, 8)}@example.com`, password: randomUUID() };
	const { data, error } = await db.auth.signUp(creds);
	if (error || !data.session) throw new Error(`sign-up failed: ${error?.message ?? 'no session'}`);
	if (asked) {
		const r = await db.from('vault').insert({ user_id: data.user!.id });
		if (r.error) throw new Error(`vault row failed: ${r.error.message}`);
		// Today starts short for a new account; the tests arrange every card, so they begin with every card on
		const all = (device: 'desktop' | 'phone') => CARD_IDS.map((id) => ({ id, ...shape(id, device).def }));
		const l = await db.from('layouts').upsert({ user_id: data.user!.id, desktop: all('desktop'), phone: all('phone') });
		if (l.error) throw new Error(`layout row failed: ${l.error.message}`);
	}
	const s = data.session;
	await page.goto(hashUrl(s));
	return { db, creds };
}

export { expect };

/** A local date `days` from today as YYYY-MM-DD. */
export function dayFromToday(days: number) {
	const d = new Date();
	d.setDate(d.getDate() + days);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Add the first item for a fresh user through the New item dialog ("N"), creating its project. */
export async function addFirstItem(page: Page, title: string, code = 'TEST 101') {
	await page.keyboard.press('n');
	const dialog = page.getByRole('dialog', { name: 'New item' });
	await expect(dialog).toBeVisible();
	await dialog.getByLabel('Title').fill(title);
	await dialog.getByLabel('Project code').fill(code); // a fresh user has no projects, so "New project" is preselected
	await dialog.getByRole('button', { name: 'Add to plan' }).click();
	await expect(dialog).toBeHidden();
}
