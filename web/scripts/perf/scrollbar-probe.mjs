// Does the page become scrollable (a scrollbar flash) while a tab change animates? Samples the document's overflow on every frame (headless Chrome has overlay scrollbars, so width can't be used).
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { env } from './seed.mjs';
const DIR = new URL('../../.perf/', import.meta.url);
const creds = JSON.parse(readFileSync(new URL('account.json', DIR), 'utf8'));
const { url, key } = env();
const base = process.argv[2] ?? 'http://localhost:5300';
const { data } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
const s = data.session;
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
await page.waitForSelector('[data-card="today"]');
await page.waitForTimeout(2500);
for (const href of ['/board', '/timeline', '/calendar', '/organize', '/study', '/']) {
	const r = await page.evaluate(async (href) => {
		const de = document.documentElement;
		let flashed = 0, frames = 0, on = true, peak = 0;
		const tick = () => { frames++; const over = de.scrollHeight - de.clientHeight; peak = Math.max(peak, over); if (over > 0) flashed++; if (on) requestAnimationFrame(tick); };
		requestAnimationFrame(tick);
		document.querySelector(`nav a[href^="${href}"]${href === '/' ? '[href="/"]' : ''}`).click();
		await new Promise((r) => setTimeout(r, 900));
		on = false;
		return { frames, framesScrollable: flashed, peakOverflowPx: peak, finalOverflowPx: de.scrollHeight - de.clientHeight };
	}, href);
	console.log(href.padEnd(10), JSON.stringify(r));
}
await browser.close();
