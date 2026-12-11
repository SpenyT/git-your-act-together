// Benchmarks the production build on a heavy account, throttled like a real device, and compares runs.
//
//   npm run build && node scripts/perf/seed.mjs          (once: the build and the 1200-item account)
//   node scripts/perf/bench.mjs --label before            (writes .perf/before.json)
//   ... change things, npm run build ...
//   node scripts/perf/bench.mjs --label after
//   node scripts/perf/bench.mjs --compare before after    (a markdown table of medians and deltas)
//
// Options: --runs 5, --profile mid|far|low|none, --only cold,warm,nav,scroll,interact,first,fullscroll,refresh,sync,type,tour, --headed.
// `refresh`: on Today and the timeline, the tab comes back to the front (a full reload of the data): the main-thread
// work it costs, with nothing changed on the server. `sync`: the same user on another device changes one row of
// day_overrides, then one of items; the requests, bytes and main-thread work of the reload that follows.
// `type`: on Today, a title typed into a commit line that already names a project and a date (so the bar checks the
// fit on each key), 60 ms between keys: the main-thread work of the typing.
// `tour`: organize → board → timeline → board, each a nav step (stutters, frame gaps), with `anims`: the CSS
// animations, transitions and element.animate() calls each step started. It prints the targets started more than once.
// `fullscroll` (not in the default list, it takes minutes): on the board and the timeline, `grow` wheels to the very end
// (every row built), `at-end` scrolls there with everything built, `fold`/`open` act on that full page, and `fling`
// drops the scrollbar at the bottom of a fresh page: `latency` until the rows there are painted, `blanks` the frames
// that showed empty space (a spacer standing in for rows) meanwhile.
// `first`: a first visit to each tab in a fresh browser, after Today: once with a plain click (keyboard and touch
// never hover) and once hovering 150 ms first (what a mouse gets); `js` counts the scripts downloaded meanwhile.
// --dwell <ms>: how much longer than the load's own 1.5 s settle the visitor stays on Today before the first tab.
// --cpu <step>[,<step>…] (cold, warm, board, timeline, calendar, organize, study, today, scroll-board, scroll-timeline,
// open-ticket, search): one run, with a CPU profile of that step saved to .perf/<label>-<step>.cpuprofile
// (open it in DevTools' Performance panel) and its hottest functions printed. Build with
// `npx vite build --minify false` first so the names are readable.
// --inclusive <label-step> [regex]: inclusive time per function in a saved profile (which components and
// helpers a step spent its time under), app code only unless a regex says otherwise.
// Each run is a fresh browser (empty cache) for `cold`, then the same browser reloaded for `warm`.
// Timings come from inside the page (rAF, PerformanceObserver), layout/style work from CDP's
// Performance domain. Medians across runs; frame gaps are pooled.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { preview } from 'vite';
import { env } from './seed.mjs';

const { values: args, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		label: { type: 'string', default: 'run' },
		runs: { type: 'string', default: '5' },
		profile: { type: 'string', default: 'mid' },
		only: { type: 'string', default: 'cold,warm,nav,scroll,interact,first' },
		port: { type: 'string', default: '5190' },
		compare: { type: 'boolean', default: false },
		cpu: { type: 'string' },
		dwell: { type: 'string', default: '0' },
		inclusive: { type: 'string' },
		headed: { type: 'boolean', default: false }
	}
});
const DIR = new URL('../../.perf/', import.meta.url);

/**
 * Throttling profiles. `mid` is a mid-range laptop on a decent mobile connection (DevTools' "Fast 4G" and
 * 4x CPU slowdown); `low` is Lighthouse's mobile baseline (Slow 4G: 150 ms RTT, 1.6 Mbps, 6x CPU); `far` is `mid`
 * with 150 ms RTT, a server far from the user (where round trips count more than bandwidth).
 */
const PROFILES = {
	none: { cpu: 1, net: null },
	mid: { cpu: 4, net: { latency: 60, downloadThroughput: (9_000_000 / 8) | 0, uploadThroughput: (1_500_000 / 8) | 0 } },
	low: { cpu: 6, net: { latency: 150, downloadThroughput: (1_600_000 / 8) | 0, uploadThroughput: (750_000 / 8) | 0 } },
	far: { cpu: 4, net: { latency: 150, downloadThroughput: (9_000_000 / 8) | 0, uploadThroughput: (1_500_000 / 8) | 0 } }
};

/** Each page of the app, how to reach it from the nav, and what shows once it is ready. */
const PAGES = [
	{ name: 'board', href: '/board', ready: '.tk' },
	{ name: 'timeline', href: '/timeline', ready: '.track' },
	{ name: 'calendar', href: '/calendar', ready: 'main .grid' },
	{ name: 'organize', href: '/organize', ready: 'main ul.cards > li, main .card.table' },
	{ name: 'study', href: '/study', ready: 'main h1' },
	{ name: 'today', href: '/', ready: '[data-card="today"]' }
];

