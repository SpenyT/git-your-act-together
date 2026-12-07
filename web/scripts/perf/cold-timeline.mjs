// When do the pieces of a cold load start and end? (4x CPU, Fast 4G, as the bench's `mid`.) Usage: node cold-timeline.mjs [base] [runs]
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { env } from './seed.mjs';
const creds = JSON.parse(readFileSync(new URL('../../.perf/account.json', import.meta.url), 'utf8'));
const { url, key } = env();
const base = process.argv[2] ?? 'http://localhost:5300';
const runs = Number(process.argv[3] ?? 3);
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const acc = {};
for (let i = 0; i < runs; i++) {
	const { data } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
	const s = data.session;
	const b = await chromium.launch();
	const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
	const page = await ctx.newPage();
	const cdp = await ctx.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (9_000_000 / 8) | 0, uploadThroughput: (1_500_000 / 8) | 0 });
	await page.addInitScript(() => { window.__t0 = performance.now(); });
	await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`, { waitUntil: 'commit' });
	await page.waitForSelector('[data-card="today"]', { timeout: 60000 });
	const r = await page.evaluate(() => {
		const e = performance.getEntriesByType('resource');
		const t = (f) => { const x = e.filter(f); return x.length ? x : null; };
		const wasm = t((x) => x.name.endsWith('.wasm'))?.[0];
		const rest = t((x) => x.name.includes('/rest/v1/'));
		const js = e.filter((x) => x.name.endsWith('.js'));
		return {
			wasmStart: wasm && Math.round(wasm.startTime), wasmEnd: wasm && Math.round(wasm.responseEnd),
			firstRestStart: rest && Math.round(Math.min(...rest.map((x) => x.startTime))), lastRestEnd: rest && Math.round(Math.max(...rest.map((x) => x.responseEnd))),
			lastJsEnd: Math.round(Math.max(...js.map((x) => x.responseEnd))), todayShown: Math.round(performance.now()),
		};
	});
	for (const [k, v] of Object.entries(r)) (acc[k] ??= []).push(v);
	await b.close();
}
console.log(Object.entries(acc).map(([k, v]) => `${k} ${med(v)}`).join('  |  '));
