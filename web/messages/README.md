# Translations

The app's text lives here, one file per language: `en.json` (the source) and `fr.json`.
[Paraglide JS](https://inlang.com/m/gerre34r/library-inlang-paraglideJs) compiles them into typed
functions in `src/lib/paraglide/` (generated, not committed). A missing key or a wrong parameter
is a type error, so `npm run check` catches it.

## Using a message

```svelte
<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
</script>

<h1>{m.nav_today()}</h1>
<p>{m.today_next({ day, time })}</p>
```

In plain `.ts` modules, call messages inside functions (or getters), not at the top level, so the
text follows the language chosen at runtime.

## Conventions

- **Keys** are `area_name`, by screen or component: `login_*`, `nav_*`, `cal_*` (calendar),
  `tl_*` (timeline), `timer_*`, `imp_*` (syllabus import), `src_*` (calendar sources),
  `sched_*` (class schedule), `set_*` (settings), `land_*` / `how_*` / `feat_*` / `priv_*` /
  `faq_*` (landing page), `common_*` (shared).
- **Whole sentences**, with `{placeholders}` for values. Never build a sentence from fragments,
  word order differs between languages.
- **Plurals** use the inlang variant form (see `date_days_ago`): a `one` and a `*` (other) case,
  selected by `count`.
- **French** is standard French, not Québécois: « vous », e-mail, cookie, syllabus, partiel,
  and a non-breaking space (U+00A0) before `: ; ? !` and inside « ». No anglicisms like
  « commiter »; Git's own verbs are « valider » and « pousser ».
- **Dates and numbers** are not messages: format them with `toLocaleDateString(getLocale(), …)`
  or the helpers in `src/lib/date.ts`.
- **Long documents** (privacy policy, terms) are whole components per language
  (`src/routes/privacy/privacy.fr.svelte`), not messages, so they read and review as one text.
- **Brand names** stay as they are: “Git your act together”, “Git On It”.

## Adding a language

1. Add its code to `locales` in `project.inlang/settings.json`.
2. Copy `en.json` to `<code>.json` and translate every value.
3. Add `privacy.<code>.svelte` and `terms.<code>.svelte` next to the English ones and pass them
   to `<LegalDoc docs={{ … }}>` (without them, those pages fall back to English).
4. `npm run check`. The language picker lists it automatically, by its own name.

The visitor's language is their saved choice, else their browser's language, else English
(`strategy` in `vite.config.ts`).

## Not translated (yet)

- The prompts users paste into an AI chat (`src/lib/import.ts`, `src/lib/schedule.ts`): the AI
  understands English either way.
- Error messages produced by the planner engine (Rust) and the Edge Functions: they would need
  error codes instead of sentences.
