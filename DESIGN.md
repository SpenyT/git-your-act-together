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

<!-- impeccable:design-map -->
Name: Git Your Act Together
Colors: primary: signal #c8f65d; secondary: project-periwinkle #6e8bff; tertiary: ok #3dd68c; neutral: on-signal #0b0c0e; primary: signal-hover #d7fa86; primary: signal-hover-light #b6ea3f (+31 more in the sidecar)
Fonts: Geist (headline, title, item, body, label, micro)
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 20px, page-desktop 28px 32px
Radius: mark 3px, segment 7px, control 8px, bar 10px, card 12px, sheet 14px
North Star: "Graphite + Signal"
Rules:
- The Signal Means Act-or-Now Rule. Lime marks the primary action, today, done progress and focus.
- The Written Code Rule. A project colour always appears next to its written project code.
- The Hatch Means Won't-Fit Rule. Red diagonal hatching (2px red, 6px pitch, 135deg) marks work that will not fit before a deadline; a fainter grey hatch marks days off.
- The Tabular Rule. Every number that can change (minutes, hours, percentages, dates in charts) is set with tabular numerals so updates don't shift the layout.
- The Weight-Not-Size Rule. Hierarchy steps by weight and colour inside a narrow 11–24px range; nothing on the app surfaces is set larger than the 24px page title.
- The Floaters Only Rule. Cards, the alert bar, filter groups and charts sit flat with a 1px hairline.
Elevation:
- Pop: 0 18px 48px rgb(0 0 0 / 0.55), 0 2px 6px rgb(0 0 0 / 0.4)
- Overlay: rgb(0 0 0 / 0.6)
Don't:
- Don't add shadows or glow to cards, panels, bars or charts.
- Don't use decorative gradient fills, glass panels or purple accents; the only gradients are the hatch patterns, the drawn select chevron and the multi-ink "this task" legend key.
- Don't give a project the signal lime or a status colour.
- Don't add decorative numbers or metrics that don't answer "am I on track?".
Do:
- Do keep lime for the primary action, today, done progress and focus only.
- Do write the project code beside every project colour.
- Do set every changing figure in tabular numerals and let it tween to its new value.
- Do run data and entrance motion on `cubic-bezier(0.16, 1, 0.3, 1)`, keep hover colour changes to 0.15s ease-out, and keep everything still under reduced motion.
- Do play entrance animations only on the first screen of a session; later changes animate in place.
- Do put every hint in the shared `Tooltip` component, never a native `title=`: it appears on focus and touch too, Esc dismisses it, the pointer can rest on it.
- (+2 more)
Map: web/src/lib/color.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
