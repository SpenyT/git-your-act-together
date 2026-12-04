---
version: 1
slug: "web-src-routes-app-board-page-svelte"
primary_target: "web/src/routes/(app)/board/+page.svelte"
related_targets: ["web/src/lib/components/TicketPanel.svelte"]
---

Scope: Board tab (/board), Operate mode, desktop first (phone: off the tab bar in v1). Inherits Graphite + Signal; no DESIGN.md change.

Audience/job: someone who keeps tickets for courses or projects, some dated (they're in the planner) and some undated (backlog). Triage status, priority and dates fast, keyboard first, with optimistic updates.

## Direction contract

THESIS: One board, split by the planner line. Every status column is cut by a labelled hairline: dated tickets sit above it and are in the planner, undated ones sit below it in the backlog. Crossing the line is the act of giving or removing a due date. It refuses the category default of a flat kanban with a separate backlog page.

OWN-WORLD: Graphite surfaces (#131519 columns, #1b1e23 cards), 1px hairlines and no shadows except while a card is being dragged. Lime only for the New ticket button, the focus ring on the selected card and the drop slot. Backlog cards have dashed edges. P1 is a red chip, P2 amber, P3 and P4 neutral. A course dot always sits next to its written code. A won't-fit card carries the red hatch on its left edge.

STORY: The user sees what is planned and what is waiting, picks a ticket with a click or j/k, edits it in the docked panel, drags it across columns or across the line, and creates one with C, which opens the same panel with an empty title.

FIRST VIEWPORT: Sidebar 236px with Board current. Main column: h1 "Board", a subtitle explaining the line, the lime "New ticket C" at the top right, course filter chips, and an All / Planner / Backlog segment. Four columns, To do / Doing / Review / Done, each split about 55/45 by the hairline labelled "Backlog · no due date". When a ticket is selected or being created, a 400px panel docks on the right with course and kind, the title, a won't-fit warning, segmented Status and Priority controls, Due (with Clear, and a hint that clearing moves it to the backlog), Estimate, Labels, notes, and the shortcut legend at the foot. With nothing selected the panel is closed and the columns take the full width.

FORM: structure 7 of 7 (the planner line), fused with structure 1 (docked detail panel) at the user's request; seed:b3120e20ceb1bbe5.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Signature interaction: dragging across the planner line. Dropping above the line sets a due date (it opens the panel with the date field focused); dropping below clears it. A floating hint reads "Drop above the line: set a due date".

Reference sketch: .impeccable/mocks/decision/board-planner-line-panel.html

Unresolved: per-column scrolling of the two halves; whether labels are vault-encrypted (v1: plain text).
