---
version: 1
slug: "web-src-routes-app-calendar-page-svelte"
primary_target: "web/src/routes/(app)/calendar/+page.svelte"
related_targets: ["web/src/lib/components/FilterChips.svelte"]
---

# Calendar

Mode: Operate. Laptop planning (scan the month, move sessions) and phone check-ins. Job: see what is due and how heavy each day is, then act on a day.

## Direction contract

THESIS: The calendar separates "what is due" from "how heavy is the day" instead of stuffing both into tiny cells; refuses the category-default month grid of overflowing event pills.

OWN-WORLD: Graphite + Signal unchanged. Load is neutral (a grey fill rising with the day, red hatch when it won't fit, faint hatch on days off); lime only for today, the primary action and focus. Deadlines are flags tinted with their project colour, code beside them.

STORY: The visitor sees the month's load and deadlines at a glance, picks a day, reads and acts on it in the rail (move, pin, day off), and can switch to a readable agenda of upcoming days.

FIRST VIEWPORT: Page head with one Month / Load / Agenda switch (icon + label), the project picker, Import, Export. On a laptop the page is one screen tall and centred; the month card keeps one size in Month and Load, the rail matches its height and "Coming up" scrolls inside it. Month view: grid left (date, hours, load fill, two deadline flags +N more); Load view: the same grid with a per-week deadline lane over per-day session bars against a dashed capacity line), day rail right (selected day, due, sessions with actions, coming up). Agenda view: heat-map month navigator left, day rows right (DUE rows, capacity track split by project, sessions).

FORM: a fusion of dealt structures 1 (capacity month + rail), 3 (agenda first, heat navigator) and 6 (deadline lane per week), chosen by the user; seed: bd7805fe448663d7. Signature motion: load fills and bars grow from the baseline on view entry, staggered by day; months slide in their direction.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
