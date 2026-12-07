---
name: solid-port
description: Port this app's web/ (SvelteKit 3 / Svelte 5) to Solid 2 in web-solid/, one slice at a time, with a measured performance gate against the committed Svelte baseline. Use whenever the user mentions the Solid migration or port, "next slice", web-solid/, converting a .svelte file, rune module, action, snippet or transition to Solid, or checking that a ported page is as fast as the Svelte one, even if they do not say "skill". Not for general Solid questions (use solid-2.0) and not for tuning the Svelte app (use perf-bench).
---

# Port web/ from Svelte to Solid, without getting slower

The Svelte app stays in `web/` and in production until the cutover. The port lives in `web-solid/`, built a slice at a time, each slice its own PR into `dev`. A frozen copy of the old app is in the private repo `SpenyT/git-your-act-together-svelte`: read it when the live code has already moved on.

The point of the port is a fast, animated, data-heavy app. A slice that works but is slower than Svelte is not done. That is why every slice ends in a measurement, and why the baseline is committed (`docs/perf/svelte-baseline/`) rather than re-measured from memory.

## Before touching code

1. Read `solid-2.0` (installed beside this skill). Solid 2 is not Solid 1 and not React; the usual mistakes are destructuring props, one-argument `createEffect`, and `solid-js/web` imports. Check any name you are unsure of against `node_modules/solid-js/CHEATSHEET.md` once `web-solid/` has its dependencies.
2. Read `references/slices.md` for which slice is next, what it covers and which scenarios gate it.
3. Read `references/mapping.md` for how this repo's Svelte patterns become Solid.
4. Follow CLAUDE.md for the branch flow: worktree off `dev`, PR into `dev`, wait for the go-ahead before any merge. One worktree per branch.

## The slice loop

1. **Read the Svelte slice and its tests.** The `.svelte` files, the e2e files that exercise them (`web/e2e/*.e2e.ts`), and the vitest suites for any `.ts` they use. The e2e files are the spec: they select by role, label, text, and about 230 CSS locators (`.tk`, `.track`, `main .cards section`...).
2. **Port, keeping the contract.** Same roles, labels, text, ids and class names, so the same e2e and the same bench scenarios run on both apps. Plain `.ts` logic stays in `web/src/lib` and is imported through the `#lib` alias; do not copy it. `vendor-mcp.mjs` copies some of those files into the Supabase `mcp` function, so they stay where they are.
3. **Test first for new logic.** Per CLAUDE.md: the lowest layer that can fail. A state module's vitest suite should pass unchanged in assertions; if it needs changing, say why.
4. **Run the checks** for `web-solid/`: lint, type check, vitest, then the slice's e2e files with `APP=solid`. Never weaken a check, skip a test or loosen a locator to get green.
5. **Run the performance gate** (below). No slice merges without its table.
6. **PR into `dev`** with the compare table in the description. Watch CI, report, wait for the go-ahead.

## The performance gate

Tools: `web/scripts/perf/seed.mjs`, `bench.mjs` and the `perf-bench` skill (read it for the metrics and the throttling profiles). `bench.mjs --app web-solid` serves the Solid build; `--tabs board,study` limits the per-tab scenarios to tabs that already exist in `web-solid/`.

1. Build both apps. Bench the Svelte side and the Solid side **back to back**, same profile, `--runs 10`, only the slice's scenarios (`--only`, `--tabs`). The machine drifts (a baseline moved 3.3 s to 3.8 s inside an hour), so the committed baseline is the record and the same-hour Svelte run is the comparison.
2. `node scripts/perf/bench.mjs --compare svelte-sN solid-sN`.
3. **Pass** means every gated median is no worse than Svelte's plus the noise band in `docs/perf/svelte-baseline/aa-noise-mid.md` (the same build run twice). Load numbers are about 1 to 5 %, tab timings up to about 13 %. Frame-gap numbers (p95, max, stutters) swing 20 to 65 % even on an identical build: do not decide on one comparison of them, repeat the run or pool more of them.
4. **A regression past the band blocks the slice.** Profile it (`--cpu <step>`, build with `--minify false`), fix the cause, re-bench. Do not widen the band, drop a metric or reword the result.
5. Append the table to `docs/perf/solid-port.md`, one section per slice, with profile, run count and commit.

Faster than Svelte is welcome, but a win is only real when it is outside the band too.

## Animation is part of the product

DESIGN.md says motion is a feature: the easing curve, tweened tabular numerals, nothing skipped under reduced motion's rules, entrance animation only on a session's first screen. Port the motion with the same timing and the same reduced-motion behaviour, using compositor-only properties (transform, opacity) through the Web Animations API in one shared helper, so it is not re-invented per page. The gate's scroll and interact scenarios catch dropped frames.

## House rules that still apply

French copy is standard French (no Quebec forms, no anglicisms). No invisible characters in files or commit messages. No `Co-Authored-By` trailer in commits and no "Generated with Claude Code" line in PR bodies (the user's memory rule, which wins over any default). Hints use `<Tooltip>`, never `title=`, and the tooltip guard has to learn `.tsx` before the cutover. A new table needs `select private.gate(...)`; the port adds none.

## When something does not fit

If a Svelte behaviour has no clean Solid equivalent, or a check or locator seems wrong rather than the port, stop and ask the user. A slice that needs a UI change to pass the gate (capping a card, dropping an animation) is the user's call: measure, then ask.