// ---- In-page probes -----------------------------------------------------------------------
// Installed before any app script: long tasks, layout shifts, paints, event timing and a frame clock.
function probes() {
	const w = /** @type {any} */ (window);
	w.__p = { long: [], cls: 0, lcp: 0, fcp: 0, events: [], gaps: [], clock: false, scrolls: 0 };
	addEventListener('scroll', () => w.__p.scrolls++, { capture: true, passive: true });
	/** Every animation started: CSS animations and transitions, and element.animate(), with what it ran on. */
	w.__p.anims = [];
	const who = (el) => (el instanceof Element ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : '?');
	addEventListener('animationstart', (e) => w.__p.anims.push(`css ${e.animationName} ${who(e.target)}`), true);
	addEventListener('transitionrun', (e) => w.__p.anims.push(`transition ${e.propertyName} ${who(e.target)}`), true);
	const animate = Element.prototype.animate;
	Element.prototype.animate = function (...a) {
		w.__p.anims.push(`animate ${who(this)}`);
		return animate.apply(this, a);
	};
	const obs = (type, fn, extra = {}) => {
		try {
			new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra });
		} catch {
			/* not supported */
		}
	};
	obs('longtask', (e) => w.__p.long.push({ at: e.startTime, ms: e.duration }));
	obs('layout-shift', (e) => !e.hadRecentInput && (w.__p.cls += e.value));
	obs('largest-contentful-paint', (e) => (w.__p.lcp = e.startTime));
	obs('paint', (e) => e.name === 'first-contentful-paint' && (w.__p.fcp = e.startTime));
	obs('event', (e) => w.__p.events.push({ at: e.startTime, name: e.name, ms: e.duration }), { durationThreshold: 16 });
	/** Frame gaps while the clock runs. */
	w.__clock = (on) => {
		// one loop at a time: a loop left from the step before (clock back on before its next frame) counted every frame twice
		const run = (w.__runs = (w.__runs ?? 0) + 1);
		w.__p.clock = on ? run : 0;
		if (!on) return;
		w.__p.gaps = [];
		let last = performance.now();
		const tick = (now) => {
			if (w.__p.clock !== run) return;
			w.__p.gaps.push(now - last);
			last = now;
			requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	};
	/** Resolves with the time from `t0` to the frame after `sel` first matches on page `path` (it is on screen then). */
	w.__until = (sel, t0, timeout = 30_000, path = location.pathname) =>
		new Promise((resolve, reject) => {
			const check = () => {
				if ((path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)) && document.querySelector(sel)) requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - t0)));
				else if (performance.now() - t0 > timeout) reject(new Error(`timed out waiting for ${sel}`));
				else requestAnimationFrame(check);
			};
			check();
		});
}

// ---- Helpers ------------------------------------------------------------------------------
const median = (a) => {
	if (!a.length) return null;
	const s = [...a].sort((x, y) => x - y);
	return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : null);
/** Frame stats from rAF gaps: the 95th percentile, the worst, and how many frames ran past 50 ms (a visible stutter). */
const frames = (gaps) => ({ p95: pct(gaps, 95), max: gaps.length ? Math.max(...gaps) : 0, stutters: gaps.filter((g) => g > 50).length, frames: gaps.length });
const longSince = (p, t) => {
	const l = p.long.filter((e) => e.at >= t).map((e) => e.ms);
	return { longest: Math.max(0, ...l), tbt: l.reduce((s, ms) => s + Math.max(0, ms - 50), 0) };
};

/** CDP layout/style/script counters, to diff around a step: how much re-layout and restyling it caused. */
async function counters(cdp) {
	const { metrics } = await cdp.send('Performance.getMetrics');
	const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
	return { layouts: m.LayoutCount, styles: m.RecalcStyleCount, layoutMs: m.LayoutDuration * 1000, styleMs: m.RecalcStyleDuration * 1000, scriptMs: m.ScriptDuration * 1000, taskMs: m.TaskDuration * 1000, heapMB: m.JSHeapUsedSize / 1048576 };
}
const diff = (a, b) => Object.fromEntries(Object.keys(b).map((k) => [k, k === 'heapMB' ? b[k] : b[k] - a[k]]));
/** Elements in the live document: what every style recalc and layout has to walk. */
const dom = (page) => page.evaluate(() => document.getElementsByTagName('*').length);

async function session(url, key, creds) {
	const db = createClient(url, key, { auth: { persistSession: false } });
	const { data, error } = await db.auth.signInWithPassword({ email: creds.email, password: creds.password });
	if (error || !data.session) throw new Error(`sign-in failed: ${error?.message}`);
	const s = data.session;
	return `/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`;
}

