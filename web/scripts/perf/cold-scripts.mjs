// Every script, style and wasm file of a cold load, in the order requested: when it started and ended, and how big (gzip-less: the
// local server does not compress, so KB is what the wire carried). 4x CPU, Fast 4G. Usage: node cold-scripts.mjs [base]
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { env } from './seed.mjs';
const creds = JSON.parse(readFileSync(new URL('../../.perf/account.json', import.meta.url), 'utf8'));
const { url, key } = env();
const base = process.argv[2] ?? 'http://localhost:5300';
const { data } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
const s = data.session;
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (9_000_000 / 8) | 0, uploadThroughput: (1_500_000 / 8) | 0 });
await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`, { waitUntil: 'commit' });
await page.waitForSelector('[data-card="today"]', { timeout: 60000 });
await page.waitForTimeout(1500);
const r = await page.evaluate(() =>
	performance.getEntriesByType('resource').filter((x) => /\.(js|css|wasm)$/.test(x.name)).map((x) => ({ n: x.name.split('/').pop(), start: Math.round(x.startTime), end: Math.round(x.responseEnd), kb: Math.round(x.encodedBodySize / 1024), init: x.initiatorType })).sort((a, b) => a.start - b.start)
);
console.log('name'.padEnd(28), 'start', '  end', '  KB', 'initiator');
for (const x of r) console.log(x.n.padEnd(28), String(x.start).padStart(5), String(x.end).padStart(5), String(x.kb).padStart(4), x.init);
console.log('total KB', r.reduce((s, x) => s + x.kb, 0));
await b.close();
