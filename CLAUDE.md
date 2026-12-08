# Git Your Act Together

SvelteKit 3 / Svelte 5 SPA in `web/`, Rust scheduling engine compiled to WASM in `engine/`, Supabase (migrations, Edge Functions incl. the `mcp` assistant server) in `supabase/`. Hosted on Cloudflare Pages + Supabase. Deploy and setup details: `DEPLOY.md`. Product and design: `PRODUCT.md`, `DESIGN.md`.

## Branch and PR flow
1. Branch off `dev` in its own worktree, never commit on `dev` or `main` (a hook refuses):
   `git worktree add .claude/worktrees/<name> -b feat/<name> origin/dev`. Then `npm ci` in `web/` and `npm run build:wasm`.
2. Push and open a PR into `dev` (`gh pr create --base dev`), then watch CI (`gh pr checks --watch`). Fix red checks in the same worktree.
3. When CI is green, tell the user and **wait**. Merge to `dev` (squash) only after their go-ahead. This deploys the dev site.
4. Open a PR `dev` into `main` and wait for every check, including the perf shard. Tell the user and **wait** again. Merge to `main` (merge commit, no squash) only on an explicit go-ahead. This deploys production.
5. A migration must already be applied in production before anything that needs it reaches `main`.
6. After merging: `git worktree remove .claude/worktrees/<name>` and delete the branch.

One worktree per branch, one agent per worktree. Merges and pushes to `dev`/`main` ask for approval in `.claude/settings.json`; force-push is denied.

## Definition of done
- The Stop hook (`scripts/guard.mjs stop`) runs lint, unit tests and svelte-check for `web/` changes and cargo test + clippy for `engine/` changes. A turn cannot end red. `AGENT_GATE=off` skips it for a turn that cannot pass yet (say why).
- A bug fix starts with a test that fails for the right reason, then the fix. A feature goes one vertical slice at a time: red, green, refactor.
- Pick the lowest test layer that can fail: Rust `#[test]` for engine logic, vitest for `web/src/lib`, Playwright (`web/e2e`, local Supabase) for flows and RLS.

## Never weaken a check to get green
No `.skip`/`.only`/`fixme`, no `@ts-ignore`, no `eslint-disable` without a reason after ` -- `, no lowering the lizard baseline (`ci.yml`), no deleting an assertion. The edit hook and the CI guard (`scripts/guard.mjs diff`) catch these. If a check itself is wrong, stop and ask.

## Commands (Windows)
Run from the worktree root. Plain `npm`/`node` work for lint, vitest and scripts. If a script needs the pinned Node, use `fnm exec --using=24.22.3 -- cmd /c "..."`.
- `npm --prefix web run lint` / `npm --prefix web test` / `npm --prefix web run check`
- `npm --prefix web run test:e2e` (needs local Supabase running)
- `cargo test --manifest-path engine/Cargo.toml`
- `cargo test --release --manifest-path engine/Cargo.toml budget_`: the engine time budget (a busy term must plan in 20 ms)
- `npm --prefix web run test:mcp`: assistant-tool contract tests (needs Deno, local Supabase, `npm --prefix web run vendor:mcp`). Change a tool? Add or update a test there.
- `npm --prefix web run test:db`: pgTAP tests in `supabase/tests/database` (needs local Supabase). They connect as `supabase_admin`, so a test can act as the auth server (`set local role supabase_auth_admin`).
- `npm --prefix web run eval:mcp`: does a model use the tools correctly (needs `ANTHROPIC_API_KEY`, costs money, not in CI). Run it after changing a tool's description or schema; `-- --dry` checks the graders offline.

## House rules
- French copy is standard French: no Quebec forms, no anglicisms.
- No invisible characters (BOM, zero-width, raw nbsp) in files or commit messages.
- No `Co-Authored-By` trailer in commits.
- Hints use `<Tooltip>` (`web/src/lib/components/Tooltip.svelte`), never a native `title=`, and never a hand-made `role="tooltip"`. The guard (`scripts/tooltip-rule.mjs`, run by `guard.mjs` in CI and the Stop hook) fails it. A file is excused only by an entry with a reason in `scripts/tooltip-allow.json`. Plan: `docs/plans/tooltip-a11y.md`.
- Every new table needs `select private.gate('<table>')` in its migration (`mcp-gate.test.ts` fails otherwise).

## Design mockups (impeccable)
When the impeccable skill plans a design and builds the mockup page of variants:
- The page has a **Saved** tab next to the variants. Every card has a **Save** button that copies it there. Saving never removes it from the variants, and a saved card can be removed again.
- Saved cards persist (in the mocks folder or localStorage), so they survive reloads and later rounds.
- **Reroll adds, never replaces:** new variants are appended after the existing ones. Nothing is removed unless the user does it. Number or label each round so cards can be told apart.