async function open(browser, base, profile) {
	const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, locale: 'en-US' });
	await ctx.addInitScript(probes);
	const page = await ctx.newPage();
	const cdp = await ctx.newCDPSession(page);
	Object.assign(cdp, { __browser: browser, __page: page }); // for step(): tracing is the browser's
	await cdp.send('Performance.enable');
	if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
	await cdp.send('Network.enable');
	if (profile.net) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...profile.net });
	let bytes = 0;
	let requests = 0;
	let scripts = 0;
	cdp.on('Network.loadingFinished', (e) => {
		bytes += e.encodedDataLength;
		requests++;
	});
	// scripts fetched over the network (not from the cache): code a step had to wait for, or was fetched ahead of it
	cdp.on('Network.responseReceived', (e) => e.type === 'Script' && !e.response.fromDiskCache && !e.response.fromPrefetchCache && scripts++);
	return { ctx, page, cdp, net: { take: () => ({ bytes: Math.round(bytes / 1024), requests }), reset: () => ((bytes = 0), (requests = 0)), scripts: () => scripts } };
}

/** A page load: time to Today showing its plan, paint and stability metrics, main-thread work. */
async function load(page, cdp, net, go) {
	net.reset();
	await go();
	await page.waitForFunction(() => /** @type {any} */ (window).__until);
	const ready = await page.evaluate(() => /** @type {any} */ (window).__until('[data-card="today"]', 0, 60_000));
	await page.waitForTimeout(1500); // the plan and live sync settle; late shifts and long tasks count
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	// the counters start again with each document, so a load reports them whole
	return { ready, fcp: p.fcp, lcp: p.lcp, cls: p.cls, ...longSince(p, 0), ...net.take(), ...(await counters(cdp)), dom: await dom(page) };
}

/**
 * Click a nav link (a plain DOM click: Playwright's own walks the page for its trace, and hovers it) and time until
 * the page shows. `hover`: rest the mouse on the link that long first, as a mouse user does.
 */
async function navigate(page, cdp, to, { hover = 0, net } = {}) {
	if (hover) {
		const box = await page.locator(`nav a[href^="${to.href}"]`).first().boundingBox();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.waitForTimeout(hover);
	}
	const js0 = net?.scripts() ?? 0;
	const c0 = await counters(cdp);
	const r = await page.evaluate(async ({ href, ready }) => {
		const w = /** @type {any} */ (window);
		w.__p.anims = [];
		w.__clock(true);
		const t0 = performance.now();
		const a = /** @type {HTMLElement} */ (document.querySelector(`nav a[href^="${href}"]${href === '/' ? '[href="/"]' : ''}`));
		a.click();
		const ms = await w.__until(ready, t0, 30_000, href);
		await new Promise((r) => setTimeout(r, 600)); // the transition and anything deferred
		w.__clock(false);
		return { ms, gaps: w.__p.gaps.slice(1), t0 };
	}, to);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	lastAnims = p.anims;
	lastLong = p.long.filter((e) => e.at >= r.t0).map((e) => Math.round(e.ms));
	return { latency: r.ms, anims: p.anims.length, ...frames(r.gaps), ...longSince(p, r.t0), ...diff(c0, await counters(cdp)), dom: await dom(page), ...(net ? { js: net.scripts() - js0 } : {}), gaps: r.gaps };
}

/** The animations the last `navigate` started (for `tour`). */
let lastAnims = [];
/** The long tasks (ms) of the last `navigate`, in order. */
let lastLong = [];

/**
 * The sidebar's submenu while a nav click opens or closes it: where the last nav link is, on every frame.
 * `lag`: click to the first frame that moved; `steps`: frames that moved it (a smooth 280 ms slide is about 17);
 * `stalls`: frames over 33 ms inside the slide; `jump`: the biggest single-frame change, in % of the whole travel.
 */
