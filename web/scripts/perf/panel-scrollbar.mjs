// Opening the ticket panel (or pressing "keep open") must not flash a scrollbar on the board.
// Classic scrollbars on; every frame, lists each element whose scrollbar shows (scroll size above client size).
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
const page = await (await browser.newContext({ deviceScaleFactor: +(process.env.DPR ?? 1), viewport: { width: +(process.argv[3] ?? 1440), height: +(process.argv[5] ?? 900) } })).newPage();
await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
await page.waitForSelector('[data-card="today"]');
await page.goto(`${base}/board`);
await page.waitForSelector('.board .tk');
await page.waitForTimeout(1500);
if (process.argv[6]) { await page.fill('input[name=q]', process.argv[6]); await page.waitForTimeout(800); }
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.argv[4] ?? 1) });
const watch = (act) => page.evaluate(async (act) => {
	const seen = new Map();
	let on = true;
	const sample = () => {
		for (const el of document.querySelectorAll('*')) {
			const cs = getComputedStyle(el);
			if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth) seen.set('x ' + (el.className?.baseVal ?? el.className) + ' ' + el.tagName, el.scrollWidth - el.clientWidth);
			if (el === document.scrollingElement) { if (el.scrollWidth > el.clientWidth) seen.set('x page', el.scrollWidth - el.clientWidth); if (el.scrollHeight > el.clientHeight) seen.set('y page', el.scrollHeight - el.clientHeight); }
			if (/(auto|scroll)/.test(cs.overflowY) && el !== document.scrollingElement && el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0) seen.set('y ' + (el.className?.baseVal ?? el.className) + ' ' + el.tagName, el.scrollHeight - el.clientHeight);
		}
		if (on) requestAnimationFrame(sample);
	};
	requestAnimationFrame(sample);
	if (act === 'ticket') document.querySelector('.board .tk')?.click();
	if (act === 'pin') document.querySelector('.pin')?.click();
	if (act === 'close') document.querySelector('.side [aria-label*="lose"], .side .close')?.click();
	await new Promise((r) => setTimeout(r, 900));
	on = false;
	return [...seen, ['panelOpen', !!document.querySelector('.side')]];
}, act);
for (const a of ['ticket', 'pin', 'pin', 'close']) console.log(a.padEnd(8), JSON.stringify(await watch(a)));
await browser.close();
