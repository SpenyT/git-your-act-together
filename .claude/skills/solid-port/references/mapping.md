# Svelte 5 to Solid 2 in this repo

Counts are from the Svelte app at dev `9defbf0`. Solid names come from the `solid-2.0` skill; anything marked **verify** was not in it, so check `node_modules/solid-js/CHEATSHEET.md` (or docs.solidjs.com/llms.txt) before relying on it.

## Contents
- State modules
- Reactivity
- Props, snippets, children
- Bindings
- Actions
- Motion
- Window, document, element
- Routing and data loading
- Styles
- Build and tests

## State modules (`web/src/lib/state/*.svelte.ts`, 1,875 lines)

Shared state is module-level runes, no context API, no `svelte/store`. In Solid it is module-level `createStore` or `createSignal`, imported the same way. No provider is needed.

| Svelte | Solid 2 |
|---|---|
| `export const prefs = $state<Prefs>(read())` (timer-prefs, board-prefs, filters, ui, theme) | `const [prefs, setPrefs] = createStore<Prefs>(read())`, export a getter and the setter. |
| `Object.assign(prefs, patch)` | `setPrefs(d => { Object.assign(d, patch); })`: stores are written through the draft. |
| `class AppData { items = $state([]) ... }` (`data.svelte.ts`, 1,242 lines) | One store, or a few, per table; **plan this file as its own slice** (S1). Rows are read by id and by project all over the UI: keep the by-id and by-project lookups as memos or projections rather than scans per row (the perf work in PR #56 turned scans into lookup maps on purpose). |
| `$state.raw` (2 uses) | `createSignal` holding the whole value. |
| `$derived(expr)` (298) / `$derived.by(fn)` (31) | `createMemo(() => expr)`. Read the memo by calling it. |
| `untrack` (8) | Avoid. The primer says never to silence a strict-read warning with `untrack`; move the read instead. |
| `tick()` (10) / `flushSync` (2) | Reads lag writes until the microtask: use `flush()` where the Svelte code awaited `tick()` to read the DOM after a write. |

The vitest suites for these modules run in node with no DOM; Solid stores work there, so they carry over with assertion changes only where the access syntax changed (call a memo, draft setters). Reads after a write need `flush()`.

## Reactivity

| Svelte | Solid 2 |
|---|---|
| `$effect(() => { ... })` (54) | `createEffect(() => deps(), v => { sideEffect(v); })`: the first function tracks, the second acts. Effects never compare: apply re-runs whenever compute re-runs, so read a memo in compute to skip unchanged values. |
| `$effect` that returns a cleanup | Return the cleanup from the apply function. |
| `onMount` (8) | `onSettled(() => { setup(); return cleanup; })`. |
| `onDestroy` (4) | the cleanup returned above, or `onCleanup`. |
| `$effect.pre` | none in the app so far: check before adding. |

Do not write signals inside a memo, an effect's compute or a component body (dev throws). Write from event handlers, `onSettled` or actions.

## Props, snippets, children

| Svelte | Solid 2 |
|---|---|
| `let { a, b = 1 } = $props()` (37) | `function C(props)`, read `props.a` in JSX or a memo. Never destructure. Defaults: **verify** `merge`. |
| `{#snippet tip()}...{/snippet}` (20) and `{@render tip?.()}` (50), `Snippet` type (7 files) | A prop holding JSX or a function that returns it: `tip?: JSX.Element`. `Tooltip`'s `tip` and `children` become `props.tip` and `props.children`. |
| `$bindable` (8) | A value prop plus an `onChange`/setter prop. The parent passes both. |
| `{#each xs as x (x.id)}` (124) | `<For each={xs()}>{(x) => ...}</For>`: `x` is the raw item, the index is an accessor. For a list of primitives or where rows should not be recreated, `keyed={false}` gives an item accessor. |
| `{#if}` / `{:else}` | `<Show when={...} fallback={...}>`. |
| `{#key v}` (1) | `<Show keyed>` or a keyed memo: **verify**. |
| `{@html}` (2: FocusScene, welcome JSON-LD) | `innerHTML={...}`. The welcome page is prerendered, so check its output too. |
| `<svelte:element this={tag}>` (VaultSetup) | `Dynamic` from `@solidjs/web`. **verify** the export. |

## Bindings (`bind:`, 129)

Solid has none. Use a value and an input handler.
- `bind:value` (75): `value={x()}` + `onInput`. Inputs are not strictly controlled in Solid 2: a change to another dynamic attribute on the same element can re-write `value` and erase typing. Keep typing in a draft signal, commit on `onChange` or submit.
- `bind:checked` (7): `checked` + `onChange`. `bind:group` (4): a `checked={sel() === v}` per radio.
- `bind:this` (33): `ref={(el) => (node = el)}`, or `let node!: HTMLElement` and `ref={node}`.
- `bind:clientWidth/clientHeight` (1 each): a `ResizeObserver` in `onSettled`, with cleanup.
- Component `bind:ok`, `bind:open`, `bind:draft`: value + setter props as above.

## Actions (`use:`, 62 uses in 10 files)

`use:` on a native element is a compile error in Solid 2. Each action becomes a ref callback: `ref={reveal(step)}`. The action files (`lib/reveal.ts`, `lib/animate.ts`) are plain functions of `(node, arg)` and mostly carry over: wrap them as `(arg) => (node) => { ...; return cleanup }` (**verify** cleanup handling for refs, `onCleanup` inside the callback works as a fallback).

| Action | Uses | Note |
|---|---|---|
| `reveal` | 30 | IntersectionObserver shared across the page; keep it shared. Skipped under reduced motion. |
| `smoothHeight` | 15 | measures and animates height; pause measuring while the node is detached. |
| `live` | 8 | plays an illustration only while on screen. |
| `anchors`, `fit`, `focusIn`, `googleButton`, `grows`, `turnstile` | 1 to a few each | `anchors` calls `replaceState` from `$app/navigation`: swap for `history.replaceState` or the router. `turnstile` and `googleButton` load third-party scripts: keep the CSP in mind (see Build). |

## Motion

Svelte's built-ins have no Solid twin. Write one helper module, `web-solid/src/lib/motion.ts`, on the Web Animations API (transform and opacity only), with the same durations and the easing `cubic-bezier(0.16,1,0.3,1)` from DESIGN.md, and a single reduced-motion check.

| Svelte | Where | Replacement |
|---|---|---|
| `slide` (5), `fade` (3), `fly` | list rows, panels | `enter(el)`/`leave(el)` helpers with WAAPI; for removals keep the node until the animation ends (**verify** whether a transition-group library is worth it: measure before adding a dependency). |
| `crossfade` pair `in:receive` / `out:leave` | ticket moving between columns | shared-element move: measure old and new rects, animate a transform (FLIP). |
| `animate:flip` (2) | reordered lists | the same FLIP helper. |
| `Tween` from `svelte/motion` (4 files) | tabular numerals that tween | a small `tween(signal, ms)` using `requestAnimationFrame` or WAAPI on a CSS variable. |
| `prefersReducedMotion`, `MediaQuery` | gating | one `reducedMotion()` signal over `matchMedia`. |

Progressive rendering matters: PR #56 stopped animating rows that merely appeared in a batch (the `growing` flag). Keep that: only animate what the user moved.

## Window, document, element

`<svelte:window>`, `<svelte:document>`, `<svelte:body>`, `<svelte:head>` (46 uses, 20 files): add and remove listeners in `onSettled` with a cleanup, or the router's head handling for `<svelte:head>`. Keyboard shortcuts and scroll listeners are the common ones: keep `passive: true` where it is today.

## Routing and data loading

SvelteKit routes become `@solidjs/router` 2 routes in a file such as `web-solid/src/routes.tsx` (**verify** the 2.x route API).

| SvelteKit | Solid |
|---|---|
| `(app)/+layout.ts` `load`: session check, redirect to `/welcome` or `/login`, OAuth consent return, returns `{ session, ready }` with `ready` an un-awaited promise (engine + vault + data start) | A guard wrapping the app routes: check the session once, start the same `ready` work immediately, and gate content on it. Keep the order: `data.fetch()` begins together with engine and vault init (that was a measured 4.3 to 3.3 s win). |
| `page` from `$app/state` (10 uses) | `useLocation()` |
| `goto` (7) | `useNavigate()` |
| `navigating` (root nav bar) | `useIsRouting()` (**verify** the name) |
| `preloadCode` of every tab once idle (by route id) | lazy route components (`lazy(() => import(...))`) and an idle-time `import()` of each tab: re-measure with `first`; it must not slow `load/cold`. |
| `data-sveltekit-preload-data="hover"` | the router's preload on hover/focus: **verify**. |
| `hooks.server.ts` (dedupe title/description at prerender) | the prerender script of the S-public slice. |
| `ssr=false` root, `ssr=true` + `prerender=true` for welcome, privacy, terms, assistants | SPA everywhere except those four, which a build script renders to static HTML. |
| `adapter-static` fallback `index.html`, `version.pollInterval` 60 s | SPA fallback in `_redirects` or Pages config; port the version poll as a small fetch of a version file. |

## Styles

69 of 78 components use scoped `<style>`. Svelte rewrites class names with a hash; Solid has none. Use a co-located `*.module.css` or a plain CSS file and keep the **class names unchanged**, since the e2e and bench selectors use them. Svelte's scoping rules (`:global()`, descendant selectors that stop at component boundaries) can leak when moved to global CSS: prefix a component's root class and check for collisions. Tailwind v4 is only used for `@theme` and the base layer in `src/app.css` (472 lines of tokens): copy it as is.

`class:foo={x}` (128) becomes `class={{ foo: x() }}`; `style:--d={v}` (118) becomes `style={{ '--d': v() }}` (**verify** the 2.0 style-prop shape).

## Build and tests

- `tsconfig`: `"jsxImportSource": "@solidjs/web"`, no `$app/tsconfig`. The `#lib` alias points at `../web/src/lib` while both apps exist.
- Paraglide: reuse `web/messages/{en,fr}.json`; one set of strings for both apps until the cutover.
- CSP: SvelteKit hashes its inline bootstrap. The Solid build has to produce its own: the splash and theme script in `app.html` are inline and need hashes in `_headers`.
- Three vitest files read `.svelte` source as text (`web/src/select.test.ts`, `lib/form-fields.test.ts`, `tooltip-rule.test.ts`) and `scripts/tooltip-rule.mjs` filters on `.svelte`: they learn `.tsx` at the cutover, not before.
- Playwright: `APP=solid` switches the web server and base URL; nothing in the specs themselves should change.
