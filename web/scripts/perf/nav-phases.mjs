// Where does a tab change's latency go? From the click: the first frame that paints, the nav link turning current, the old page
// leaving, the new page's first node, and the page being ready. 4x CPU, Fast 4G (the bench's `mid`). Usage: node nav-phases.mjs [base] [runs]
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { env } from './seed.mjs';
const creds = JSON.parse(readFileSync(new URL('../../.perf/account.json', import.meta.url), 'utf8'));
const { url, key } = env();
const base = process.argv[2] ?? 'http://localhost:5300';
const runs = Number(process.argv[3] ?? 3);
const READY = { '/board': '.tk', '/timeline': '.track', '/calendar': 'main .grid', '/organize': 'main .cards section', '/study': 'main h1', '/': '[data-card="today"]' };
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const out = {};
for (let run = 0; run < runs; run++) {
	const { data } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(creds);
	const s = data.session;
	const browser = await chromium.launch();
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	const page = await ctx.newPage();
	const cdp = await ctx.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	await page.goto(`${base}/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
	await page.waitForSelector('[data-card="today"]');
	await page.waitForTimeout(3000);
	for (const href of ['/board', '/timeline', '/calendar', '/organize', '/study', '/']) {
		const r = await page.evaluate(async ([href, ready]) => {
			const t0 = performance.now();
			const at = {};
			const mark = (k) => (at[k] ??= Math.round(performance.now() - t0));
			const link = document.querySelector(`nav a[href^="${href}"]${href === '/' ? '[href="/"]' : ''}`);
			const main = document.querySelector('main');
			const first = main.firstElementChild;
			new MutationObserver(() => link.getAttribute('aria-current') === 'page' && mark('linkCurrent')).observe(link, { attributes: true });
			new MutationObserver(() => (!main.contains(first) || main.firstElementChild !== first) && mark('pageSwapped')).observe(main, { childList: true });
			const frames = [];
			let on = true;
			const tick = () => { frames.push(Math.round(performance.now() - t0)); if (on) requestAnimationFrame(tick); };
			requestAnimationFrame(tick);
			requestAnimationFrame(() => mark('firstFrame'));
			new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'click' && (at.clickHandlerDone = Math.round(e.processingEnd - t0)))).observe({ type: 'event', durationThreshold: 16 });
			link.click();
			mark('clickReturned');
			await new Promise((res) => {
				const check = () => (location.pathname.startsWith(href === '/' ? '/' : href) && document.querySelector(ready) ? requestAnimationFrame(() => setTimeout(res)) : requestAnimationFrame(check));
				check();
			});
			mark('ready');
			on = false;
			at.framesBeforeSwap = frames.filter((f) => f < (at.pageSwapped ?? 1e9)).length; // frames drawn before the page arrived: the nav's reaction is on screen in them
			at.lastFrameBeforeSwap = Math.max(0, ...frames.filter((f) => f < (at.pageSwapped ?? 1e9)));
			await new Promise((r) => setTimeout(r, 700));
			return at;
		}, [href, READY[href]]);
		for (const [k, v] of Object.entries(r)) ((out[href] ??= {})[k] ??= []).push(v);
	}
	await browser.close();
}
for (const [href, m] of Object.entries(out)) console.log(href.padEnd(10), Object.entries(m).map(([k, v]) => `${k} ${med(v)}`).join('  '));
