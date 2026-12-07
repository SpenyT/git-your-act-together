# Slices

One PR per slice, into `dev`. A slice is done when its checks pass **and** its row in the gate table is green against the committed baseline. Update the status column in the same PR.

Baseline: `docs/perf/svelte-baseline/` (dev `9defbf0`, 1200 items, 10 runs, `mid` and `low`, plus the A/A noise comparison). Gate results go in `docs/perf/solid-port.md`.

| Slice | Covers | Gated by | Status |
|---|---|---|---|
| S0 scaffold | `web-solid/` with Vite 8, `vite-plugin-solid`, TS, Paraglide on `web/messages`, `app.css`, the `#lib` alias to `../web/src/lib`; `guard.mjs` and `ci.yml` cover it; `bench.mjs --app web-solid`; Playwright `APP=solid`; a Cloudflare Pages preview | build size; `first/load` of an empty shell (record only) | todo |
| S1 state | the 7 modules in `web/src/lib/state/` (`data` 1,242 lines, `vault` 380, `ui`, `theme`, `filters`, `board-prefs`, `timer-prefs`) as Solid stores | their vitest suites; `--cpu cold` script time for data load (record only, no UI yet) | todo |
| S2 shell | root layout, nav bar, `(app)` auth guard, login, OAuth consent, error page, Today | `cold`, `warm`, `first/load`, `nav/today` | todo |
| S3 organize | `organize/labels`, `organize/projects` (smallest tabs first) | `nav/organize`, `first/organize`, `first-hover/organize` | todo |
| S4 study | study page, FocusScene, timer prefs | `nav/study`, `first/study` | todo |
| S5 calendar | calendar page | `nav/calendar`, `first/calendar` | todo |
| S6 import | import page | its e2e; no bench scenario yet (add one if the page is heavy) | todo |
| S7 settings | settings page | its e2e | todo |
| S8 board | board page, TicketCard, TicketPanel, CommitBar, AddItemDialog | `nav/board`, `first/board`, `scroll/board`, `interact/open-ticket`, `interact/search` | todo |
| S9 timeline | timeline page (2,138 lines), last | `nav/timeline`, `first/timeline`, `scroll/timeline` | todo |
| S-public | welcome (+ Sections), privacy, terms, assistants; prerender script; CSP hashes; 404; version poll | `first/load` of welcome; prerendered HTML size | todo |
| Cutover | rename `web-solid/` to `web/`, drop Svelte tooling; teach `tooltip-rule.mjs`, `guard.mjs` and the three source-reading tests `.tsx`; update PRODUCT.md and CLAUDE.md | full bench, 10 runs, `mid` and `low`, against the committed baseline **and** a Svelte run beside it; full e2e on desktop, phone and perf projects | todo |

Notes
- Tabs not yet ported are missing from the Solid nav. Use `--tabs` so the per-tab scenarios only visit tabs that exist.
- Shared components (Tooltip, Select, dialogs) are ported by the first slice that needs them, with their own e2e or unit coverage, and reused after.
- Order inside a bucket can change if a dependency demands it: say so in the PR.
- Production stays on Svelte until the cutover is merged to `main` with the user's go-ahead.
