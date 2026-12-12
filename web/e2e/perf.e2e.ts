import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { test, expect } from './fixtures.js';

// The WASM engine is a 300 KB download that only signed-in pages use. Public pages must not
// fetch it: it would block the one page that has to load fast for people who haven't signed in.
for (const path of ['/welcome', '/login']) {
	test(`${path} does not download the WASM engine`, async ({ page }) => {
		const wasm: string[] = [];
		page.on('request', (r) => r.url().endsWith('.wasm') && wasm.push(r.url()));
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await page.waitForLoadState('networkidle');
		expect(wasm, 'no WASM request on a public page').toEqual([]);
	});
}

test('signed-in pages still get the engine (the plan appears)', async ({ signedIn: page }) => {
	// signedIn waits for Today, which renders from the planner: it only works if the engine started
	await expect(page.getByRole('region', { name: "Today's plan" })).toBeVisible();
});

// The bare domain is what most visitors type. The app's own guard would send them to /welcome only
// after downloading the whole app shell, so the saved-session check in theme.js does it up front: a
// second document request for /welcome, rather than a client-side redirect inside the first page.
test('a signed-out visit to / goes to the landing page before the app loads', async ({ page }) => {
	const documents: string[] = [];
	page.on('request', (r) => r.isNavigationRequest() && documents.push(new URL(r.url()).pathname));
	await page.goto('/');
	await expect(page).toHaveURL(/\/welcome$/);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	expect(documents).toEqual(['/', '/welcome']);
});

// The landing demo is a fixed 640px stage scaled to its column. It used to be scaled by JavaScript,
// so it painted at full size and shrank once the app loaded. CSS does it now: it fits, and no script
// sets a size on it.
test('the landing demo is sized by CSS and fits its column', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto('/welcome');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	const frame = page.locator('.frame');
	await expect(frame).not.toHaveAttribute('style', /--(s|fit)/);
	const [f, scene] = await Promise.all([frame.boundingBox(), page.locator('.scene').boundingBox()]);
	expect(f && scene && scene.width <= f.width + 1).toBe(true);
});

// The tools for rearranging Today (drag, resize, the add tray) are only needed by people who press
// Edit, so their code is fetched then and not with the page.
test('the layout tools are fetched when Edit is pressed, not before', async ({ signedIn: page }) => {
	const tools: string[] = [];
	page.on('request', (r) => /TileChrome|LayoutBar/.test(r.url()) && tools.push(r.url()));
	await expect(page.locator('[data-card="today"]')).toBeVisible();
	await page.waitForLoadState('networkidle');
	expect(tools, 'not fetched with Today').toEqual([]);
	await page.getByRole('button', { name: 'Edit layout' }).click();
	await expect(page.getByRole('group', { name: /^Today's plan, / })).toBeVisible();
	expect(tools.length).toBeGreaterThan(0);
});

test('dragging a card across Today keeps every frame under a long task (50 ms)', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 2000 });
	await page.getByRole('button', { name: 'Edit layout' }).click();
	await expect(page.getByRole('group', { name: /^Study year, / })).toBeVisible();
	await page.evaluate(() => {
		const w = window as unknown as { long: number[] };
		w.long = [];
		new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push(e.duration))).observe({ type: 'longtask' });
	});
	const g = (await page.locator('[data-card="year"] .grip').boundingBox())!;
	const t = (await page.locator('[data-card="commit"]').boundingBox())!;
	await page.mouse.move(g.x + 20, g.y + 10);
	await page.mouse.down();
	await page.mouse.move(t.x + 100, t.y + 60, { steps: 40 });
	await page.mouse.up();
	await page.waitForTimeout(400);
	const long = await page.evaluate(() => (window as unknown as { long: number[] }).long);
	expect(Math.max(0, ...long), 'longest task while dragging').toBeLessThan(50);
});

