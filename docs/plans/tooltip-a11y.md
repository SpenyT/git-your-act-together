# Plan: accessible tooltips, locked in

Why: a native `title=` shows on mouse hover only. Keyboard and touch users never see it, and it cannot be dismissed or
hovered (WCAG 2.2 SC 1.4.13). Some hints were the only place a fact lived (the names behind a ticket's `+N`, the difficulty,
a label's note). The audit is in `docs/a11y-tooltips.md`.

## The component
`web/src/lib/components/Tooltip.svelte`, rules in `web/src/lib/tooltip.ts` (a state machine, tested without a DOM).

`<Tooltip>` only registers its content (`tips` in `tooltip.ts`). The popover is `TipHost.svelte`: one for the whole page
(root layout), filled in for the trigger hovered or focused and moved beside it. A busy board holds thousands of hints;
one component, state and popover each cost more than half a render. A modal dialog mounts its own `<TipHost />` inside
it, because `showModal()` makes everything outside the dialog inert and the page's tip could not be hovered. A new modal
dialog with hints in it needs one too (without, its hints fall back to the page's host: visible, but not hoverable).
Only the trigger whose tip is open carries `aria-describedby`, set during the focus event with the content already in
place, and the host is empty while closed.

- Shows on hover, on keyboard focus, and on a touch long-press. Stays while the pointer is on the trigger or on the tip,
  or while the trigger has focus. No timer closes it.
- Esc dismisses it without moving the pointer or focus. `escapeTip` runs first in the board and layout key handlers, so Esc
  closes the tip and not the panel behind it. Only Esc is taken: other shortcuts are untouched.
- `role="tooltip"`, linked by `aria-describedby` (skipped when the trigger's own `aria-label` is the same text). Text only,
  nothing interactive inside. A native popover, no animation under reduced motion.
- Many cells (a year of days, a week of bars): one tooltip, `cells="[data-tip]"`, one tab stop, arrow keys, roving tabindex.
- Content: a plain `text` (with an optional `shortcut`) or a `tip` snippet. The board uses rich tips: difficulty (dots, level,
  time), project (code, full name), label (name, note), waits (the list).

## Where the information is always reachable
A hover-only trigger inside a card is not focusable. The card is, and opening it (Enter) shows the same facts in the ticket
panel: waits, difficulty, project, labels, estimate. The red WIP count on a column is a focus stop with its own `aria-label`.

## The rule (agentic flow)
`scripts/tooltip-rule.mjs`, called from `scripts/guard.mjs`:
- **CI** (`guard.mjs diff`): every added or changed `.svelte` file is checked whole.
- **Edit hook** (`guard.mjs edit`): the file just written.
- **Stop hook** (`guard.mjs stop`): every `.svelte` under `web/src`, whenever `web/` changed.

It fails a native `title=` on an HTML element (a component's `title` prop is fine) and any `role="tooltip"` outside
`TipHost.svelte`. **Allowlist**: `scripts/tooltip-allow.json`, file path to reason. An entry with no reason is not allowed;
remove an entry when its file is fixed. Today it holds the timeline page (owned by another agent).

## Tests (lowest layer that can fail)
- vitest `src/lib/tooltip.test.ts`: open and close logic (grace, hoverable, persistent, Esc, tap, one at a time).
- vitest `src/tooltip-rule.test.ts`: the rule (one line and multi-line tags, component props, hand-made tooltips, allowlist).
- Playwright `e2e/tooltip.e2e.ts`: focus shows it, Esc hides it and leaves the panel, the pointer reaches the tip, a card's
  difficulty tip, a long press, a chart's arrow keys.
- Playwright `e2e/a11y.e2e.ts`: axe (WCAG 2.2 A and AA, no rule disabled) on Today, the board and the timeline.
  The timeline lists the one violation it had before this work; the test fails when it is fixed or when another appears.

## Adding a hint
Wrap the element: `<Tooltip text={m.some_key()}><button aria-label={m.some_key()}>...</button></Tooltip>`. If the visible
text already says it, add no hint. If the hint carries a fact found nowhere else, make sure the ticket panel or a visible
label also shows it.