async function submenu(page, to) {
	return page.evaluate(async ({ href, ready }) => {
		const w = /** @type {any} */ (window);
		// where the last nav link is: the submenu opening above it moves it, however the slide is made (height or transform)
		const height = () => document.querySelector('aside nav a[href^="/settings"]').getBoundingClientRect().top;
		const t0 = performance.now();
		const frames = [{ t: 0, h: height() }];
		let on = true;
		const tick = (now) => {
			frames.push({ t: now - t0, h: height() });
			if (on) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
		const a = /** @type {HTMLElement} */ (document.querySelector(`nav a[href^="${href}"]${href === '/' ? '[href="/"]' : ''}`));
		a.click();
		const latency = await w.__until(ready, t0, 30_000, href);
		await new Promise((r) => setTimeout(r, 700));
		on = false;
		const moved = frames.map((f, i) => (i && f.h !== frames[i - 1].h ? i : 0)).filter(Boolean);
		if (!moved.length) return { latency, lag: 0, steps: 0, slideMs: 0, stalls: 0, maxGap: 0, jump: 0 };
		const [a0, a1] = [moved[0], moved[moved.length - 1]];
		const win = frames.slice(a0 - 1, a1 + 1);
		const gaps = win.slice(1).map((f, i) => f.t - win[i].t);
		const travel = Math.abs(frames[a1].h - frames[0].h) || 1;
		const jump = Math.max(...moved.map((i) => Math.abs(frames[i].h - frames[i - 1].h))) / travel;
		return { latency, lag: frames[a0].t, steps: moved.length, slideMs: frames[a1].t - frames[a0].t, stalls: gaps.filter((g) => g > 33).length, maxGap: Math.max(...gaps), jump: Math.round(jump * 100) };
	}, to);
}

/** A fresh browser opens Today, then visits each tab for the first time: is its code already there? */
async function firstVisits(browser, base, profile, hash, hover) {
	const { ctx, page, cdp, net } = await open(browser, base, profile);
	const out = { load: await load(page, cdp, net, () => page.goto(hash, { waitUntil: 'commit' })) };
	await page.waitForTimeout(Number(args.dwell));
	for (const p of PAGES.slice(0, 5)) out[p.name] = await navigate(page, cdp, p, { hover, net });
	await ctx.close();
	return out;
}

/** The mouse over the middle of what is on screen of `sel` (a wide chart's own middle can be far off to the right). */
async function aim(page, sel) {
	const box = await page.locator(sel).first().boundingBox();
	if (!box) throw new Error(`nothing to scroll: ${sel}`);
	const vp = page.viewportSize();
	await page.mouse.move((Math.max(0, box.x) + Math.min(vp.width, box.x + box.width)) / 2, (Math.max(0, box.y) + Math.min(vp.height, box.y + box.height)) / 2);
}

/** Wheel-scroll an element for ~2 s like a trackpad, timing every frame. `dir` -1: up first (from the end). */
async function scroll(page, cdp, sel, dir = 1) {
	await aim(page, sel);
	const c0 = await counters(cdp);
	const [t0, s0] = await page.evaluate(() => {
		const w = /** @type {any} */ (window);
		w.__clock(true);
		return [performance.now(), w.__p.scrolls];
	});
	for (let i = 0; i < 40; i++) {
		await page.mouse.wheel(0, dir * (i < 30 ? 240 : -600));
		await page.waitForTimeout(40);
	}
	await page.waitForTimeout(500);
	const gaps = await page.evaluate(() => {
		const w = /** @type {any} */ (window);
		w.__clock(false);
		return w.__p.gaps.slice(1);
	});
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	// scrolls: scroll events seen, the proof it moved at all
	return { ...frames(gaps), ...longSince(p, t0), ...diff(c0, await counters(cdp)), dom: await dom(page), scrolls: p.scrolls - s0, gaps };
}

/** Is `sel` scrolled to its end with nothing left to build (`more`: the element standing in for rows not built yet)? */
const atEnd = (page, sel, more) =>
	page.evaluate(({ sel, more }) => {
		const box = /** @type {HTMLElement} */ (document.querySelector(sel));
		return !document.querySelector(more) && box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
	}, { sel, more });

/** Wheel `sel` down, 600 px a step like a quick trackpad, until it is at its very end with every row built. */
async function grow(page, cdp, sel, more) {
	await aim(page, sel);
	const c0 = await counters(cdp);
	const [t0, s0] = await page.evaluate(() => {
		const w = /** @type {any} */ (window);
		w.__clock(true);
		return [performance.now(), w.__p.scrolls];
	});
	let wheels = 0;
	// stalls: times the list sat at its end with rows still to build and nothing coming (the observer never fired again)
	// for 2 s, until a nudge up and back down woke it, as a user would do
	let stalls = 0;
	let still = 0;
	let last = -1;
	while (!(await atEnd(page, sel, more))) {
		if (++wheels > 3000) throw new Error(`${sel} never reached its end (${stalls} nudges)`);
		const top = await page.evaluate((sel) => document.querySelector(sel).scrollTop, sel);
		still = top === last ? still + 1 : 0;
		last = top;
		if (still * 40 >= 2000) {
			stalls++;
			still = 0;
			for (let k = 0; k < 6; k++) {
				await page.mouse.wheel(0, -600);
				await page.waitForTimeout(60);
			}
			await page.waitForTimeout(200);
		}
		await page.mouse.wheel(0, 600);
		await page.waitForTimeout(40);
	}
	await page.waitForTimeout(500);
	const [ms, gaps] = await page.evaluate((t0) => {
		const w = /** @type {any} */ (window);
		w.__clock(false);
		return [performance.now() - t0, w.__p.gaps.slice(1)];
	}, t0);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	return { latency: ms, wheels, stalls, ...frames(gaps), ...longSince(p, t0), ...diff(c0, await counters(cdp)), dom: await dom(page), scrolls: p.scrolls - s0, gaps };
}

/**
 * The scrollbar's thumb dropped at the bottom and held there: time until the end of the list is painted with nothing
 * left to build, and `blanks`, the frames meanwhile where a spacer (`blank`) covered more than 50 px of the view.
 */
async function fling(page, cdp, sel, blank) {
	const c0 = await counters(cdp);
	const r = await page.evaluate(
		({ sel, blank }) =>
			new Promise((resolve) => {
				const w = /** @type {any} */ (window);
				const box = /** @type {HTMLElement} */ (document.querySelector(sel));
				const t0 = performance.now();
				let blanks = 0;
				let n = 0;
				box.scrollTop = box.scrollHeight;
				const tick = () => {
					n++;
					const v = box.getBoundingClientRect();
					const empty = [...document.querySelectorAll(blank)].some((e) => {
						const b = e.getBoundingClientRect();
						return Math.min(b.bottom, v.bottom) - Math.max(b.top, v.top) > 50;
					});
					if (empty) blanks++;
					const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
					if ((!empty && end) || performance.now() - t0 > 60_000) return resolve({ ms: performance.now() - t0, blanks, n, t0 });
					box.scrollTop = box.scrollHeight; // still held at the bottom while the rows come in
					requestAnimationFrame(tick);
				};
				requestAnimationFrame(tick);
				void w;
			}),
		{ sel, blank }
	);
	await page.waitForTimeout(300);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	return { latency: r.ms, blanks: r.blanks, frames: r.n, ...longSince(p, r.t0), ...diff(c0, await counters(cdp)), dom: await dom(page) };
}

/** One interaction: how long until the next paint (event timing), frames and layout work it caused. */
async function interact(page, cdp, fire, ready) {
	const c0 = await counters(cdp);
	const r = await page.evaluate(
		async ({ fire, ready }) => {
			const w = /** @type {any} */ (window);
			w.__clock(true);
			const t0 = performance.now();
			const [sel, i] = fire.split('@');
			/** @type {HTMLElement} */ (document.querySelectorAll(sel)[Number(i ?? 0)]).click();
			const ms = await w.__until(ready, t0);
			await new Promise((r) => setTimeout(r, 500));
			w.__clock(false);
			return { ms, gaps: w.__p.gaps.slice(1), t0 };
		},
		{ fire, ready }
	);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	return { latency: r.ms, ...frames(r.gaps), ...longSince(p, r.t0), ...diff(c0, await counters(cdp)), dom: await dom(page), gaps: r.gaps };
}

/**
 * The tab comes back to the front: the app reloads everything (data.refresh), even when nothing changed. The
 * main-thread work that costs over the next 3 s (the reload's own requests included).
 */
async function refresh(page, cdp) {
	const c0 = await counters(cdp);
	const t0 = await page.evaluate(() => {
		const t = performance.now();
		document.dispatchEvent(new Event('visibilitychange')); // still visible: the layout's handler refreshes
		return t;
	});
	await page.waitForTimeout(3000);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	return { ...longSince(p, t0), ...diff(c0, await counters(cdp)) };
}

/** Types `text` into the commit bar after its first word, one key every 60 ms, then settles 500 ms. */
async function type(page, cdp, text) {
	const bar = page.getByRole('combobox', { name: /Commit/ });
	await bar.fill('Read @P1 fri');
	await bar.evaluate((e) => /** @type {HTMLInputElement} */ (e).setSelectionRange(4, 4));
	await page.waitForTimeout(500);
	const c0 = await counters(cdp);
	const t0 = await page.evaluate(() => performance.now());
	await page.keyboard.type(text, { delay: 60 });
	await page.waitForTimeout(500);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	await bar.fill('');
	return { ...longSince(p, t0), ...diff(c0, await counters(cdp)) };
}

/**
 * Another device changes one row (`write`): live sync tells the app, which reloads. What that costs over the next 3 s:
 * requests and bytes fetched, and main-thread work.
 */
async function sync(page, cdp, net, write) {
	await page.waitForTimeout(500);
	const c0 = await counters(cdp);
	net.reset();
	const t0 = await page.evaluate(() => performance.now());
	await write();
	await page.waitForTimeout(3000);
	const p = await page.evaluate(() => /** @type {any} */ (window).__p);
	return { ...longSince(p, t0), ...diff(c0, await counters(cdp)), ...net.take() };
}

/**
 * Runs `fn`; if it is a step asked for with --cpu, under the sampling profiler (where the JS time went)
 * and a Chrome trace (where the rest went: style, layout, paint, compositing), and reports both.
 */
async function step(cdp, name, fn) {
	if (!args.cpu?.split(',').includes(name)) return fn();
	const browser = cdp.__browser;
	await browser.startTracing(cdp.__page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'blink'] });
	await cdp.send('Profiler.enable');
	await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
	await cdp.send('Profiler.start');
	const r = await fn();
	const { profile } = await cdp.send('Profiler.stop');
	const trace = JSON.parse((await browser.stopTracing()).toString());
	mkdirSync(DIR, { recursive: true });
	writeFileSync(new URL(`${args.label}-${name}.cpuprofile`, DIR), JSON.stringify(profile));
	writeFileSync(new URL(`${args.label}-${name}.trace.json`, DIR), JSON.stringify(trace));
	console.log(hottest(profile, name));
	console.log(rendering(trace));
	return r;
}