/** A busy account: 800 tickets in 20 projects, with subtasks and waits, loaded and settled in the page. */
async function busy(page: Page, db: SupabaseClient) {
	test.setTimeout(60_000);
	const projects = Array.from({ length: 20 }, (_, i) => ({ id: crypto.randomUUID(), code: `P${i + 1}`, name: `Project ${i + 1}` }));
	expect((await db.from('projects').insert(projects)).error).toBeNull();
	const day = (n: number) => new Date(Date.now() + (1 + (n % 60)) * 86_400_000).toISOString();
	const items = Array.from({ length: 800 }, (_, i) => ({
		id: crypto.randomUUID(),
		project_id: projects[i % 20].id,
		title: `Ticket ${i + 1}`,
		due_at: day(i),
		est_minutes: 30,
		difficulty: 1 + (i % 5),
		status: (['todo', 'todo', 'doing', 'review', 'done'] as const)[i % 5]
	}));
	expect((await db.from('items').insert(items)).error).toBeNull();
	const kids = items.slice(0, 50).flatMap((p, i) => [1, 2].map((k) => ({ parent_id: p.id, title: `Step ${k} of ${i + 1}`, est_minutes: 15, difficulty: 2 })));
	expect((await db.from('items').insert(kids)).error).toBeNull();
	// (the server's wait guard walks the whole tree per row, so a few: a hundred hit the statement timeout)
	const deps = items.slice(100, 120).map((t, i) => ({ item_id: t.id, on_item: items[i].id }));
	expect((await db.from('deps').insert(deps)).error).toBeNull();

	await page.setViewportSize({ width: 1600, height: 1000 });
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible({ timeout: 15_000 });
	await page.waitForLoadState('networkidle');
	// the inserts' live-sync messages can still arrive and refresh the data: let them, before measuring
	await page.waitForTimeout(2000);
}

// Opening the board used to scan every ticket once per card and render all of them: a multi-second freeze.
test('the board opens a busy account without a long task (50 ms)', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.evaluate(() => {
		const w = window as unknown as { long: number[] };
		w.long = [];
		new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push(e.duration))).observe({ type: 'longtask' });
	});
	// a DOM click: Playwright's own click works out every accessible name on the page first, a long task of its own
	await page.evaluate(() => (document.querySelector('a[href^="/board"]') as HTMLElement).click());
	await expect(page.locator('.tk').first()).toBeVisible();
	await page.waitForTimeout(400);
	const long = await page.evaluate(() => (window as unknown as { long: number[] }).long);
	expect(Math.max(0, ...long), 'longest task opening the board').toBeLessThan(50);
});

// The add-item dialog sits in every page, closed, with a list of every open item to wait on: built while closed,
// its options were most of each page's elements and a long task on every load (scripts/perf/bench.mjs).
test('a closed list builds no options, and builds them when opened', async ({ account: { page, db } }) => {
	await busy(page, db);
	expect(await page.locator('[role="option"]').count(), 'options in the page while every list is closed').toBe(0);
	await page.goto('/organize/projects');
	await page.getByRole('button', { name: 'New project', exact: true }).click();
	await page.locator('dialog[open] button[aria-haspopup="listbox"]').first().click();
	await expect(page.locator('[role="listbox"]:popover-open [role="option"]').first()).toBeVisible();
});

// Opening the timeline scanned every item once per row (its subtasks, its project), asked the engine for
// each row's waits, and built every route at once: a freeze on a busy account.
test('the timeline opens a busy account without a long task (50 ms)', async ({ account: { page, db } }) => {
	await busy(page, db);
	// watching from the page's first script: an observer added later missed the freeze
	await page.addInitScript(() => {
		const w = window as unknown as { long: { at: number; ms: number }[] };
		w.long = [];
		new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push({ at: e.startTime, ms: e.duration }))).observe({ type: 'longtask', buffered: true });
	});
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await page.waitForTimeout(3000);
	const from = await page.evaluate(() => performance.now());
	// a plain DOM click: Playwright's own click walks the page for its trace, a long task of its own (as on the board)
	await page.evaluate(() => (document.querySelector('a[href="/timeline"]') as HTMLElement).click());
	await expect(page.locator('.track').first()).toBeVisible();
	await page.waitForTimeout(1000);
	const long = await page.evaluate((t) => (window as unknown as { long: { at: number; ms: number }[] }).long.filter((e) => e.at >= t).map((e) => e.ms), from);
	expect(Math.max(0, ...long), 'longest task opening the timeline').toBeLessThan(50);
});

