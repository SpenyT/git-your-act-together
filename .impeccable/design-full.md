---
name: Git Your Act Together
description: A calm, precise planning instrument in graphite with one signal accent.
colors:
  signal: "#c8f65d"
  signal-hover: "#d7fa86"
  on-signal: "#0b0c0e"
  bg: "#0b0c0e"
  surface: "#131519"
  raised: "#1b1e23"
  hover: "#1f2329"
  line: "#262a31"
  line-strong: "#343943"
  text: "#e8eaed"
  muted: "#8b919a"
  faint: "#80868f"
  ok: "#3dd68c"
  warn: "#f5b54a"
  danger: "#ff6b6b"
  signal-hover-light: "#b6ea3f"
  signal-text-light: "#3f6b00"
  signal-fill-light: "#64a000"
  bg-light: "#f6f7f9"
  surface-light: "#ffffff"
  raised-light: "#f1f3f6"
  hover-light: "#eceff3"
  line-light: "#e3e6eb"
  line-strong-light: "#cdd2da"
  text-light: "#0f1114"
  muted-light: "#5c636e"
  faint-light: "#6b727c"
  ok-light: "#12a150"
  warn-light: "#b7791f"
  danger-light: "#d93d3d"
  project-periwinkle: "#6e8bff"
  project-rose: "#f07ab0"
  project-teal: "#3cc8c8"
  project-lilac: "#b18cff"
  project-sky: "#59b8f5"
  project-coral: "#ff8a65"
  project-sand: "#d9c27a"
typography:
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    letterSpacing: "-0.01em"
  item:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14.5px"
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.005em"
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
  micro:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    fontFeature: "tnum"
rounded:
  mark: "3px"
  segment: "7px"
  control: "8px"
  bar: "10px"
  card: "12px"
  sheet: "14px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  page-desktop: "28px 32px"
components:
  button:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "34px"
  button-hover:
    backgroundColor: "{colors.hover}"
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.on-signal}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "{colors.signal-hover}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    height: "34px"
  button-ghost-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.text}"
  input:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.card}"
    padding: "16px 18px 18px"
  filter-chip:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    rounded: "{rounded.segment}"
    padding: "0 10px"
    height: "28px"
  filter-chip-pressed:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "34px"
  nav-item-current:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
---

# Design System: Git Your Act Together

## Overview

**Creative North Star: "Graphite + Signal"**

A calm, precise planning instrument. The ground is near-black graphite, panels sit one step lighter behind 1px hairlines, and a single lime signal marks the two things that matter: the action you can take and the moment you are in. Everything else is greyscale, so the eye goes straight to "now" and to the numbers. Every metric on screen answers "am I on track?" with real data; nothing is decorative.

Dark is the default and is set before first paint; a light theme uses the same token names under `[data-theme='light']`, with the signal re-tuned so lime still reads on white (a deep olive for text and focus, a mid green for chart fills). Density is moderate and data-forward: lists, meters, small-multiple bar charts and per-deadline runways, set in Geist with tabular numerals throughout.

Motion proves the plan is live rather than entertaining. Numbers count to their value, bars grow once on the session's first screen, rows flip when ticked, pages cross-fade, and the theme switches with a circular reveal from the pointer. All of it rides one expo-out curve, and all of it collapses under reduced motion. The world explicitly refuses the earlier festival-poster look and the purple-gradient, glass-and-glow AI dashboard.

**Key Characteristics:**
- Graphite ground, one-step-lighter panels, 1px hairlines; no glow.
- One lime signal for action and "now"; status is green / amber / red.
- Project identity is a muted-vivid ink square beside a written project code, never colour alone.
- Geist everywhere, tabular numerals for every figure.
- Dark default with a matching light theme on the same token names.
- One expo-out curve (`cubic-bezier(0.16, 1, 0.3, 1)`) for motion, 0.15s ease-out for hovers; entrances play once per session.

## Colors

Greyscale graphite carries the interface; one lime signal, three status hues, and seven project inks carry meaning.