/** The page's main thread in a trace, as self time per kind of work (Layout, Paint, FunctionCall …). */
function rendering(trace, top = 18) {
	const ev = trace.traceEvents ?? trace;
	const mains = ev.filter((e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`);
	const count = new Map();
	for (const e of ev) if (e.ph === 'X' && mains.includes(`${e.pid}:${e.tid}`)) count.set(`${e.pid}:${e.tid}`, (count.get(`${e.pid}:${e.tid}`) ?? 0) + 1);
	const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
	const xs = ev.filter((e) => e.ph === 'X' && `${e.pid}:${e.tid}` === main && e.dur != null).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
	// self time: an event's duration less the events nested in it
	const self = new Map();
	const stack = [];
	for (const e of xs) {
		while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
		if (stack.length) self.set(stack.at(-1).name, (self.get(stack.at(-1).name) ?? 0) - e.dur);
		self.set(e.name, (self.get(e.name) ?? 0) + e.dur);
		stack.push(e);
	}
	const total = [...self.values()].reduce((a, b) => a + b, 0);
	const rows = [...self].filter(([, us]) => us > 0).sort((a, b) => b[1] - a[1]).slice(0, top);
	return ['', `main thread by kind of work (self time, ${(total / 1000).toFixed(0)} ms busy):`, ...rows.map(([k, us]) => `${(us / 1000).toFixed(1).padStart(8)} ms  ${((us / total) * 100).toFixed(1).padStart(5)}%  ${k}`)].join('\n');
}

/** Self time per function (and per file), heaviest first: the bottom-up view, as text. */
function hottest(profile, name, top = 30) {
	const byId = new Map(profile.nodes.map((n) => [n.id, n]));
	const self = new Map();
	const files = new Map();
	let total = 0;
	profile.samples.forEach((id, i) => {
		const ms = (profile.timeDeltas[i] ?? 0) / 1000;
		const { functionName, url, lineNumber } = byId.get(id).callFrame;
		const file = url.split('/').slice(-2).join('/') || '(native)';
		const k = `${functionName || '(anonymous)'}  ${file}:${lineNumber + 1}`;
		self.set(k, (self.get(k) ?? 0) + ms);
		files.set(file, (files.get(file) ?? 0) + ms);
		total += ms;
	});
	const list = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => `${ms.toFixed(1).padStart(8)} ms  ${((ms / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
	return ['', `## CPU: ${name} (${total.toFixed(0)} ms sampled)`, '', 'by function (self time):', ...list(self, top), '', 'by file:', ...list(files, 12)].join('\n');
}

// ---- Run ----------------------------------------------------------------------------------
async function bench() {
	const profile = PROFILES[args.profile];
	if (!profile) throw new Error(`profile: one of ${Object.keys(PROFILES).join(', ')}`);
	const only = new Set(args.only.split(','));
	const creds = JSON.parse(readFileSync(new URL('account.json', DIR), 'utf8'));
	const { url, key } = env();

	const server = await preview({ preview: { port: Number(args.port), strictPort: true }, logLevel: 'error' });
	const base = `http://localhost:${args.port}`;
	const browser = await chromium.launch({ headless: !args.headed });
	/** @type {Record<string, Record<string, number[]>>} */
	const samples = {};
	const add = (scenario, rec) => {
		const s = (samples[scenario] ??= {});
		for (const [k, v] of Object.entries(rec)) (s[k] ??= []).push(...(Array.isArray(v) ? v : [v]));
	};

	try {
		for (let run = 0, runs = args.cpu ? 1 : Number(args.runs); run < runs; run++) {
			const hash = await session(url, key, creds);
			const { ctx, page, cdp, net } = await open(browser, base, profile);
			// cold: empty cache, signs in from the link's hash as a magic link does
			const cold = await step(cdp, 'cold', () => load(page, cdp, net, () => page.goto(hash, { waitUntil: 'commit' })));
			if (only.has('cold')) add('load/cold', cold);
			if (only.has('warm')) add('load/warm', await step(cdp, 'warm', () => load(page, cdp, net, () => page.reload({ waitUntil: 'commit' }))));
			if (only.has('nav')) for (const p of PAGES) add(`nav/${p.name}`, await step(cdp, p.name, () => navigate(page, cdp, p)));
			if (only.has('tour')) {
				const by = Object.fromEntries(PAGES.map((p) => [p.name, p]));
				await navigate(page, cdp, by.today);
				for (const [i, name] of ['organize', 'board', 'timeline', 'board'].entries()) {
					const r = await step(cdp, `tour-${i + 1}-${name}`, () => navigate(page, cdp, by[name]));
					add(`tour/${i + 1}-${name}`, r);
					if (run === 0) {
						const n = lastAnims.reduce((m, a) => m.set(a, (m.get(a) ?? 0) + 1), new Map());
						const twice = [...n].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]);
						console.log(`tour ${i + 1} ${name}: ${lastAnims.length} animations, ${r.stutters} stutters, worst frame ${Math.round(r.max)} ms, long tasks [${lastLong.join(", ")}], slow frames [${r.gaps.filter((g) => g > 50).map(Math.round).join(", ")}]; started more than once: ${twice.length ? twice.slice(0, 8).map(([a, c]) => `${c}× ${a}`).join(' | ') : 'none'}`);
					}
				}
			}
			if (only.has('submenu')) {
				// Today has no submenu: board opens one, organize swaps it, Today closes it
				for (const [name, i] of [['open-board', 0], ['swap-organize', 3], ['close-today', 5]]) add(`submenu/${name}`, await submenu(page, PAGES[i]));
			}
			if (only.has('scroll')) {
				await navigate(page, cdp, PAGES[0]);
				add('scroll/board', await step(cdp, 'scroll-board', () => scroll(page, cdp, '.cols')));
				await navigate(page, cdp, PAGES[1]);
				add('scroll/timeline', await step(cdp, 'scroll-timeline', () => scroll(page, cdp, '.scroller')));
			}
			if (only.has('fullscroll')) {
				// the spacers that stand in for rows not built (batched: the reserve under the rows; windowed: either end)
				const lists = [
					{ page: PAGES[0], sel: '.cols', more: '.more-bar', blank: '.more-bar, .virt-pad', acts: [['open', '.tk@2', '.panel']] },
					{ page: PAGES[1], sel: '.scroller', more: '.more-rows', blank: '.more-rows, .virt-pad', acts: [['fold', '.project-toggle@0', '.project-toggle[aria-expanded="false"]', '.project-toggle[aria-expanded="false"]'], ['open', '.edit-link@0', 'dialog[open]']] }
				];
				const acts = async (prefix, list) => {
					for (const [act, fire, ready, undo] of list) {
						add(`${prefix}-${act}`, await interact(page, cdp, fire, ready));
						await page.keyboard.press('Escape');
						if (undo) await page.evaluate((u) => /** @type {HTMLElement} */ (document.querySelector(u)).click(), undo); // the next run starts the same
						await page.waitForTimeout(500);
					}
				};
				for (const l of lists) {
					const n = l.page.name;
					await navigate(page, cdp, l.page);
					await acts(`full/${n}-fresh`, l.acts); // the same, before any scrolling: what a full page adds to them
					add(`full/${n}-grow`, await step(cdp, `grow-${n}`, () => grow(page, cdp, l.sel, l.more)));
					add(`full/${n}-at-end`, await step(cdp, `at-end-${n}`, () => scroll(page, cdp, l.sel, -1)));
					await acts(`full/${n}`, l.acts);
					await navigate(page, cdp, PAGES[5]); // a fresh page: nothing built past the first screen
					await navigate(page, cdp, l.page);
					add(`full/${n}-fling`, await step(cdp, `fling-${n}`, () => fling(page, cdp, l.sel, l.blank)));
				}
			}
			if (only.has('interact')) {
				await navigate(page, cdp, PAGES[0]);
				add('interact/open-ticket', await step(cdp, 'open-ticket', () => interact(page, cdp, '.tk@2', '.panel')));
				await page.keyboard.press('Escape');
				await page.waitForTimeout(500);
				await navigate(page, cdp, PAGES[5]);
				add('interact/search', await step(cdp, 'search', () => interact(page, cdp, 'button.find-wide', 'dialog[open] input')));
				await page.keyboard.press('Escape');
			}
			if (only.has('refresh')) {
				for (const p of [PAGES[5], PAGES[1]]) {
					await navigate(page, cdp, p);
					await page.waitForTimeout(500);
					add(`refresh/${p.name}`, await step(cdp, `refresh-${p.name}`, () => refresh(page, cdp)));
				}
			}
			if (only.has('type')) {
				await navigate(page, cdp, PAGES[5]);
				add('type/commit-title', await step(cdp, 'type', () => type(page, cdp, ' the next four chapters')));
			}
			if (only.has('sync')) {
				// the same user on another device: one small table, then the biggest one
				const other = createClient(url, key, { auth: { persistSession: false } });
				await other.auth.signInWithPassword({ email: creds.email, password: creds.password });
				const far = '2099-01-01'; // a day override far past the plan: a small table, and no change to what is planned
				const { data: item } = await other.from('items').select('id, title').limit(1).single();
				add('sync/day_overrides', await sync(page, cdp, net, () => other.from('day_overrides').upsert({ user_id: creds.userId, date: far, minutes: 60 + run })));
				add('sync/items', await sync(page, cdp, net, () => other.from('items').update({ title: `${item.title.replace(/ #\d+$/, '')} #${run}` }).eq('id', item.id)));
				await other.from('day_overrides').delete().eq('date', far);
			}
			await ctx.close();
			if (only.has('first')) {
				for (const [name, hover] of [['first', 0], ['first-hover', 150]]) {
					const v = await firstVisits(browser, base, profile, await session(url, key, creds), hover);
					add(`${name}/load`, v.load);
					for (const p of PAGES.slice(0, 5)) add(`${name}/${p.name}`, v[p.name]);
				}
			}
			process.stdout.write(`run ${run + 1}/${args.runs} done\n`);
		}
	} finally {
		await browser.close();
		await new Promise((r) => server.httpServer.close(r));
	}

	// medians per metric; frame stats over every run's frames pooled
	const result = { label: args.label, profile: args.profile, runs: Number(args.runs), at: new Date().toISOString(), items: creds.items, scenarios: {} };
	for (const [name, s] of Object.entries(samples)) {
		const { gaps, ...rest } = s;
		result.scenarios[name] = { ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, median(v)])), ...(gaps ? frames(gaps) : {}) };
	}
	mkdirSync(DIR, { recursive: true });
	if (!args.cpu) writeFileSync(new URL(`${args.label}.json`, DIR), JSON.stringify(result, null, 2));
	console.log(table(result));
}