// On a wide screen the ticket panel slides in beside the board, and the board narrows with it: smooth only
// while each frame lays out no more than the cards in view.
test('opening a ticket on a busy board keeps every frame under 50 ms', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.getByRole('link', { name: 'Board' }).first().click();
	await expect(page.locator('.tk').first()).toBeVisible();
	// the heavy case: detailed cards, and a few hundred of them loaded by scrolling, then back to the top
	await page.getByRole('button', { name: 'Detailed' }).click();
	for (let i = 0; i < 6; i++) {
		await page.locator('.cols').evaluate((e) => e.scrollTo(0, e.scrollHeight));
		await page.waitForTimeout(250);
	}
	await page.locator('.cols').evaluate((e) => e.scrollTo(0, 0));
	expect(await page.locator('.tk').count()).toBeGreaterThan(250);
	await page.waitForTimeout(1000);
	await page.evaluate(() => {
		const w = window as unknown as { gaps: number[] };
		w.gaps = [];
		let last = performance.now();
		const tick = (now: number) => {
			w.gaps.push(now - last);
			last = now;
			if (w.gaps.length < 60) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	});
	// a plain DOM click: Playwright's own click walks the page for its trace, a frame of its own
	await page.evaluate(() => (document.querySelectorAll('.tk')[2] as HTMLElement).click());
	await expect(page.locator('.panel')).toBeVisible();
	await page.waitForTimeout(1000);
	const gaps = await page.evaluate(() => (window as unknown as { gaps: number[] }).gaps.slice(1));
	expect(Math.max(0, ...gaps), 'longest frame while the panel opens').toBeLessThan(50);
});

// Dragging a node on a busy chart: the node follows the pointer, the wax is drawn, and nothing re-lays out the other rows.
test('dragging a node on a busy timeline keeps every frame under 50 ms', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.locator('a[href="/timeline"]').first().click();
	await expect(page.locator('.track button.st').first()).toBeVisible();
	await page.waitForTimeout(2500);
	const box = (await page.locator('.track button.st').first().boundingBox())!;
	const day = parseFloat(await page.locator('.tl').evaluate((el) => getComputedStyle(el).getPropertyValue('--day'))) || 42;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.evaluate(() => {
		const w = window as unknown as { gaps: number[]; on: boolean };
		w.gaps = [];
		w.on = true;
		let last = performance.now();
		const tick = (now: number) => {
			w.gaps.push(now - last);
			last = now;
			if (w.on) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	});
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + day, y, { steps: 10 });
	await page.mouse.move(x + 3 * day, y, { steps: 20 });
	await page.mouse.up();
	await page.waitForTimeout(1000);
	const gaps = await page.evaluate(() => {
		const w = window as unknown as { gaps: number[]; on: boolean };
		w.on = false;
		return w.gaps.slice(1);
	});
	expect(Math.max(0, ...gaps), 'longest frame while a node is dragged').toBeLessThan(50);
});

// A view transition holds back every frame until the new page is built (hundreds of ms on a busy account),
// so a tab change must not start one: the page fades in with a CSS animation instead.
test('changing tab on a desktop starts no view transition', async ({ signedIn: page }) => {
	await page.evaluate(() => {
		(window as unknown as { vt: number }).vt = 0;
		document.startViewTransition = () => {
			(window as unknown as { vt: number }).vt++;
			return undefined as never;
		};
	});
	const nav = page.getByRole('navigation', { name: 'Main' }).first();
	for (const name of ['Calendar', 'Timeline', 'Today']) {
		await nav.getByRole('link', { name }).click();
		await expect(page).toHaveURL(name === 'Today' ? /\/$/ : new RegExp(name.toLowerCase()));
	}
	expect(await page.evaluate(() => (window as unknown as { vt: number }).vt)).toBe(0);
});

// A busy board holds hundreds of tooltips. Building each one's popover up front was most of a page's render
// (the calendar's Tooltips alone: 160 ms at 4x CPU); now a tip is built the first time its trigger is hovered or focused.
test('a busy board builds no tooltip until one is asked for', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.evaluate(() => (document.querySelector('a[href^="/board"]') as HTMLElement).click());
	await expect(page.locator('.tk').first()).toBeVisible();
	await page.getByRole('button', { name: 'Detailed' }).click(); // the cards with their hints
	await page.waitForTimeout(400);
	const tips = page.locator('[role="tooltip"]');
	expect(await page.locator('.tk .tt').count(), 'hints on the cards').toBeGreaterThan(20);
	expect(await tips.count(), 'tooltips built before any hover').toBeLessThan(5);
	await page.locator('.tk .tt > *').first().hover(); // a card's first hint, whichever it is
	await expect(page.locator('[role="tooltip"]:popover-open')).toHaveCount(1);
});

