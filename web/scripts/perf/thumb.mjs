// The scrollbar's thumb must start near its final size: the scroll height of the board's columns and the timeline's chart,
// read on every frame from the first paint, then while scrolling to the very end (every batch built).
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { env } from './seed.mjs';
const creds = JSON.parse(readFileSync(new URL('../../.perf/account.json', import.meta.url), 'utf8'));
const { url, key } = env();
const base = process.argv[2] ?? 'http://localhost:5300';
const { data } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
const s = data.session;
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
await page.waitForSelector('[data-card="today"]');
for (const [path, sel] of [['/board', '.cols'], ['/board?view=backlog', '.backlog'], ['/timeline', '.scroller']]) {
	await page.evaluate((p) => (p.includes('?') ? document.querySelector(`a[href="${p}"]`) : document.querySelector(`nav a[href^="${p}"]`)).click(), path);
	const r = await page.evaluate(async (sel) => {
		const out = [];
		const el = () => document.querySelector(sel);
		let t0 = performance.now(), on = true, last = -1;
		const tick = () => { const e = el(); if (e && e.scrollHeight !== last) { last = e.scrollHeight; out.push([Math.round(performance.now() - t0), e.scrollHeight, e.clientHeight]); } if (on) requestAnimationFrame(tick); };
		requestAnimationFrame(tick);
		await new Promise((r) => setTimeout(r, 1500));
		for (let i = 0; i < 60; i++) { const e = el(); e.scrollTop = e.scrollHeight; await new Promise((r) => setTimeout(r, 100)); }
		on = false;
		return out;
	}, sel);
	const first = r.find((x) => x[1] > x[2]) ?? r[0], end = r.at(-1);
	console.log(path.padEnd(10), 'thumb at first scrollable frame', (first[2] / first[1]).toFixed(3), ' final', (end[2] / end[1]).toFixed(3), ' heights', first[1], '->', end[1], ' steps', r.length);
}
await browser.close();
