// A tab change must not move the page sideways: a scrollbar that comes and goes changes the width the page gets.
// Classic (non-overlay) scrollbars on, as on Windows, and the width of <main> read on every page and every frame of a tab change.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { env } from './seed.mjs';
const creds = JSON.parse(readFileSync(new URL('../../.perf/account.json', import.meta.url), 'utf8'));
const { url, key } = env();
const base = process.argv[2] ?? 'http://localhost:5300';
const { data } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
const s = data.session;
const browser = await chromium.launch({ args: ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar', '--disable-smooth-scrolling'], ignoreDefaultArgs: ['--hide-scrollbars'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
await page.waitForSelector('[data-card="today"]');
await page.waitForTimeout(2500);
for (const href of ['/board', '/timeline', '/calendar', '/organize', '/study', '/', '/board']) {
	const r = await page.evaluate(async (href) => {
		const de = document.documentElement;
		const widths = new Set([de.clientWidth]);
		let on = true;
		const tick = () => { widths.add(de.clientWidth); if (on) requestAnimationFrame(tick); };
		requestAnimationFrame(tick);
		document.querySelector(`nav a[href^="${href}"]${href === '/' ? '[href="/"]' : ''}`).click();
		await new Promise((r) => setTimeout(r, 900));
		on = false;
		return { scrollbarPx: innerWidth - de.clientWidth, widthsSeen: [...widths] };
	}, href);
	console.log(href.padEnd(10), JSON.stringify(r));
}
await browser.close();
