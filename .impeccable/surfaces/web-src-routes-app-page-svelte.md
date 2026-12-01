---
version: 1
slug: "web-src-routes-app-page-svelte"
primary_target: "web/src/routes/(app)/+page.svelte"
related_targets: ["web/src/routes/(app)/timeline/+page.svelte","web/src/routes/(app)/settings/+page.svelte"]
---

# Dashboard (app shell: Today, Timeline, Settings, Add item)

Mode: Operate. Audience: anyone planning work against deadlines (university students first, but also researchers, freelancers and professionals); phone daily check-in, laptop planning. Job: know what to do today, tick it off, see whether every deadline is on track, add work fast, adjust availability. Must feel instant. Avoid: gamified, corporate admin panel, generic AI-app (purple gradients, glass, glow), too minimal. Replaces the earlier "Lineup Bill" world at the user's request ("doesn't look sleek and professional").

## Direction contract

THESIS: A calm, precise planning instrument: today's list beside the numbers that prove the plan works. Every metric answers "am I on track?" with real data, never decoration. Refuses both the poster look and the purple-glass AI dashboard.

OWN-WORLD: Graphite + signal. Dark by default (#0B0C0E ground, #131519 panels, #262A31 hairlines, #E8EAED text, #8B919A muted) with a matching light theme. One signal accent #C8F65D for action and now only. Course colours are muted-vivid dots, always labelled. Status: green on track, amber tight, red short (hatched). Geist throughout, tabular numerals. 1px hairlines, 12px radii, no glow.

STORY: The user opens Today, sees the day's tasks and load, ticks them off and watches every number update, reads the on-track forecast (buffer or shortfall per deadline), checks week hours, course progress and the 4-week workload, adds an item from anywhere, opens Timeline for routes to each deadline, edits hours, toggles light/dark.

FIRST VIEWPORT: Desktop: left sidebar (wordmark, nav, Add, theme toggle); header "Today" + date + course filters; alert bar if anything is short; Today card left, This week chart right; On-track forecast below. Phone: top bar (wordmark, theme, Add), alert, Today card, This week; bottom tabs.

FORM: seed: none (pinned): "Graphite + signal", "Replace with refined UI type", "Dark default + light toggle", metrics "Hours this week, On-track forecast, Per-course progress, Workload ahead". Signature: the on-track forecast drawn as a per-deadline runway (today to deadline, finish marker, buffer or hatched shortfall). Motion grammar: numbers tween, bars grow in once, rows flip, routes cross-fade between pages, theme switches with a circular reveal.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