// Rows built as the chart scrolls were there all along, so they appear without sliding in. Svelte's slide() still reads
// each row's computed style at duration 0, a style pass per row: a fifth to two fifths of a busy chart's scroll time.
test('the rows a busy timeline builds as it scrolls read no computed style', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.evaluate(() => (document.querySelector('a[href^="/timeline"]') as HTMLElement).click());
	await expect(page.locator('.track').first()).toBeVisible();
	await page.waitForTimeout(1000);
	const first = () => page.locator('.label').first().getAttribute('data-ln');
	const before = await first();
	await page.evaluate(() => {
		const w = window as unknown as { styles: number };
		w.styles = 0;
		const own = window.getComputedStyle;
		window.getComputedStyle = (...a) => (w.styles++, own(...a));
	});
	const box = (await page.locator('.scroller').boundingBox())!;
	await page.mouse.move(box.x + 300, box.y + box.height / 2);
	for (let i = 0; i < 15; i++) {
		await page.mouse.wheel(0, 600);
		await page.waitForTimeout(60);
	}
	await page.waitForTimeout(500);
	expect(await first(), 'other rows built as it scrolled').not.toBe(before);
	expect(await page.evaluate(() => (window as unknown as { styles: number }).styles), 'computed style reads').toBeLessThan(10);
});

// Only the lines near the view are built. Rows built in batches as the chart scrolled stayed in the page, and after a
// full scroll every style pass walked all of them: opening an item took 1.4 s on a busy account at 4x CPU.
for (const [width, name] of [
	[1600, 'in its own box'],
	[600, 'with the page (narrow screen)']
] as const) {
	test(`a busy timeline scrolled to its end ${name} builds a few screens of rows and shows its last one`, async ({ account: { page, db } }) => {
		await busy(page, db);
		await page.setViewportSize({ width, height: 1000 });
		await page.evaluate(() => (document.querySelector('a[href^="/timeline"]') as HTMLElement).click());
		await expect(page.locator('.track').first()).toBeVisible();
		await page.waitForTimeout(1000);
		const all = await page.evaluate(() => document.querySelectorAll('.track').length);
		// what scrolls: the chart's own box on a wide screen, else the page
		const scroll = (to: number) =>
			page.evaluate(
				([to, own]) => {
					const box = own ? (document.querySelector('.scroller') as HTMLElement) : (document.scrollingElement as HTMLElement);
					box.scrollTop = to < 0 ? box.scrollHeight : to;
					return box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
				},
				[to, width >= 900] as const
			);
		// to the end, again as the heights of the lines drawn replace the guesses, until it stays there
		for (let i = 0; i < 20 && !(await scroll(-1)); i++) await page.waitForTimeout(150);
		await page.waitForTimeout(500);
		expect(await scroll(-1), 'at the end').toBe(true);
		const built = await page.locator('.track').count();
		expect(built, 'routes built at the end').toBeLessThan(80);
		expect(built).toBeLessThanOrEqual(all + 80);
		const last = await page.evaluate(() => {
			const t = [...document.querySelectorAll('.track')].at(-1)!.getBoundingClientRect();
			return t.bottom <= innerHeight + 1 && t.top >= 0;
		});
		expect(last, 'the last route is on screen').toBe(true);
	});
}

// Deep inside a long project its header still sticks under the days, though the line it was built on is far above.
test('a busy timeline keeps the header of the project in view stuck under the days', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.evaluate(() => (document.querySelector('a[href^="/timeline"]') as HTMLElement).click());
	await expect(page.locator('.track').first()).toBeVisible();
	await page.waitForTimeout(1000);
	for (const y of [1500, 2500, 6000]) {
		await page.locator('.scroller').evaluate((e, y) => (e.scrollTop = y), y);
		await page.waitForTimeout(600);
		const stuck = await page.evaluate(() => {
			const under = document.querySelector('.scale')!.getBoundingClientRect().bottom;
			return [...document.querySelectorAll('.project-label')].some((h) => Math.abs(h.getBoundingClientRect().top - under) < 3);
		});
		expect(stuck, `a project header under the days at ${y} px`).toBe(true);
	}
});

// A focused node stays in the page however far the chart scrolls away from it: the keyboard is never dropped on the body.
test('a focused node on a busy timeline stays focused when the chart scrolls far away', async ({ account: { page, db } }) => {
	await busy(page, db);
	await page.evaluate(() => (document.querySelector('a[href^="/timeline"]') as HTMLElement).click());
	await expect(page.locator('.track button.st').first()).toBeVisible();
	await page.waitForTimeout(1000);
	await page.locator('.track button.st').first().focus();
	const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
	await page.locator('.scroller').evaluate((e) => (e.scrollTop = e.scrollHeight));
	await page.waitForTimeout(800);
	expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'still focused').toBe(label);
	await page.keyboard.press('Shift+Tab'); // and the keyboard carries on from there
	expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
});

