# Tooltip audit

Every native `title=` hint in `web/src` (`grep -rnE '(^|[ \t<{(])title=' --include=*.svelte web/src`), 2026-12-05.
Props named `title=` on components (`FormSheet`, `SettingRow`) are not hints and are left out.

Native `title` shows on mouse hover only: **no on keyboard focus, no on touch** for every row. The two columns below
therefore say whether the information exists some other way *today* (an `aria-label`, visible text), not whether the hint does.

- **E** essential: the information is reachable only through the hint. Needs the shared Tooltip and an always-reachable copy.
- **S** supplementary: the name or a longer form of something visible. Tooltip is fine.
- **D** decorative or redundant: the visible text already says it. Remove the `title`.

"Other route" = the information is reachable without the hint today (screen readers via `aria-label` count, touch and
keyboard sighted users do not unless stated).

| File | Element | Hint says | Class | Other route today | Keyboard | Touch |
|---|---|---|---|---|---|---|
| TicketCard:97 | `.wait` lock + `+N` | "Waiting on A, B, C" (the names behind `+N`) | **E** | `aria-label` (SR only); ticket panel lists waits | no | no |
| TicketCard:105, 107 | progress bar, `logged / est` | time text | S | numbers are visible in detailed view; bar `aria-label` | no | no |
| TicketCard:108 | difficulty dots | "Difficulty: Hard" | **E** | `aria-label` (SR only); ticket panel shows it | no | no |
| TicketCard:112 | subtasks `2/5` | "2 of 5 subtasks done" | S | text is visible | no | no |
| TicketCard:114 | "after X" chips | full title of what it starts after | **E** (title is truncated) | ticket panel | no | no |
| TicketCard:90 | `P1` badge | "Priority 1 of 4" | D | visible `P1` | no | no |
| TicketCard:119 | "Pick up" button | what pick-up does + key `U` | S | visible label | no | no |
| LabelChip:9 | label chip | label note | **E** (note shown nowhere else on cards) | label edit dialog | no | no |
| ProjectTag:11 | project code tag | project full name | **E** (only the code is shown) | ticket panel project field | no | no |
| FilterChips:43 | filter chip | full name of truncated chip | S | menu lists the names | no | no |
| LabelPicker:37 | "cascade" checkbox | what cascading does | S | label is visible, tip is the explanation | no | no |
| TicketPanel:188 | lock-toggle icon button | `aria-label` copy | S | `aria-label` | no | no |
| TicketPanel:207 | close button | "Close (Esc)" | S | `aria-label` | no | no |
| TicketPanel:259 | priority buttons `P1..P4` | "Priority n of 4" | D | visible `P1` | no | no |
| TicketPanel:312 | remove-wait button | `aria-label` copy | S | `aria-label` | no | no |
| TicketPanel:315 | inherited wait chip | "inherited from X" | **E** (the `via` text is visible, the explanation is not) | `via` text visible | no | no |
| TicketPanel:318 | add-wait chip | explains picking | S | visible label | no | no |
| TicketPanel:366 | "create another" checkbox | explanation | S | visible label | no | no |
| TicketPanel:375 | delete button | "Delete" | D | visible label | no | no |
| AddItemDialog:297 | difficulty radios | level name | S | radio has `aria-label`; selected level shown | no | no |
| ColorPick:17 | custom colour swatch | "Custom colour" | S | input `aria-label` | no | no |
| CommitBar:402 | `+` icon button | `aria-label` copy | S | `aria-label` | no | no |
| CommitBar:414-422 (9) | staged chips | "Change it in the line" | D | the chip is a button showing its value; hint is a how-to | no | no |
| dashboard/OnTrack:91 | short-by day marker | "Short by 2h" | **E** | none | no | no |
| dashboard/OnTrack:92 | finish marker | "Finishes Fri 12 Dec" | **E** | none | no | no |
| dashboard/Streak:37 | streak day `<li>` | "Monday: 1h 20" | **E** | none | no | no |
| dashboard/YearGrid:45 | year-grid day `<i>` | "12 Dec: 40 min" (365 cells) | **E** | none | no | no |
| dashboard/TileChrome:217 | drag grip | "Drag Today" | S | keyboard move exists elsewhere? check in Part 2 | no | no |
| dashboard/TileChrome:228 | resize handle | "Resize Today" | S | same | no | no |
| dashboard/TimerCard:33, 48, 50 | icon buttons | `aria-label` copy | S | `aria-label` | no | no |
| dashboard/TodayCard:131 | play icon link | "Work on it with the timer" | S | `aria-label` names the item | no | no |
| dashboard/TodayCard:135 | skip icon button | "Not today" | S | `aria-label` | no | no |
| dashboard/UpNext:39 | done icon button | "Mark done" | S | `aria-label` | no | no |
| board:255 | pin button | `aria-label` copy | S | `aria-label` | no | no |
| board:261 | search label | "Filter (/)" (shows the shortcut) | S | visible input + placeholder | no | no |
| board:265 | sort group | "Sort" | D | visible select/label | no | no |
| board:269, 270 | Simple / Detailed toggles | explanation + `(V)` | S | visible label | no | no |
| board:273 | lanes toggle | explanation | S | visible label | no | no |
| board:276 | New button | "New (C)" | D | visible label and `<kbd>C</kbd>` | no | no |
| board:331 | column count | "Over the WIP limit of 3" | **E** (`wip` is only a colour) | none | no | no |
| board:333 | column `+` button | `aria-label` copy | S | `aria-label` | no | no |
| calendar:103, 106 | Import / Export buttons | explanation | S | visible label | no | no |
| calendar:181, 199 | truncated item title | full title | S | click opens the item | no | no |
| import:330 | read-only hours sum | `aria-label` copy | S | `aria-label` | no | no |
| settings:296, 325 | `+` icon buttons | `aria-label` copy | S | `aria-label` | no | no |
| study:173 | focus-mode icon button | `aria-label` copy | S | `aria-label` | no | no |
| timeline:466, 468, 469 | day-popover icon buttons | `aria-label` copy | S | `aria-label` | no | no | (timeline is owned by another agent: untouched, see below)
| welcome:184 | scroll cue link | `aria-label` copy | D | `aria-label`; purely decorative cue | no | no |

