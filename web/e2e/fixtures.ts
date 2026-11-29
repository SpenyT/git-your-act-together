import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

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
export const test = base.extend<{ signedIn: Page }>({
	signedIn: async ({ page }, use) => {
		const { url, key } = env();
		const supabase = createClient(url, key, { auth: { persistSession: false } });
		const { data, error } = await supabase.auth.signUp({
			email: `e2e-${randomUUID().slice(0, 8)}@example.com`,
			password: randomUUID()
		});
		if (error || !data.session) throw new Error(`sign-up failed: ${error?.message ?? 'no session'}`);
		const s = data.session;
		await page.goto(
			`/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`
		);
		await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
		await use(page);
	}
});

export { expect };

/** A local date `days` from today as YYYY-MM-DD. */
export function dayFromToday(days: number) {
	const d = new Date();
	d.setDate(d.getDate() + days);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Add the first item for a fresh user through the New item dialog ("N"), creating its course. */
export async function addFirstItem(page: Page, title: string, code = 'TEST 101') {
	await page.keyboard.press('n');
	const dialog = page.getByRole('dialog', { name: 'New item' });
	await expect(dialog).toBeVisible();
	await dialog.getByLabel('Title').fill(title);
	await dialog.getByLabel('Course code').fill(code); // a fresh user has no courses, so "New course" is preselected
	await dialog.getByRole('button', { name: 'Add to plan' }).click();
	await expect(dialog).toBeHidden();
}