// A long list builds its rows as it scrolls near its end. An IntersectionObserver did it, and on a slow CPU Chrome
// sometimes reported the end out of reach once, then never again once it came in: the list sat at its end, half built.
// (The timeline builds only the lines near the view now: its end is the windowed tests above.)
for (const [tab, list, more] of [['board', '.cols', '.more-bar']] as const) {
	test(`a busy ${tab} scrolled to its end on a slow CPU builds every row`, async ({ account: { page, db } }) => {
		await busy(page, db);
		test.setTimeout(150_000);
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
		await page.evaluate((t) => (document.querySelector(`a[href^="/${t}"]`) as HTMLElement).click(), tab);
		await expect(page.locator(more)).toBeAttached();
		const box = (await page.locator(list).boundingBox())!;
		await page.mouse.move(box.x + 300, box.y + box.height / 2);
		// at the end: scrolled as far as it goes
		const end = () => page.locator(list).evaluate((e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 2);
		let still = 0;
		while (await page.locator(more).count()) {
			still = (await end()) ? still + 1 : 0;
			expect(still * 40, `the ${tab} sat at its end with rows still to build`).toBeLessThan(3000);
			await page.mouse.wheel(0, 600);
			await page.waitForTimeout(40);
		}
	});
}

// Organize built every project's row in the task that opened it: with 60 projects, one long task (scripts/perf/bench.mjs
// `tour`). It builds a screenful first and the rest a batch a frame after, and the card does not animate as they land.
test('Organize builds a screenful of projects first, then the rest, and its card does not grow visibly', async ({ account: { page, db } }) => {
	const projects = Array.from({ length: 60 }, (_, i) => ({ id: crypto.randomUUID(), code: `P${i + 1}`, name: `Project ${i + 1}` }));
	expect((await db.from('projects').insert(projects)).error).toBeNull();
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible({ timeout: 15_000 });
	await page.waitForTimeout(1500); // past the session's entrance, when a card's height animates again
	const grew = () => page.evaluate(() => (window as unknown as { grew: number }).grew);
	const first = await page.evaluate(
		() =>
			new Promise<number>((done) => {
				const w = window as unknown as { grew: number };
				w.grew = 0;
				const animate = Element.prototype.animate;
				Element.prototype.animate = function (...a) {
					if (this.matches('ul.cards')) w.grew++; // smoothHeight animating the cards' height
					return animate.apply(this, a);
				};
				(document.querySelector('a[href^="/organize"]') as HTMLElement).click();
				const look = () => {
					const rows = document.querySelectorAll('main .cards > li').length;
					if (rows) done(rows);
					else requestAnimationFrame(look);
				};
				requestAnimationFrame(look);
			})
	);
	expect(first, 'rows in the first frame that shows the list').toBeLessThan(60);
	expect(first, 'a screenful').toBeGreaterThanOrEqual(15);
	await expect(page.locator('main .cards > li')).toHaveCount(60);
	await page.waitForTimeout(500);
	expect(await grew(), 'height animations of the card while its rows landed').toBe(0);
	// a change the user makes still animates: a new project grows the card
	await page.getByRole('button', { name: 'New project', exact: true }).click();
	await page.getByRole('dialog').getByRole('textbox').first().fill('P61');
	await page.getByRole('button', { name: 'Create project' }).click();
	await expect(page.locator('main .cards > li')).toHaveCount(61);
	await expect.poll(grew).toBeGreaterThan(0);
});

// The sidebar's sub-menu slid open by animating its height, which only the main thread can work out: while a
// page change ran (20-130 ms), the slide froze. It now moves only transform and opacity, which the compositor
// animates on its own thread, so it keeps going while the page builds. The menu sliding shut is only a picture
// of the old one: nothing in it can be clicked, focused or selected.
test('the sidebar sub-menu slides with transform and opacity only, and the one closing is out of reach', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const nav = page.getByRole('navigation', { name: 'Main' }).first();
	// every animation started on the sidebar's links and menus, and what it moves
	await page.evaluate(() => {
		const w = window as unknown as { moved: Set<string> };
		w.moved = new Set();
		const animate = Element.prototype.animate;
		Element.prototype.animate = function (frames, opts) {
			if (this.closest('.side nav') && Array.isArray(frames)) for (const k of frames) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite'].includes(p)) w.moved.add(p);
			return animate.call(this, frames, opts);
		};
	});
	const props = () =>
		page.evaluate(() => {
			const w = window as unknown as { moved: Set<string> };
			const seen = [...w.moved].sort();
			w.moved.clear();
			return seen;
		});
	// let the link's colour transition run out, so only the slide is left to look at
	const settled = () => page.waitForFunction(() => !document.querySelector('.side nav')!.getAnimations({ subtree: true }).some((a) => a.playState === 'running'));

	await nav.getByRole('link', { name: 'Board' }).click();
	await expect(page).toHaveURL(/\/board/);
	await settled();
	const opening = await props();
	expect(opening.length, 'the sub-menu animates').toBeGreaterThan(0);
	expect(opening.filter((p) => p !== 'transform' && p !== 'opacity'), 'opening').toEqual([]);

	await nav.getByRole('link', { name: 'Organize' }).click();
	// on the first frame with Organize's menu, the Board one is still there, closing
	const closing = await (
		await page.waitForFunction(
			() => {
				const subs = [...document.querySelectorAll<HTMLElement>('.side nav .subwrap')];
				if (!subs.some((s) => s.querySelector('a[href^="/organize"]'))) return false;
				const el = subs.find((s) => s.querySelector('a[href^="/board"]'));
				return el ? { inert: !!el.closest('[inert]'), hidden: el.getAttribute('aria-hidden'), select: getComputedStyle(el).userSelect } : 'gone';
			},
			null,
			{ polling: 'raf' }
		)
	).jsonValue();
	expect(closing).toEqual({ inert: true, hidden: 'true', select: 'none' });

	// once it is over, the old menu is gone, nothing is left moved, and the links sit where the layout puts them
	await settled();
	expect((await props()).filter((p) => p !== 'transform' && p !== 'opacity'), 'closing and opening').toEqual([]);
	expect(await page.locator('.side nav .subwrap').count()).toBe(1);
	expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.side nav > *')].filter((e) => e.getAnimations().length || e.style.transform).length)).toBe(0);
});