// ---- Report -------------------------------------------------------------------------------
/** Columns per kind of scenario (lower is better for all). ms unless named; bytes in KB. */
const COLS = {
	load: ['ready', 'fcp', 'lcp', 'cls', 'longest', 'tbt', 'layoutMs', 'styleMs', 'scriptMs', 'dom', 'requests', 'bytes'],
	submenu: ['latency', 'lag', 'steps', 'slideMs', 'stalls', 'maxGap', 'jump'],
	other: ['latency', 'longest', 'tbt', 'p95', 'max', 'stutters', 'anims', 'blanks', 'wheels', 'stalls', 'layouts', 'layoutMs', 'styleMs', 'scriptMs', 'heapMB', 'dom', 'scrolls', 'js', 'requests', 'bytes']
};
const fmt = (v) => (v == null ? '–' : Math.abs(v) < 1 && v !== 0 ? v.toFixed(3) : Math.round(v).toString());
const read = (l) => JSON.parse(readFileSync(new URL(`${l}.json`, DIR), 'utf8'));

/** One markdown table per kind of scenario; with `prev`, each cell reads "before → after (change)". */
function table(r, prev) {
	const out = [`## ${prev ? `${prev.label} → ` : ''}${r.label} (${r.profile} profile, ${r.runs} runs, ${r.items} items; medians, lower is better)`];
	for (const [kind, cols] of Object.entries(COLS)) {
		const rows = Object.entries(r.scenarios).filter(([n]) => (n.startsWith('submenu/') ? 'submenu' : n.startsWith('load/') || n.endsWith('/load') ? 'load' : 'other') === kind);
		if (!rows.length) continue;
		out.push('', `| ${kind === 'load' ? 'load' : 'scenario'} | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---:').join('|')}|`);
		for (const [name, s] of rows) {
			const cell = (k) => {
				const [x, y] = [prev?.scenarios[name]?.[k], s[k]];
				if (!prev) return fmt(y);
				const d = x ? Math.round(((y - x) / Math.abs(x)) * 100) : null;
				return `${fmt(x)} → ${fmt(y)}${d == null || d === 0 ? '' : ` (${d > 0 ? '+' : ''}${d}%)`}`;
			};
			out.push(`| ${name} | ${cols.map(cell).join(' | ')} |`);
		}
	}
	return out.join('\n');
}