## Hover-only affordances other than `title`

None that hide information. `TodayCard.row:hover::before` is a styling rule. No `data-tip`, no existing `role="tooltip"`.

## Needs your call (genuinely ambiguous)

1. **Timeline (3 rows)**: out of scope per the task ("another agent owns it"). I will leave them and put them in the
   guard allowlist with that reason, to be migrated by the timeline owner.
2. **YearGrid (365 cells) and Streak**: one tooltip per cell is wrong (365 tab stops, 365 popovers). Proposal: the grid
   becomes one tab stop with arrow-key navigation, and a single Tooltip instance follows the active cell. Also a
   visually-hidden summary or the cell's `aria-label` so the number is reachable always. This is a bigger change than
   swapping an attribute. OK to do it, or leave YearGrid/Streak on `title` for this PR (allowlisted) and do them separately?
3. **`P1` priority badge**: I marked it redundant (D). If "P1" is not self-explanatory to users, it should be S instead.
4. **Icon-only buttons (about 20)** are marked S and will be wrapped in the Tooltip. Their name is already in `aria-label`;
   the Tooltip adds the sighted keyboard and touch route. Say so if you would rather just drop the `title` there.

## Outcome (after the change)

The guard (`scripts/tooltip-rule.mjs`) now finds no native `title=` on an HTML element in `web/src`, except the timeline page
(allowlisted, `scripts/tooltip-allow.json`). Its multi-line scan found three the first audit missed because their tags span
lines: the WeekHours day columns, the Today calendar pill, and the read-only estimate field. They are handled below.

| What | Result |
|---|---|
| TicketCard waits (`+N`), difficulty, progress, subtasks, after chips, pick-up | `<Tooltip>`; waits and difficulty are rich tips |
| LabelChip, ProjectTag | `<Tooltip>` with a colour swatch beside the name (ProjectTag only where it shows the code alone; off inside a button or a menu) |
| Board toolbar, column `+`, WIP count | `<Tooltip>`; the WIP count is a focus stop with its own `aria-label` |
| Icon-only buttons (CommitBar, TimerCard, TodayCard, UpNext, settings, study, TicketPanel, calendar, import) | `<Tooltip>` plain line |
| FilterChips, calendar pill and import hours, LabelPicker cascade, ColorPick, AddItemDialog levels | `<Tooltip>` plain line |
| OnTrack runway, Streak week, WeekHours, YearGrid | one cell tooltip per group (`cells`), one tab stop, arrow keys |
| CommitBar chips (x9), `P1..P4`, Delete, welcome cue, TileChrome grip and resize | `title` removed: the visible text or `aria-label` says it, and the handles are pointer-only (keyboard has `key` handling) |
| Timeline (3 icon buttons) | untouched (other agent), allowlisted |

Where a hover-only fact could not be reached any other way, a copy was added: the ticket panel now shows the difficulty
(dots and level). A hover-only trigger inside a ticket card is not itself focusable (the card is, and Enter opens the panel).