// Today built every card in the task that opened it: one long task (4x CPU: about 250 ms of cards, scripts/perf/bench.mjs
// `warm`). The first card comes with the page and the rest a task each after, while the page fades in; a tile keeps its
// size while its card is on the way, so nothing moves.
test('Today builds its cards one task at a time, in tiles that already have their size', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.locator('a[href^="/timeline"]:visible').first().click();
	await expect(page).toHaveURL(/\/timeline/);
	const first = await page.evaluate(
		() =>
			new Promise<{ tiles: number; cards: number; sizes: string[] }>((done) => {
				(document.querySelector('a[href="/"]') as HTMLElement).click();
				const look = () => {
					const tiles = [...document.querySelectorAll<HTMLElement>('main .tiles > .tile')];
					if (tiles.length) done({ tiles: tiles.length, cards: document.querySelectorAll('main .tile > .body').length, sizes: tiles.map((t) => `${t.offsetWidth}x${t.offsetHeight}`) });
					else requestAnimationFrame(look);
				};
				look();
			})
	);
	expect(first.cards, 'cards built with the page').toBeLessThan(first.tiles);
	expect(first.cards).toBeGreaterThanOrEqual(1);
	await expect(page.locator('main .tile > .body')).toHaveCount(first.tiles);
	const sizes = await page.locator('main .tiles > .tile').evaluateAll((ts) => ts.map((t) => `${(t as HTMLElement).offsetWidth}x${(t as HTMLElement).offsetHeight}`));
	expect(sizes, 'the tiles had their size before their cards came').toEqual(first.sizes);
});

test('Calendar builds its day rail one task after the month, without moving the month', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(page.locator('main[aria-busy="false"]')).toBeVisible();
	const first = await page.evaluate(
		() =>
			new Promise<{ cells: number; rails: number; month: string }>((done) => {
				(document.querySelector('a[href="/calendar"]') as HTMLElement).click();
				const look = () => {
					const cal = document.querySelector<HTMLElement>('main .cal');
					const cells = document.querySelectorAll('main .grid .cell').length;
					if (cal && cells) done({ cells, rails: document.querySelectorAll('main aside.panel .rail').length, month: `${cal.offsetWidth}x${cal.offsetHeight}` });
					else requestAnimationFrame(look);
				};
				look();
			})
	);
	expect(first.rails, 'the rail is not built with the month').toBe(0);
	await expect(page.locator('main aside.panel .rail')).toHaveCount(1);
	const month = await page.locator('main .cal').evaluate((c) => `${(c as HTMLElement).offsetWidth}x${(c as HTMLElement).offsetHeight}`);
	expect(month, 'the month kept its size when the rail came').toBe(first.month);
});