/** Inclusive time per function: each sample counts once for every distinct function on its stack. */
function inclusive(label, match = /^(?!\((root|idle|program|anonymous|garbage collector)\))/) {
	const p = JSON.parse(readFileSync(new URL(`${label}.cpuprofile`, DIR), 'utf8'));
	const byId = new Map(p.nodes.map((n) => [n.id, n]));
	const up = new Map();
	for (const n of p.nodes) for (const c of n.children ?? []) up.set(c, n.id);
	const total = new Map();
	p.samples.forEach((id, i) => {
		const ms = (p.timeDeltas[i] ?? 0) / 1000;
		const seen = new Set();
		for (let n = id; n != null; n = up.get(n)) {
			const { functionName, url, lineNumber } = byId.get(n).callFrame;
			const k = `${functionName || '(anonymous)'}  ${url.split('/').pop()}:${lineNumber + 1}`;
			if (seen.has(k)) continue;
			seen.add(k);
			total.set(k, (total.get(k) ?? 0) + ms);
		}
	});
	const re = new RegExp(match);
	return [...total].filter(([k]) => re.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, ms]) => `${ms.toFixed(0).padStart(7)} ms  ${k}`).join('\n');
}

if (args.inclusive) console.log(inclusive(args.inclusive, positionals[0]));
else if (args.compare) console.log(table(read(positionals[1]), read(positionals[0])));
else await bench();