### Primary
- **Signal Lime** (#c8f65d): the primary button fill, the brand mark, the checked task circle, today's column label, done-time bars and meter fills, the focus ring and text caret. In light mode the fill stays lime on buttons, but text, focus and caret move to **Deep Signal Olive** (#3f6b00) and chart fills to **Signal Field Green** (#64a000), because lime is about 1.3:1 on white.
- **Signal Wash** (`rgb(200 246 93 / 0.1)` dark, `rgb(140 200 30 / 0.14)` light): the 3px focus halo around inputs.

### Status
- **On-Track Green** (#3dd68c / light #12a150): "On track" status and its dot.
- **Tight Amber** (#f5b54a / light #b7791f): "Tight" status and due-soon text on today's rows.
- **Short Red** (#ff6b6b / light #d93d3d): "Short" status, overdue dates, the alert bar border and icon, the error toast icon. Its wash (`rgb(255 107 107 / 0.09)`) fills the alert bar.

### Project Inks
Seven muted-vivid hues assigned to projects in order: Periwinkle, Rose, Teal, Lilac, Sky, Coral, Sand. No greys, no lime, no status colours: a grey ink would read as "other work" on the runway, so the earlier Slate was dropped. They appear as small squares beside project codes, as "this task" fill in runways, and as project progress bars. Colours saved under earlier palettes are mapped onto this set at render time (`projectColor` in `web/src/lib/color.ts`; old ink black #121212 and Slate #a3b1c2 both become Lilac).

### Neutral
- **Graphite Ground** (#0b0c0e / light #f6f7f9): page background, `html` and `body`.
- **Panel** (#131519 / light #ffffff): cards, the dialog, the filter group, phone tab bar.
- **Raised** (#1b1e23 / light #f1f3f6): buttons, inputs, empty meter tracks and day cells, selected filter and nav item.
- **Hover** (#1f2329 / light #eceff3): hover fill on buttons, nav and list rows.
- **Hairline** (#262a31 / light #e3e6eb): card borders, row dividers, shell borders.
- **Strong Hairline** (#343943 / light #cdd2da): button and input borders, chart baselines, unchecked task circle.
- **Text** (#e8eaed / light #0f1114), **Muted** (#8b919a / light #5c636e) for meta and secondary copy, **Faint** (#80868f / light #6b727c) for tertiary text, placeholders and axis ticks; Faint holds at least 4.5:1 on panels.

### Named Rules
**The Signal Means Act-or-Now Rule.** Lime marks the primary action, today, done progress and focus. It never decorates and never becomes a project colour.

**The Written Code Rule.** A project colour always appears next to its written project code. Colours are user-chosen and may collide.

**The Hatch Means Won't-Fit Rule.** Red diagonal hatching (2px red, 6px pitch, 135deg) marks work that will not fit before a deadline; a fainter grey hatch marks days off. Hatching is never texture.

## Typography

**Display Font:** none
**Body Font:** Geist (self-hosted variable, 100–900), falling back to ui-sans-serif, system-ui
**Label/Mono Font:** Geist with `font-variant-numeric: tabular-nums` for every figure

**Character:** One neutral grotesk at small, exact sizes, tightened slightly with negative tracking. Hierarchy comes from weight (400 / 500 / 600) and colour (text / muted / faint), not from size jumps.

### Hierarchy
- **Headline** (600, 24px, 1.15, -0.025em): page titles: Today, Timeline, Settings.
- **Title** (600, 14px, -0.01em): card headings; dialog heading at 15px.
- **Item** (500, 14.5px, 1.3): task and deadline titles; the dialog's title field at 18px / 500.
- **Body** (400, 15px on phones, 14px from 900px, 1.5, -0.005em): running text and controls.
- **Label** (500, 12.5px): field labels, project tags, filter chips, row meta, card meta (13px).
- **Micro** (400, 11px, tabular): chart axes, weekday labels, runway end labels. The day number beside a deadline steps up to 17px / 600.

### Named Rules
**The Tabular Rule.** Every number that can change (minutes, hours, percentages, dates in charts) is set with tabular numerals so updates don't shift the layout.

**The Weight-Not-Size Rule.** Hierarchy steps by weight and colour inside a narrow 11–24px range; nothing on the app surfaces is set larger than the 24px page title.

## Layout

Phone first. Below 900px the shell is a 56px sticky top bar (wordmark, theme toggle, New) and a fixed 58px bottom tab bar with three icon-over-label tabs; both bars are translucent over the content (88–92% of their ground with a 12px blur). Pages pad 20px 16px and stack cards with 16px gaps; on the dashboard, CSS `order` sets the phone reading order (Today, This week, Deadlines, Projects, Next 4 weeks).

From 900px a 236px sticky sidebar (wordmark, full-width New item button with an `N` key hint, nav, theme row pinned to the bottom) sits left of the content, which caps at 1280px with 28px 32px padding. The dashboard splits into two independent columns at 7fr / 5fr with 20px gaps. The Add dialog is a bottom sheet below 720px and a centred 540px dialog above.

Card internals run on a 4px grid: 16px 18px 18px padding, 14px under the card header, 8–12px between data elements.

## Elevation & Depth

Flat and tonal. Depth comes from three steps of graphite (ground, panel, raised) and hairline borders, not shadows. Only floating layers cast a shadow, and they share one token.

### Shadow Vocabulary
- **Pop** (`box-shadow: 0 18px 48px rgb(0 0 0 / 0.55), 0 2px 6px rgb(0 0 0 / 0.4)`; light `0 18px 44px rgb(15 17 20 / 0.14), 0 2px 6px rgb(15 17 20 / 0.08)`): the Add dialog and the save-error toast only.
- **Overlay** (`rgb(0 0 0 / 0.6)`; light `rgb(15 17 20 / 0.35)`): the dialog backdrop.

### Named Rules
**The Floaters Only Rule.** Cards, the alert bar, filter groups and charts sit flat with a 1px hairline. Only the dialog, toast and tooltip lift. Pressed and selected states use an inset 1px strong-hairline ring, not a shadow.

## Shapes

Gently rounded, nested by size: data marks 2–4px (legend keys, day cells, bars), segmented items 6–7px, buttons, inputs and nav items 8px, the alert bar, toast and filter group 10px, cards 12px, the dialog 14px (16px top corners as a phone sheet). Status dots and task checkboxes are full circles. Borders are always 1px; the unchecked task circle is 1.5px.

## Components

### Buttons
Quiet, compact, tactile.
- **Shape:** 8px radius, 34px tall, 0 14px padding, 13.5px / 500.
- **Default:** raised fill with a strong hairline border.
- **Primary:** signal lime fill with graphite text at 600, no border. Reserved for New item, Add, Sign in and save actions.
- **Ghost:** transparent and muted; fills with hover grey and brightens on hover. Used for the theme toggle, dismiss and "Show all".
- **Hover / Focus / Active:** 0.15s colour transitions; active nudges down 1px; focus is a 2px signal outline offset 2px.
- **Icon button:** the same, 34px square.

### Chips (filters)
- **Style:** a segmented group: 3px padding inside a panel-coloured, hairline-bordered 10px container; each chip 28px tall, 7px radius, muted 12.5px / 500 text with a 7px project-ink square.
- **State:** pressed chips take the raised fill, text colour and an inset strong-hairline ring. The same pattern drives the Add dialog's kind picker.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** panel on graphite ground.
- **Shadow Strategy:** none (see Floaters Only).
- **Border:** 1px hairline.
- **Internal Padding:** 16px 18px 18px; header row with a 14px / 600 title left and muted tabular meta right.

### Inputs / Fields
- **Style:** raised fill, 1px strong hairline, 8px radius, 40px minimum height, 15px text; labels are 12.5px / 500 muted above the field. Selects drop native appearance and draw a muted chevron; native date and time picker icons are greyscaled at 45% opacity, 85% on hover; an empty required date renders in faint, like a placeholder.
- **Focus:** border turns signal and a 3px signal-wash halo appears; hover lifts the border to faint.

### Navigation
- **Desktop sidebar:** 34px rows, 8px radius, muted 500 text with icon; hover fills hover grey; the current page takes the raised fill and its icon turns signal.
- **Phone tabs:** three equal cells, 20px icon over an 11.5px label in faint; the current tab's label turns text colour and its icon signal.

### Today List
Rows of circular checkboxes, title, project tag with due text, and minutes right-aligned. Hairlines between rows are inset to the text and vanish beside a hovered row. Ticking fills the circle with signal, draws the check stroke in, and moves the row to the Done group with a crossfade; done rows are muted and struck through in faint.

### Deadline Runway (signature)
The on-track forecast. Each open deadline gets a strip of day cells from today to its due date, all on one shared day scale so near deadlines are visibly shorter. Each cell fills from the bottom with this task (project ink) and other work (text at 26%); empty space is free time; days off carry the faint hatch; a trailing red-hatched cell shows work that won't fit; a 2px text-coloured tick marks the finish day. Only the end is labelled ("Due Fri 14" or "Exam …", 11px muted, right-aligned under the strip); the legend says every bar starts today. Status (On track / Tight / Short) and spare or short time sit at the row's right. From 1100px the row is one line of date, title block, runway lane and status, so the lane sits beside the title; narrower, the lane takes its own full-width line under the title. Runways reveal left to right on first view.

### Charts
This week is seven small columns: a dashed outline for available hours, a signal bar for done and a 24%-text bar for planned, today's label in signal. Next 4 weeks and project progress reuse the same vocabulary of raised tracks, signal or ink fills, and red hatching for overflow. Every chart carries a small legend.

### Alert Bar and Toast
The alert bar sits under the page header when any deadline won't fit: red-washed fill, 45% red border, 10px radius, red alert icon, and a default button that leads to fixing it. The toast is a raised, popped panel with a red icon that reports a failed save.

### Tooltip
One component, `web/src/lib/components/Tooltip.svelte`; never a native `title=` (the guard fails it). A raised (`--raised`) 8px-radius panel with a 1px strong hairline, the Pop shadow (it is a floater), 12.5px text, and a small notch pointing at its trigger (above it, below when there is no room). It shows on hover, on keyboard focus and on a touch long-press, stays while the pointer is on the trigger or the tip or while focus is on the trigger, and Esc dismisses it without moving anything. It holds text only. Three shapes of content: a plain line (compact padding, with a `kbd` for a shortcut); a rich tip with a bold first line and a muted second, as on the board (difficulty: five dots, the level, "n of 5", time logged; project: code and full name; label: name and note; waits: the list of what a ticket waits on); and a cell tip, one tooltip for a whole chart or grid whose cells are reached with the arrow keys. A project or label tip leads with a small swatch in its colour, and the code or name is always written out beside it, so colour is never the only signal. The fade is dropped under reduced motion.

## Do's and Don'ts

### Do:
- **Do** keep lime for the primary action, today, done progress and focus only.
- **Do** write the project code beside every project colour.
- **Do** set every changing figure in tabular numerals and let it tween to its new value.
- **Do** run data and entrance motion on `cubic-bezier(0.16, 1, 0.3, 1)`, keep hover colour changes to 0.15s ease-out, and keep everything still under reduced motion.
- **Do** play entrance animations only on the first screen of a session; later changes animate in place.
- **Do** mark won't-fit work with red hatching and say the shortfall in words.
- **Do** use the same token names for both themes and check signal contrast in light mode.
- **Do** put every hint in the shared `Tooltip` component, never a native `title=`: it appears on focus and touch too, Esc dismisses it, the pointer can rest on it.

### Don't:
- **Don't** add shadows or glow to cards, panels, bars or charts.
- **Don't** use decorative gradient fills, glass panels or purple accents; the only gradients are the hatch patterns, the drawn select chevron and the multi-ink "this task" legend key.
- **Don't** give a project the signal lime or a status colour.
- **Don't** add decorative numbers or metrics that don't answer "am I on track?".
