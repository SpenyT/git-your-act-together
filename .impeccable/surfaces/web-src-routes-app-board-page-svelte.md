---
version: 2
slug: "web-src-routes-app-board-page-svelte"
primary_target: "web/src/routes/(app)/board/+page.svelte"
related_targets: ["web/src/lib/components/TicketPanel.svelte", "web/src/lib/components/TicketCard.svelte"]
---

Scope: Board tab (/board), Operate mode, desktop first (phone: off the tab bar in v1). Inherits Graphite + Signal; no DESIGN.md change.

Audience/job: someone who keeps tickets for courses or projects. Triage status, priority and dates fast, keyboard first, with optimistic updates, and enter a run of similar tickets quickly.

## Direction contract

THESIS: Two pages of one tab. My board is the active work (dated tickets, four status columns); the Backlog is a separate list of tickets not picked up yet (no due date). A backlog ticket never sits among the active ones; picking it up (giving it a date) is the act that moves it. It refuses a flat kanban with a "backlog" strip bolted under the columns.

OWN-WORLD: Graphite surfaces (#131519 columns, #1b1e23 cards), 1px hairlines, no shadows except a dragged card and the modal. Every card carries its course colour as a 3px left edge, with the course code written beside the dot. Simple card: course and title on the left; due date with the priority chip under it on the right. Detailed card: header strip (course, due, priority), title, two lines of notes, labels, a ruled footer with an inset progress bar (logged / estimate), difficulty dots, subtask count and After chips. A blocked card dims and shows a lock; a won't-fit card carries the red hatch and says by how much. Lime only for New ticket, the focus ring, and the lock/picking states.

STORY: The user sees what is planned, picks a ticket with a click or j/k, edits it in the second sidebar, drags it across columns, and creates tickets with C. With "Create another" on, locked fields (course and status by default) carry into the next ticket. Clicking a column while a draft is open sets its status; clicking a ticket sets its course; "After" picks tickets on the board.

FIRST VIEWPORT: Sidebar with Board current and its two sub-links (My board, Backlog). Main column: h1, subtitle, lime New ticket, then one toolbar row: course chips, filter, sort, Simple/Detailed, By course. Four columns. A ticket or draft opens a full-height 420px panel flush right (a centered modal under 1280px).

FORM: two pages, docked second sidebar; picked from mock round 2 (S4, D4) in .impeccable/mocks/decision/board-redo.html. seed: none (pinned) "S2 course stripe but with priority below the date; D2 with D1's progress bar and the course stripe".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
