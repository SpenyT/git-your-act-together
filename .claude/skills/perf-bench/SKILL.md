---
name: perf-bench
description: Benchmark and optimize the web app on a heavy (1200-item) account under realistic throttling: seed the data, record a baseline from a clean build, profile where the time goes (JS, style, layout, paint, compositing), fix one thing at a time, keep only what measures better, and lock wins in with perf e2e tests. Use when the user asks to optimize performance, measure load time / repaints / stutters / latency, compare before and after, or check a change for regressions on a busy account.
---

# Perf bench

Two scripts in `web/scripts/perf/` do the measuring; this is the loop around them. Numbers decide, never intuition: a fix that does not move a median is reverted, however reasonable it looked.

Run everything from `web/` with the pinned Node (from the Bash tool: `MSYS_NO_PATHCONV=1 fnm exec --using=24.22.3 -- cmd /c "…"`). Results, profiles and the seeded account live in `web/.perf/` (gitignored).

## 1. Data: a busy account

```
node scripts/perf/seed.mjs            # --items 1200 --email perf@example.com
```

Wipes and reseeds one account on the stack in `.env.local` (local Supabase by default): 1200 items (30 % subtasks, three levels), 60 projects (20 nested, two levels), items with no project, a backlog without due dates, waits between items and projects, labels, 500 logs. Deterministic (seeded PRNG), so runs compare. Point `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` at another stack only when the user asks: it writes data there.

## 2. Baseline from a clean build

The bench serves `build/` (the production bundle, via Vite's preview API on port 5190), never the dev server.

```
npm run build
node scripts/perf/bench.mjs --label before        # 5 runs, mid profile
```

The preview serves SvelteKit's own output (`.svelte-kit/output`), not `build/`: copying `build/` does not keep a baseline around. To re-bench the baseline, rebuild it from the stashed state.

The baseline must be the code without your changes: stash them (or `git diff > .perf/fixes.patch` and `git checkout -- src`), build, bench, then reapply. If the base branch moves, the baseline is stale: re-record it.

Profiles (`--profile`): `mid` (default: 4x CPU slowdown + DevTools Fast 4G, a mid-range laptop on a decent connection), `low` (6x CPU + Slow 4G, Lighthouse's mobile baseline), `none`. Report which one you used.

Scenarios (`--only`, comma list): `cold` (empty cache, signs in through the magic-link hash), `warm` (reload), `nav` (each tab from the nav, timed to its content showing), `scroll` (trackpad-like wheel on the board and the timeline), `interact` (open a ticket panel, open search), `first` (first visits: a fresh browser opens Today, then each tab once, its code not yet cached; `first/<tab>` with a plain DOM click, since keyboard and touch never hover, and `first-hover/<tab>` resting the mouse 150 ms on the link first, as a mouse user does; `js` counts the scripts downloaded during the step, `first*/load` is that browser's cold load). Run `first` on both `mid` and `low`: what it measures is mostly network, and `low` is where it shows.

The other `nav` scenarios run after a cold and a warm load, so every tab's code is already cached there: use `first` for anything about code splitting, preloading or prefetching. Anything fetched in the background must also leave `load/cold` (and `first*/load`) no slower: it competes with start-up.

Metrics, medians over runs, lower is better: `ready`/`latency` (until the page's content is on screen), `fcp`, `lcp`, `cls`, `longest` task and `tbt` (sum over 50 ms), frame gaps `p95`/`max` and `stutters` (frames over 50 ms), CDP `layouts`, `layoutMs`, `styleMs`, `scriptMs`, live `dom` elements, `requests`/`bytes`, `scrolls` (proof a scroll scenario actually moved: 0 means the wheel missed its scroller).

Known skews: the local stack neither gzips nor speaks HTTP/2, so network numbers are pessimistic next to production; the skew is the same before and after.

## 3. Find where the time goes

```
npx vite build --minify false                    # readable names
node scripts/perf/bench.mjs --label prof --cpu cold,timeline,scroll-board
```

Steps: `cold warm board timeline calendar organize study today scroll-board scroll-timeline open-ticket search`. For each it prints JS self time per function and file, and the main thread's self time per kind of work from a Chrome trace (Layout, Paint, `Document::recalcStyle`, `PaintArtifactCompositor::Update`, `IntersectionObserverController::computeIntersections`, `HitTest` …), and saves `.perf/prof-<step>.cpuprofile` and `.trace.json` (open them in DevTools' Performance panel).

Reading it:
- `(program)` dominating the JS view means native work: read the trace part.
- Inclusive time per function points at components that render too much: `node scripts/perf/bench.mjs --inclusive prof-cold ["Select|TodayCard"]` (a saved profile, optional regex).
- Big `dom` on a page that shows little: something renders hidden content (a closed list, an off-screen panel).
- Compositing/hit-test/intersection time while scrolling: too many layers or `content-visibility: auto` elements; measure with and without.
- JS `slide`/`fade`/`css_to_keyframe`/`animate` on scroll or open: Svelte transitions running on rows that only appeared (progressive rendering), not ones the user moved.

## 4. Fix, one at a time

Prefer, in order: not rendering what isn't seen (closed popovers, hidden dialogs, rows past the screen); not recomputing what didn't change (a `$derived` lookup map over a scan per row; lazy getters for per-row detail); fewer boundary crossings into WASM (one batched call, not one per item); starting network work earlier (parallel, not a waterfall); caching expensive constructors (`Intl.*`). CSS before JS for motion; no layout reads inside loops.

Preloading, as found on 2026-12-06 (SvelteKit 3):
- The `(app)` layout preloads every tab's code once the data is in and the browser is idle (`preloadCode`). It takes a **route id** (`/(app)/board`), not a path: a path silently preloads nothing in a production build (dev only warns). Check with `js`: a preloaded tab downloads 0 scripts on its first visit.
- Don't use `data-sveltekit-preload-code="eager"` for this: it fetches as the links mount, in the middle of start-up.
- `data-sveltekit-preload-data="hover"` (on `<body>`) already preloads on `touchstart`/`mousedown` too (Kit's tap priority is below hover), so `"tap"` would only take the desktop hover preload away; it can't help phones.
- Measured (5 runs): plain-click first visits 8–24 % faster on `mid`, 11–31 % on `low`; cold load unchanged (A/A noise ±4 %).

After each fix: `npm run build`, `node scripts/perf/bench.mjs --label after-<fix> --only <affected>`, then `node scripts/perf/bench.mjs --compare before after-<fix>`. Keep it only if its scenarios improve and nothing else regresses; otherwise revert it.

Noise: running the same build twice moved board medians by 15–25 % (5 runs, `mid`). Before calling a change a win or a regression, compare it to that: run the build again as a second label (an A/A run) when a number is close. Run the affected scenarios with `--runs 5` before claiming a number (3 is fine while exploring).

## 5. Lock it in

- Add or tighten a test in `web/e2e/perf.e2e.ts` (the `perf` Playwright project, its own CI shard): deterministic DOM counts (no hidden options rendered, rows built) are better guards than frame-time thresholds. Run it on your own port: copy `playwright.config.ts` to an untracked config with another port and `reuseExistingServer: false`, never the user's 5173.
- Unit-test pure logic you changed (vitest), as for any change.
- Report the before/after table from `--compare` in the PR, with the profile and run count.

## Rules

- One fix per measurement. Never stack untested changes and credit them together.
- Never weaken an existing perf assertion to get green (CLAUDE.md).
- Design-visible changes (capping what a card shows, removing an animation the user sees) are the user's call: measure, then ask.
